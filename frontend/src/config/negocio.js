/**
 * Datos del complejo que aparecen en la app y en los mensajes a los huéspedes.
 * Si cambia el horario, quien firma o el nombre, se cambia sólo acá.
 *
 * vite.config.js también lo lee para el título de la pestaña y el nombre del
 * acceso directo en el celular (index.html).
 */
const NEGOCIO = {
  nombre: 'Aroma del Potrero',
  localidad: 'Potrero de los Funes',
  // Quien firma los mensajes de WhatsApp
  firma: 'Natalia',
  horaCheckIn: '14:00',
};

export { NEGOCIO };
