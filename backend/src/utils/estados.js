/**
 * Los estados de una reserva, tal como se guardan en la base. Se usan siempre
 * a través de estas constantes: un estado mal escrito falla al instante en vez
 * de pasar de largo en una comparación.
 *
 * "Cancelada" se guarda como 'Abortada' por razones históricas; cambiarlo
 * exigiría una migración, y en la pantalla ya se muestra como "Cancelada".
 */
const ESTADOS = Object.freeze({
  SENADA: 'Señada',
  PAGADA: 'Pagada',
  FINALIZADA: 'Finalizada',
  CANCELADA: 'Abortada',
});

/** En el orden en que los recorre una reserva. */
const TODOS_LOS_ESTADOS = Object.freeze(Object.values(ESTADOS));

export { ESTADOS, TODOS_LOS_ESTADOS };
