import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import { cerrarBase } from './conBase.js';
import { levantarApp } from './servidor.js';

/**
 * Reglas de negocio contra una base real, pasando por la API completa
 * (validación, autenticación, servicios y base), igual que la app.
 */

let pedir;
let cerrar;
let token;
let modelos;

/** Pedido autenticado. Devuelve { status, json }. */
const api = (ruta, metodo = 'GET', cuerpo) => pedir(`/api${ruta}`, { metodo, cuerpo, token });

const nuevaReserva = (datos = {}) =>
  api('/reservas', 'POST', {
    cabanaId: 1,
    fechaCheckIn: '2030-03-10',
    fechaCheckOut: '2030-03-15',
    montoTotal: 100000,
    montoSena: 30000,
    ...datos,
  });

const estadoDe = async (id) => (await api(`/reservas/${id}`)).json.estado;

before(async () => {
  modelos = await import('../src/models/index.js');
  const { migrar } = await import('../src/config/migraciones.js');
  const { default: bcrypt } = await import('bcryptjs');

  await migrar();
  await modelos.Cabana.bulkCreate([
    { nombre: 'Estudio familiar', capacidad: 4 },
    { nombre: 'Dos ambientes', capacidad: 6 },
  ]);
  await modelos.Usuario.create({ nombreUsuario: 'mama', passwordHash: await bcrypt.hash('clave-de-prueba-123', 4) });

  ({ pedir, cerrar } = await levantarApp());
  const login = await pedir('/api/auth/login', {
    metodo: 'POST',
    cuerpo: { nombreUsuario: 'mama', password: 'clave-de-prueba-123' },
  });
  token = login.json.token;
});

beforeEach(async () => {
  await modelos.sequelize.query(
    'TRUNCATE TABLE pagos, reserva_huespedes, reservas, huespedes, mensajes RESTART IDENTITY CASCADE'
  );
});

after(async () => {
  await cerrar();
  await cerrarBase();
});

describe('Login', () => {
  it('con las credenciales correctas devuelve token y usuario sin el hash', async () => {
    const r = await pedir('/api/auth/login', {
      metodo: 'POST',
      cuerpo: { nombreUsuario: 'mama', password: 'clave-de-prueba-123' },
    });
    assert.equal(r.status, 200);
    assert.ok(r.json.token);
    assert.deepEqual(Object.keys(r.json.usuario).sort(), ['id', 'nombreUsuario']);
  });

  it('usuario inexistente y contraseña incorrecta dan el mismo mensaje', async () => {
    const sinUsuario = await pedir('/api/auth/login', {
      metodo: 'POST', cuerpo: { nombreUsuario: 'nadie', password: 'x' },
    });
    const malaClave = await pedir('/api/auth/login', {
      metodo: 'POST', cuerpo: { nombreUsuario: 'mama', password: 'x' },
    });
    assert.equal(sinUsuario.status, 401);
    assert.equal(malaClave.status, 401);
    assert.equal(sinUsuario.json.error, malaClave.json.error);
  });
});

