import { Mensaje } from '../models/index.js';

class MensajeError extends Error {
  constructor(mensaje, status) {
    super(mensaje);
    this.status = status;
  }
}

const ATRIBUTOS = ['id', 'titulo', 'texto'];

/** Todos los mensajes guardados, por título. */
async function listarMensajes() {
  return Mensaje.findAll({ attributes: ATRIBUTOS, order: [['titulo', 'ASC'], ['id', 'ASC']] });
}

async function crearMensaje({ titulo, texto }) {
  const mensaje = await Mensaje.create({ titulo, texto });
  return { id: mensaje.id, titulo: mensaje.titulo, texto: mensaje.texto };
}

async function buscar(id) {
  const mensaje = await Mensaje.findByPk(id);
  if (!mensaje) throw new MensajeError('Mensaje no encontrado', 404);
  return mensaje;
}

async function editarMensaje(id, { titulo, texto }) {
  const mensaje = await buscar(id);
  await mensaje.update({ titulo, texto });
  return { id: mensaje.id, titulo: mensaje.titulo, texto: mensaje.texto };
}

async function eliminarMensaje(id) {
  const mensaje = await buscar(id);
  await mensaje.destroy();
}

export { listarMensajes, crearMensaje, editarMensaje, eliminarMensaje, MensajeError };
