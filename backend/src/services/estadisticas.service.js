import { Op } from 'sequelize';
import { Reserva, Pago, Cabana, Huesped } from '../models/index.js';
import { fechaDeHoy, rangoDelMes, nochesEntre } from '../utils/fechas.js';
import { totalCobrado, redondear } from '../utils/saldo.js';
import { ESTADOS, TODOS_LOS_ESTADOS } from '../utils/estados.js';

class EstadisticaError extends Error {
  constructor(mensaje, status) {
    super(mensaje);
    this.status = status;
  }
}

/**
 * mes y anio llegan como texto desde la query string. Se validan acá para
 * responder un 400 claro en lugar de dejar que una fecha inválida llegue a la
 * consulta.
 */
function validarPeriodo(valor, porDefecto, minimo, maximo, nombre) {
  if (valor === undefined || valor === null || valor === '') {
    return porDefecto;
  }

  const numero = Number(valor);

  if (!Number.isInteger(numero) || numero < minimo || numero > maximo) {
    throw new EstadisticaError(`El parámetro "${nombre}" debe ser un número entre ${minimo} y ${maximo}`, 400);
  }

  return numero;
}

// Una reserva cancelada no ocupa la cabaña: no cuenta para la ocupación, y de
// su total solo se factura lo que se cobró (una seña que quedó).
const estaCancelada = (reserva) => reserva.estado === ESTADOS.CANCELADA;
const ocupaLaCabana = (reserva) => !estaCancelada(reserva);

const SIN_CABANA = 'Sin cabaña';

/** Nombre y apellido del titular de la reserva, o null si no tiene. */
function nombreDelTitular(reserva) {
  const titular = reserva.Huespeds?.find((h) => h.ReservaHuesped?.rol === 'titular');
  return titular ? `${titular.nombre} ${titular.apellido}` : null;
}

const menor = (a, b) => (a < b ? a : b);
const mayor = (a, b) => (a > b ? a : b);

/**
 * Qué noches de la estadía caen en el mes [inicio, fin): cuántas hay antes del
 * mes, cuántas dentro y cuántas en total. Una noche se cuenta en el día en que
 * empieza: del 28/12 al 10/01 son 4 noches en diciembre y 9 en enero.
 */
function nochesDeLaEstadia(reserva, { inicio, fin }) {
  const totales = nochesEntre(reserva.fechaCheckIn, reserva.fechaCheckOut);
  // Una reserva sin noches (no debería existir) cuenta como una, en el mes en que entra
  if (totales <= 0) {
    const entraEnElMes = reserva.fechaCheckIn >= inicio && reserva.fechaCheckIn < fin;
    return { antes: 0, enElMes: entraEnElMes ? 1 : 0, totales: 1 };
  }
  const desde = mayor(reserva.fechaCheckIn, inicio);
  const hasta = menor(reserva.fechaCheckOut, fin);
  return {
    antes: nochesEntre(reserva.fechaCheckIn, desde),
    enElMes: Math.max(0, nochesEntre(desde, hasta)),
    totales,
  };
}

/**
 * La parte de `monto` que les toca a las noches del mes. Se redondea a pesos
 * de forma acumulada, así las partes de todos los meses suman exactamente el
 * monto: $500.000 en 13 noches dan $153.846 (4) y $346.154 (9).
 */
function parteDelMes(monto, { antes, enElMes, totales }) {
  const hastaLaNoche = (noches) => (noches >= totales ? monto : Math.round((monto * noches) / totales));
  return redondear(hastaLaNoche(antes + enElMes) - hastaLaNoche(antes));
}

/**
 * Las cuentas de una reserva en el mes. El total de la reserva (o, si se
 * canceló, lo que se cobró) se reparte entre los meses según sus noches, y lo
 * cobrado en la misma proporción. Los cobros conservan su fecha y su monto
 * completo.
 */
