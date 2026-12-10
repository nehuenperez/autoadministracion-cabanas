import api from './api.js';

async function listarMensajes() {
  const { data } = await api.get('/mensajes');
  return data;
}

async function crearMensaje(mensaje) {
  const { data } = await api.post('/mensajes', mensaje);
  return data;
}

async function editarMensaje(id, mensaje) {
  const { data } = await api.put(`/mensajes/${id}`, mensaje);
  return data;
}

async function eliminarMensaje(id) {
  const { data } = await api.delete(`/mensajes/${id}`);
  return data;
}

export { listarMensajes, crearMensaje, editarMensaje, eliminarMensaje };
