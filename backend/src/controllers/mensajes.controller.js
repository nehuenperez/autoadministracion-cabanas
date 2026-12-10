import { listarMensajes, crearMensaje, editarMensaje, eliminarMensaje } from '../services/mensajes.service.js';

async function listar(req, res, next) {
  try {
    res.status(200).json(await listarMensajes());
  } catch (error) {
    next(error);
  }
}

async function crear(req, res, next) {
  try {
    res.status(201).json(await crearMensaje(req.body));
  } catch (error) {
    next(error);
  }
}

async function editar(req, res, next) {
  try {
    res.status(200).json(await editarMensaje(req.datosValidados.id, req.body));
  } catch (error) {
    next(error);
  }
}

async function eliminar(req, res, next) {
  try {
    await eliminarMensaje(req.datosValidados.id);
    res.status(200).json({ mensaje: 'Mensaje eliminado' });
  } catch (error) {
    next(error);
  }
}

export { listar, crear, editar, eliminar };