describe('Disponibilidad', () => {
  it('crea la reserva Señada con la seña que se cargó', async () => {
    const r = await nuevaReserva();
    assert.equal(r.status, 201);
    assert.equal(r.json.estado, 'Señada');
    assert.equal(Number(r.json.montoSena), 30000);
  });

  it('la seña es opcional: sin cargarla queda en 0', async () => {
    const r = await nuevaReserva({ montoSena: undefined });
    assert.equal(r.status, 201);
    assert.equal(Number(r.json.montoSena), 0);
  });

  it('rechaza una seña mayor al total, al crear y al editar', async () => {
    const alCrear = await nuevaReserva({ montoSena: 100001 });
    assert.equal(alCrear.status, 400);

    const { json } = await nuevaReserva();
    const bajarElTotal = await api(`/reservas/${json.id}`, 'PUT', { montoTotal: 20000 });
    assert.equal(bajarElTotal.status, 400);
  });

  it('rechaza una reserva que se superpone en la misma cabaña', async () => {
    await nuevaReserva();
    const r = await nuevaReserva({ fechaCheckIn: '2030-03-12', fechaCheckOut: '2030-03-18' });
    assert.equal(r.status, 409);
  });

  it('permite entrar el mismo día que sale la reserva anterior', async () => {
    await nuevaReserva();
    const r = await nuevaReserva({ fechaCheckIn: '2030-03-15', fechaCheckOut: '2030-03-20' });
    assert.equal(r.status, 201);
  });

  it('las mismas fechas en otra cabaña no chocan', async () => {
    await nuevaReserva();
    const r = await nuevaReserva({ cabanaId: 2 });
    assert.equal(r.status, 201);
  });

  it('una reserva abortada libera las fechas', async () => {
    const { json } = await nuevaReserva();
    await api(`/reservas/${json.id}/abortar`, 'PATCH');
    const r = await nuevaReserva();
    assert.equal(r.status, 201);
  });

  it('rechaza check-out anterior o igual al check-in', async () => {
    const r = await nuevaReserva({ fechaCheckOut: '2030-03-10' });
    assert.equal(r.status, 400);
  });

  it('rechaza una cabaña inexistente', async () => {
    const r = await nuevaReserva({ cabanaId: 99 });
    assert.equal(r.status, 404);
  });

  it('al editar no choca consigo misma, pero sí con otra', async () => {
    const { json: primera } = await nuevaReserva();
    await nuevaReserva({ fechaCheckIn: '2030-03-20', fechaCheckOut: '2030-03-25' });

    const extender = await api(`/reservas/${primera.id}`, 'PUT', { fechaCheckOut: '2030-03-18' });
    assert.equal(extender.status, 200);

    const chocar = await api(`/reservas/${primera.id}`, 'PUT', { fechaCheckOut: '2030-03-22' });
    assert.equal(chocar.status, 409);
  });
});

describe('Cobros y estados', () => {
  it('un cobro parcial deja la reserva Señada con el saldo correcto', async () => {
    const { json } = await nuevaReserva();
    await api(`/pagos/reservas/${json.id}`, 'POST', { monto: 30000, metodoPago: 'Transferencia' });

    const { json: detalle } = await api(`/reservas/${json.id}`);
    assert.equal(detalle.estado, 'Señada');
    assert.equal(detalle.saldoPendiente, 70000);
  });

  it('completar el total la pasa a Pagada, y borrar un cobro la devuelve a Señada', async () => {
    const { json } = await nuevaReserva();
    await api(`/pagos/reservas/${json.id}`, 'POST', { monto: 30000, metodoPago: 'Transferencia' });
    const { json: ultimo } = await api(`/pagos/reservas/${json.id}`, 'POST', { monto: 70000, metodoPago: 'Efectivo' });
    assert.equal(await estadoDe(json.id), 'Pagada');

    const borrar = await api(`/pagos/${ultimo.id}`, 'DELETE');
    assert.equal(borrar.status, 200);
    assert.equal(await estadoDe(json.id), 'Señada');
  });

  it('borrar un cobro que no existe da 404', async () => {
    const r = await api('/pagos/999', 'DELETE');
    assert.equal(r.status, 404);
  });

  it('subir el total de una reserva Pagada la vuelve a Señada, y bajarlo la salda', async () => {
    const { json } = await nuevaReserva();
    await api(`/pagos/reservas/${json.id}`, 'POST', { monto: 100000, metodoPago: 'Efectivo' });
    assert.equal(await estadoDe(json.id), 'Pagada');

    await api(`/reservas/${json.id}`, 'PUT', { montoTotal: 120000 });
    assert.equal(await estadoDe(json.id), 'Señada');

    await api(`/reservas/${json.id}`, 'PUT', { montoTotal: 100000 });
    assert.equal(await estadoDe(json.id), 'Pagada');
  });

  it('editar la seña guarda el monto nuevo, y editar el total no la toca', async () => {
    const { json } = await nuevaReserva();
    const r = await api(`/reservas/${json.id}`, 'PUT', { montoSena: 45500 });
    assert.equal(Number(r.json.montoSena), 45500);
    const otro = await api(`/reservas/${json.id}`, 'PUT', { montoTotal: 120000 });
    assert.equal(Number(otro.json.montoSena), 45500);
  });

  it('un cobro sin fecha queda con la fecha de hoy en Argentina', async () => {
    const { json } = await nuevaReserva();
    const { json: pago } = await api(`/pagos/reservas/${json.id}`, 'POST', { monto: 1000, metodoPago: 'Efectivo' });
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/San_Luis' }).format(new Date());
    assert.equal(pago.fecha, hoy);
  });

  it('el listado de activas trae el saldo pendiente de cada reserva', async () => {
    const { json } = await nuevaReserva();
    await api(`/pagos/reservas/${json.id}`, 'POST', { monto: 25000, metodoPago: 'Efectivo' });
    const { json: activas } = await api('/reservas');
    assert.equal(activas[0].saldoPendiente, 75000);
  });
});

