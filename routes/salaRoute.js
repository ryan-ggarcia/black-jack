import { Router } from 'express';
import SalaController from '../controllers/salaController.js';
import authMiddleware from '../middlewares/authMiddleware.js';

const router = Router();

router.use(authMiddleware);

router.post('/', SalaController.criar);
router.get('/', SalaController.listar);
router.get('/minhas', SalaController.listarMinhas);
router.get('/:id', SalaController.obterPorId);
router.post('/:id/entrar', SalaController.entrar);
router.post('/:id/sair', SalaController.sair);

export default router;
