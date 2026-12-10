import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// Se importa primero para fijar las variables de entorno antes de que se cargue
// la configuración de la base.
import './ayudas.js';

import { calcularEstadoActual } from '../src/services/reservas.service.js';
import { fechaDeHoy, sumarDias } from '../src/utils/fechas.js';

describe('calcularEstadoActual', () => {
  const diasDesdeHoy = (dias) => sumarDias(fechaDeHoy(), dias);

  it('el día del check-out la reserva sigue activa', () => {
    const reserva = { estado: 'Señada', fechaCheckOut: diasDesdeHoy(0) };
    assert.equal(calcularEstadoActual(reserva), 'Señada');
  });

  it('pasa a Finalizada una reserva Señada cuyo check-out ya pasó', () => {
    const reserva = { estado: 'Señada', fechaCheckOut: diasDesdeHoy(-5) };
    assert.equal(calcularEstadoActual(reserva), 'Finalizada');
  });

  it('pasa a Finalizada una reserva Pagada cuyo check-out ya pasó', () => {
    const reserva = { estado: 'Pagada', fechaCheckOut: diasDesdeHoy(-1) };
    assert.equal(calcularEstadoActual(reserva), 'Finalizada');
  });

  it('mantiene Señada si el check-out es futuro', () => {
    const reserva = { estado: 'Señada', fechaCheckOut: diasDesdeHoy(10) };
    assert.equal(calcularEstadoActual(reserva), 'Señada');
  });

  it('no reactiva una reserva Abortada aunque la fecha haya pasado', () => {
    const reserva = { estado: 'Abortada', fechaCheckOut: diasDesdeHoy(-30) };
    assert.equal(calcularEstadoActual(reserva), 'Abortada');
  });

  it('deja Finalizada como está', () => {
    const reserva = { estado: 'Finalizada', fechaCheckOut: diasDesdeHoy(-30) };
    assert.equal(calcularEstadoActual(reserva), 'Finalizada');
  });
});

/**
 * La disponibilidad se resuelve con una consulta a la base, así que acá se
 * verifica la regla de solapamiento en sí, que es la que define el criterio:
 *   se solapan si  inicio1 < fin2  Y  fin1 > inicio2
 */
describe('regla de solapamiento de fechas', () => {
  const seSolapan = (inicio1, fin1, inicio2, fin2) =>
    new Date(inicio1) < new Date(fin2) && new Date(fin1) > new Date(inicio2);

  it('detecta un solapamiento parcial por el final', () => {
    assert.equal(seSolapan('2026-03-10', '2026-03-15', '2026-03-14', '2026-03-20'), true);
  });

  it('detecta una reserva contenida dentro de otra', () => {
    assert.equal(seSolapan('2026-03-10', '2026-03-20', '2026-03-12', '2026-03-15'), true);
  });

  it('no marca solapamiento cuando el check-out coincide con el check-in siguiente', () => {
    // Caso real y frecuente: alguien se va el mismo día que entra el próximo.
    assert.equal(seSolapan('2026-03-10', '2026-03-15', '2026-03-15', '2026-03-20'), false);
  });

  it('no marca solapamiento entre rangos separados', () => {
    assert.equal(seSolapan('2026-03-01', '2026-03-05', '2026-03-10', '2026-03-15'), false);
  });
});