describe('Reservas vencidas', () => {
  it('una reserva con el check-out pasado pasa a Finalizada y sale de las activas', async () => {
    await modelos.Reserva.create({
      cabanaId: 1, fechaCheckIn: '2020-01-10', fechaCheckOut: '2020-01-15', montoTotal: 1000, estado: 'Señada',
    });

    const { json: activas } = await api('/reservas');
    assert.equal(activas.length, 0);

    const { json: historicas } = await api('/reservas/historicas');
    assert.equal(historicas.length, 1);
    assert.equal(historicas[0].estado, 'Finalizada');
  });

  it('una Abortada vencida sigue Abortada', async () => {
    await modelos.Reserva.create({
      cabanaId: 1, fechaCheckIn: '2020-01-10', fechaCheckOut: '2020-01-15', montoTotal: 1000, estado: 'Abortada',
    });
    const { json: historicas } = await api('/reservas/historicas');
    assert.equal(historicas[0].estado, 'Abortada');
  });
});

describe('Huéspedes', () => {
  const ana = { nombre: 'Ana', apellido: 'Gómez', dni: '30111222' };

  it('cargar dos veces el mismo DNI actualiza en lugar de duplicar', async () => {
    const primero = await api('/huespedes', 'POST', ana);
    const segundo = await api('/huespedes', 'POST', { ...ana, telefono: '2664123456' });
    assert.equal(segundo.json.id, primero.json.id);
    assert.equal(segundo.json.telefono, '2664123456');
    assert.equal(await modelos.Huesped.count(), 1);
  });

  it('busca por DNI y responde 404 si no existe', async () => {
    await api('/huespedes', 'POST', ana);
    assert.equal((await api('/huespedes/dni/30111222')).json.nombre, 'Ana');
    assert.equal((await api('/huespedes/dni/1')).status, 404);
  });

  it('vincula titular y acompañantes a la reserva', async () => {
    const { json: reserva } = await nuevaReserva();
    const { json: titular } = await api('/huespedes', 'POST', ana);
    const { json: acompanante } = await api('/huespedes', 'POST', { nombre: 'Luis', apellido: 'Paz', dni: '28999000' });

    const r = await api(`/huespedes/reservas/${reserva.id}/vincular`, 'POST', {
      huespedes: [{ huespedId: titular.id, rol: 'titular' }, { huespedId: acompanante.id, rol: 'acompañante' }],
    });
    assert.equal(r.status, 200);
    assert.equal(r.json.Huespeds.length, 2);
  });

  it('exige exactamente un titular y rechaza al mismo huésped dos veces', async () => {
    const { json: reserva } = await nuevaReserva();
    const { json: h } = await api('/huespedes', 'POST', ana);
    const ruta = `/huespedes/reservas/${reserva.id}/vincular`;

    assert.equal((await api(ruta, 'POST', { huespedes: [{ huespedId: h.id, rol: 'acompañante' }] })).status, 400);
    assert.equal(
      (await api(ruta, 'POST', { huespedes: [{ huespedId: h.id, rol: 'titular' }, { huespedId: h.id, rol: 'acompañante' }] })).status,
      400
    );
  });

  it('si un huésped no existe, los vínculos anteriores quedan intactos', async () => {
    const { json: reserva } = await nuevaReserva();
    const { json: h } = await api('/huespedes', 'POST', ana);
    const ruta = `/huespedes/reservas/${reserva.id}/vincular`;
    await api(ruta, 'POST', { huespedes: [{ huespedId: h.id, rol: 'titular' }] });

    const r = await api(ruta, 'POST', { huespedes: [{ huespedId: 999, rol: 'titular' }] });
    assert.equal(r.status, 404);

    const { json: detalle } = await api(`/reservas/${reserva.id}`);
    assert.equal(detalle.Huespeds.length, 1);
    assert.equal(detalle.Huespeds[0].id, h.id);
  });

  it('las notas de comportamiento se guardan con los datos y una visita nueva no las borra', async () => {
    const notas = 'Dejó todo impecable. '.repeat(40); // más de 500 caracteres
    await api('/huespedes', 'POST', { ...ana, notasComportamiento: notas });

    // La próxima visita llega sin notas: las anteriores tienen que seguir ahí
    const { json: h } = await api('/huespedes', 'POST', { ...ana, telefono: '2664111222' });
    assert.equal(h.notasComportamiento, notas.trim());
    assert.equal(h.telefono, '2664111222');
  });
});