function cuentasDeReserva(reserva, mes) {
  const cobros = (reserva.Pagos ?? [])
    .map((pago) => ({
      id: pago.id,
      fecha: pago.fecha,
      monto: redondear(pago.monto),
      metodoPago: pago.metodoPago,
    }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id);

  const cobradoReserva = totalCobrado(cobros);
  const totalReserva = estaCancelada(reserva) ? cobradoReserva : redondear(reserva.montoTotal);
  const noches = nochesDeLaEstadia(reserva, mes);
  const facturado = parteDelMes(totalReserva, noches);
  const cobrado = menor(parteDelMes(cobradoReserva, noches), facturado);

  return {
    id: reserva.id,
    cabana: reserva.Cabana?.nombre ?? SIN_CABANA,
    titular: nombreDelTitular(reserva),
    fechaCheckIn: reserva.fechaCheckIn,
    fechaCheckOut: reserva.fechaCheckOut,
    estado: reserva.estado,
    nochesEnElMes: noches.enElMes,
    nochesTotales: noches.totales,
    totalReserva,
    cobradoReserva,
    facturado,
    cobrado,
    pendiente: redondear(facturado - cobrado),
    cobros,
  };
}

/**
 * Informe de un mes. Cada reserva factura en cada mes la parte de su total que
 * corresponde a las noches que pasa en ese mes: una estadía del 28/12 al 10/01
 * de $500.000 (13 noches) factura $153.846 en diciembre (4 noches) y $346.154
 * en enero (9 noches). Lo cobrado se reparte en la misma proporción, sin
 * importar cuándo se cobró: una seña tomada en noviembre suma en los meses de
 * la estadía, y queda anotada con su fecha dentro de la reserva.
 *
 * - facturadoDelMes, cobradoDelMes, pendienteDelMes: la parte del mes de las
 *   reservas que tienen noches en el mes (de las canceladas, solo lo cobrado).
 * - porCabana: lo mismo por cabaña, más la cantidad de reservas sin canceladas.
 *   Están todas las cabañas, aunque no tengan nada en el mes, y siempre suman
 *   el total.
 * - reservasDelMes: cada reserva con su parte del mes, su total y sus cobros.
 * - totalReservas: reservas con noches en el mes, sin las canceladas.
 * - reservasPorEstado: lo mismo, canceladas incluidas.
 */
async function obtenerEstadisticas(mes, anio) {
  const [anioActual, mesActual] = fechaDeHoy().split('-').map(Number);
  const mesNum = validarPeriodo(mes, mesActual, 1, 12, 'mes');
  const anioNum = validarPeriodo(anio, anioActual, 2000, 2100, 'anio');
  const elMes = rangoDelMes(mesNum, anioNum);

  // Las que tienen alguna noche en el mes: entran antes de que termine y salen después de que empiece
  const reservas = await Reserva.findAll({
    where: {
      fechaCheckIn: { [Op.lt]: elMes.fin },
      [Op.or]: [{ fechaCheckOut: { [Op.gt]: elMes.inicio } }, { fechaCheckIn: { [Op.gte]: elMes.inicio } }],
    },
    include: [
      { model: Cabana },
      { model: Pago },
      { model: Huesped, through: { attributes: ['rol'] } },
    ],
    order: [['fechaCheckIn', 'ASC'], ['id', 'ASC']],
  });
  const cabanas = await Cabana.findAll({ order: [['id', 'ASC']] });

  const reservasDelMes = reservas.map((reserva) => cuentasDeReserva(reserva, elMes));
  const vacia = () => ({ reservas: 0, facturado: 0, cobrado: 0, pendiente: 0 });
  const porCabana = Object.fromEntries(cabanas.map((c) => [c.nombre, vacia()]));
  const reservasPorEstado = Object.fromEntries(TODOS_LOS_ESTADOS.map((estado) => [estado, 0]));

  reservas.forEach((reserva, i) => {
    const cuentas = reservasDelMes[i];
    if (reservasPorEstado[reserva.estado] !== undefined) {
      reservasPorEstado[reserva.estado]++;
    }

    const cabana = (porCabana[cuentas.cabana] ??= vacia());
    if (ocupaLaCabana(reserva)) cabana.reservas++;
    cabana.facturado = redondear(cabana.facturado + cuentas.facturado);
    cabana.cobrado = redondear(cabana.cobrado + cuentas.cobrado);
    cabana.pendiente = redondear(cabana.pendiente + cuentas.pendiente);
  });

  const sumar = (campo) => redondear(reservasDelMes.reduce((suma, r) => suma + r[campo], 0));

  return {
    mes: mesNum,
    anio: anioNum,
    facturadoDelMes: sumar('facturado'),
    cobradoDelMes: sumar('cobrado'),
    pendienteDelMes: sumar('pendiente'),
    porCabana,
    reservasDelMes,
    totalReservas: reservas.filter(ocupaLaCabana).length,
    reservasPorEstado,
  };
}

export { obtenerEstadisticas, EstadisticaError };
