import { Router } from 'express';
import { verificarToken } from '../middlewares/auth.middleware.js';
import { validarBody, validarParams } from '../middlewares/validation.middleware.js';
import { listar, crear, editar, eliminar } from '../controllers/mensajes.controller.js';

const router = Router();

router.use(verificarToken);

router.get('/', listar);
router.post('/', validarBody('guardarMensaje'), crear);
router.put('/:id', validarParams('paramId'), validarBody('guardarMensaje'), editar);
router.delete('/:id', validarParams('paramId'), eliminar);

export default router;