describe('Chequeo de salud con base', () => {
  it('/api/health/db responde ok sin token cuando la base contesta', async () => {
    const r = await pedir('/api/health/db');
    assert.equal(r.status, 200);
    assert.deepEqual(r.json, { status: 'ok', base: 'ok' });
  });
});

describe('Estadísticas', () => {
  const suma = (valores) => valores.reduce((a, b) => a + b, 0);
  const sinNada = { reservas: 0, facturado: 0, cobrado: 0, pendiente: 0 };

  it('una reserva de enero factura su total en enero, aunque la seña se haya cobrado en diciembre', async () => {
    const { json: reserva } = await nuevaReserva({
      fechaCheckIn: '2031-01-23', fechaCheckOut: '2031-01-25', montoTotal: 250000, montoSena: 100000,
    });
    await api(`/pagos/reservas/${reserva.id}`, 'POST', { monto: 100000, metodoPago: 'Transferencia', fecha: '2030-12-10' });

    // Diciembre: la seña no suma nada
    const { json: diciembre } = await api('/estadisticas?mes=12&anio=2030');
    assert.equal(diciembre.facturadoDelMes, 0);
    assert.equal(diciembre.cobradoDelMes, 0);
    assert.equal(diciembre.pendienteDelMes, 0);
    // Las cabañas están igual, aunque no tengan nada en el mes
    assert.deepEqual(diciembre.porCabana, { 'Estudio familiar': sinNada, 'Dos ambientes': sinNada });
    assert.deepEqual(diciembre.reservasDelMes, []);

    // Enero: el total de la reserva, con la seña anotada el día que se recibió
    const { json: enero } = await api('/estadisticas?mes=1&anio=2031');
    assert.equal(enero.facturadoDelMes, 250000);
    assert.equal(enero.cobradoDelMes, 100000);
    assert.equal(enero.pendienteDelMes, 150000);
    assert.deepEqual(enero.porCabana, {
      'Estudio familiar': { reservas: 1, facturado: 250000, cobrado: 100000, pendiente: 150000 },
      'Dos ambientes': sinNada,
    });
    assert.equal(enero.reservasDelMes.length, 1);
    const [detalle] = enero.reservasDelMes;
    assert.equal(detalle.id, reserva.id);
    assert.equal(detalle.facturado, 250000);
    assert.equal(detalle.pendiente, 150000);
    assert.deepEqual(
      detalle.cobros.map((c) => [c.fecha, c.monto, c.metodoPago]),
      [['2030-12-10', 100000, 'Transferencia']]
    );
  });

  it('reparte el mes por cabaña y las cabañas suman el total', async () => {
    const { json: estudio } = await nuevaReserva({ montoTotal: 100000 });
    const { json: dosAmbientes } = await nuevaReserva({ cabanaId: 2, montoTotal: 60000 });
    // De otro mes: no entra en marzo, aunque se le cobre en marzo
    const { json: abril } = await nuevaReserva({ cabanaId: 2, fechaCheckIn: '2030-04-10', fechaCheckOut: '2030-04-12' });
    await api(`/pagos/reservas/${estudio.id}`, 'POST', { monto: 30000, metodoPago: 'Efectivo', fecha: '2030-02-20' });
    await api(`/pagos/reservas/${estudio.id}`, 'POST', { monto: 70000, metodoPago: 'Efectivo', fecha: '2030-03-10' });
    await api(`/pagos/reservas/${dosAmbientes.id}`, 'POST', { monto: 5000, metodoPago: 'Efectivo', fecha: '2030-02-28' });
    await api(`/pagos/reservas/${abril.id}`, 'POST', { monto: 8000, metodoPago: 'Transferencia', fecha: '2030-03-15' });

    const { json } = await api('/estadisticas?mes=3&anio=2030');
    assert.equal(json.totalReservas, 2);
    assert.equal(json.facturadoDelMes, 160000);
    assert.equal(json.cobradoDelMes, 105000);
    assert.equal(json.pendienteDelMes, 55000);
    assert.deepEqual(json.porCabana, {
      'Estudio familiar': { reservas: 1, facturado: 100000, cobrado: 100000, pendiente: 0 },
      'Dos ambientes': { reservas: 1, facturado: 60000, cobrado: 5000, pendiente: 55000 },
    });
    assert.equal(json.reservasPorEstado.Pagada, 1);
    assert.equal(json.reservasPorEstado.Señada, 1);

    const cabanas = Object.values(json.porCabana);
    for (const campo of ['facturado', 'cobrado', 'pendiente']) {
      assert.equal(suma(cabanas.map((c) => c[campo])), json[`${campo}DelMes`]);
    }
    // Los cobros conservan su fecha y van en orden
    const delEstudio = json.reservasDelMes.find((r) => r.id === estudio.id);
    assert.deepEqual(delEstudio.cobros.map((c) => c.fecha), ['2030-02-20', '2030-03-10']);
  });

  it('una cancelada no ocupa la cabaña y factura solo lo que se le cobró', async () => {
    const { json: cancelada } = await nuevaReserva({ fechaCheckIn: '2031-05-10', fechaCheckOut: '2031-05-12' });
    await api(`/pagos/reservas/${cancelada.id}`, 'POST', { monto: 20000, metodoPago: 'Efectivo', fecha: '2031-05-01' });
    await api(`/reservas/${cancelada.id}/abortar`, 'PATCH');
    await nuevaReserva({ fechaCheckIn: '2031-05-20', fechaCheckOut: '2031-05-22' });

    const { json } = await api('/estadisticas?mes=5&anio=2031');
    assert.equal(json.totalReservas, 1);
    assert.deepEqual(json.porCabana, {
      'Estudio familiar': { reservas: 1, facturado: 120000, cobrado: 20000, pendiente: 100000 },
      'Dos ambientes': sinNada,
    });
    assert.equal(json.reservasPorEstado.Abortada, 1);
  });

  it('una estadía que cruza de mes se reparte entre los dos según sus noches', async () => {
    // Del 28/12 al 10/01: 13 noches, 4 en diciembre y 9 en enero
    const { json: reserva } = await nuevaReserva({
      cabanaId: 2, fechaCheckIn: '2030-12-28', fechaCheckOut: '2031-01-10', montoTotal: 500000, montoSena: 0,
    });
    await api(`/pagos/reservas/${reserva.id}`, 'POST', { monto: 130000, metodoPago: 'Transferencia', fecha: '2030-11-20' });

    const { json: diciembre } = await api('/estadisticas?mes=12&anio=2030');
    const { json: enero } = await api('/estadisticas?mes=1&anio=2031');

    assert.deepEqual(diciembre.porCabana['Dos ambientes'], { reservas: 1, facturado: 153846, cobrado: 40000, pendiente: 113846 });
    assert.deepEqual(enero.porCabana['Dos ambientes'], { reservas: 1, facturado: 346154, cobrado: 90000, pendiente: 256154 });

    // Entre los dos meses está la reserva completa, ni un peso más ni uno menos
    assert.equal(diciembre.facturadoDelMes + enero.facturadoDelMes, 500000);
    assert.equal(diciembre.cobradoDelMes + enero.cobradoDelMes, 130000);

    // En cada mes figura con sus noches, su total y el cobro con su fecha
    const [enDiciembre] = diciembre.reservasDelMes;
    assert.equal(enDiciembre.nochesEnElMes, 4);
    assert.equal(enDiciembre.nochesTotales, 13);
    assert.equal(enDiciembre.totalReserva, 500000);
    assert.equal(enero.reservasDelMes[0].nochesEnElMes, 9);
    assert.deepEqual(enero.reservasDelMes[0].cobros.map((c) => [c.fecha, c.monto]), [['2030-11-20', 130000]]);

    // Cuenta como reserva de los dos meses; en febrero ya no está
    assert.equal(diciembre.totalReservas, 1);
    assert.equal(enero.totalReservas, 1);
    const { json: febrero } = await api('/estadisticas?mes=2&anio=2031');
    assert.equal(febrero.totalReservas, 0);
  });

  it('la salida el día 1 no cuenta como noche del mes siguiente', async () => {
    await nuevaReserva({ fechaCheckIn: '2031-03-29', fechaCheckOut: '2031-04-01', montoTotal: 90000 });

    const { json: marzo } = await api('/estadisticas?mes=3&anio=2031');
    const { json: abril } = await api('/estadisticas?mes=4&anio=2031');
    assert.equal(marzo.facturadoDelMes, 90000);
    assert.equal(abril.facturadoDelMes, 0);
    assert.equal(abril.totalReservas, 0);
  });
});

