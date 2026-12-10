import { Op } from 'sequelize';
import { Reserva, Pago, Cabana, Huesped } from '../models/index.js';
import { fechaDeHoy, rangoDelMes } from '../utils/fechas.js';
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

/**
 * Las cuentas de una reserva para el informe. Se factura el total de la
 * reserva (o, si se canceló, lo que se cobró); cada cobro conserva su fecha.
 */
function cuentasDeReserva(reserva) {
  const cobros = (reserva.Pagos ?? [])
    .map((pago) => ({
      id: pago.id,
      fecha: pago.fecha,
      monto: redondear(pago.monto),
      metodoPago: pago.metodoPago,
    }))
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id);

  const cobrado = totalCobrado(cobros);
  const facturado = estaCancelada(reserva) ? cobrado : redondear(reserva.montoTotal);

  return {
    id: reserva.id,
    cabana: reserva.Cabana?.nombre ?? SIN_CABANA,
    titular: nombreDelTitular(reserva),
    fechaCheckIn: reserva.fechaCheckIn,
    fechaCheckOut: reserva.fechaCheckOut,
    estado: reserva.estado,
    facturado,
    cobrado,
    pendiente: redondear(Math.max(0, facturado - cobrado)),
    cobros,
  };
}

/**
 * Informe de un mes. Todo se asigna al mes de la estadía (el del check-in):
 * una reserva del 23/01 de $250.000 factura $250.000 en enero, aunque la seña
 * se haya cobrado el 10/12. Esa seña no suma nada en diciembre: solo queda
 * anotada, con su fecha, dentro de la reserva.
 *
 * - facturadoDelMes: el total de las reservas del mes (de las canceladas, solo
 *   lo que se cobró).
 * - cobradoDelMes: lo que ya se cobró de esas reservas, sea cuando sea.
 * - pendienteDelMes: lo que falta cobrar de esas reservas.
 * - porCabana: lo mismo, por cabaña, más la cantidad de reservas sin canceladas.
 *   Las cabañas siempre suman el total.
 * - reservasDelMes: cada reserva con sus cuentas y sus cobros (con fecha).
 * - totalReservas: reservas del mes sin las canceladas.
 * - reservasPorEstado: todas las reservas del mes, canceladas incluidas.
 */
async function obtenerEstadisticas(mes, anio) {
  const [anioActual, mesActual] = fechaDeHoy().split('-').map(Number);
  const mesNum = validarPeriodo(mes, mesActual, 1, 12, 'mes');
  const anioNum = validarPeriodo(anio, anioActual, 2000, 2100, 'anio');
  const { inicio, fin } = rangoDelMes(mesNum, anioNum);

  const reservas = await Reserva.findAll({
    where: { fechaCheckIn: { [Op.gte]: inicio, [Op.lt]: fin } },
    include: [
      { model: Cabana },
      { model: Pago },
      { model: Huesped, through: { attributes: ['rol'] } },
    ],
    order: [['fechaCheckIn', 'ASC'], ['id', 'ASC']],
  });

  const reservasDelMes = reservas.map(cuentasDeReserva);
  const porCabana = {};
  const reservasPorEstado = Object.fromEntries(TODOS_LOS_ESTADOS.map((estado) => [estado, 0]));

  reservas.forEach((reserva, i) => {
    const cuentas = reservasDelMes[i];
    if (reservasPorEstado[reserva.estado] !== undefined) {
      reservasPorEstado[reserva.estado]++;
    }

    const cabana = (porCabana[cuentas.cabana] ??= { reservas: 0, facturado: 0, cobrado: 0, pendiente: 0 });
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