describe('Mensajes guardados', () => {
  it('se crean, se listan por título, se editan y se borran', async () => {
    const reglas = await api('/mensajes', 'POST', { titulo: 'Reglas de ingreso', texto: 'Hola {nombre}, les dejamos las reglas.' });
    assert.equal(reglas.status, 201);
    assert.deepEqual(Object.keys(reglas.json).sort(), ['id', 'texto', 'titulo']);
    await api('/mensajes', 'POST', { titulo: '  Cancelación  ', texto: 'Lamentamos la cancelación.' });

    const { json: lista } = await api('/mensajes');
    assert.deepEqual(lista.map((m) => m.titulo), ['Cancelación', 'Reglas de ingreso']);

    const editado = await api(`/mensajes/${reglas.json.id}`, 'PUT', { titulo: 'Reglas', texto: 'Texto nuevo' });
    assert.equal(editado.status, 200);
    assert.equal(editado.json.texto, 'Texto nuevo');

    assert.equal((await api(`/mensajes/${reglas.json.id}`, 'DELETE')).status, 200);
    const { json: quedan } = await api('/mensajes');
    assert.deepEqual(quedan.map((m) => m.titulo), ['Cancelación']);
  });

  it('rechaza un mensaje sin título o sin texto', async () => {
    assert.equal((await api('/mensajes', 'POST', { titulo: '', texto: 'algo' })).status, 400);
    assert.equal((await api('/mensajes', 'POST', { titulo: 'algo', texto: '   ' })).status, 400);
  });

  it('editar o borrar uno que no existe da 404', async () => {
    assert.equal((await api('/mensajes/999', 'PUT', { titulo: 'a', texto: 'b' })).status, 404);
    assert.equal((await api('/mensajes/999', 'DELETE')).status, 404);
  });
});
