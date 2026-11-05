import { Router } from 'express';
import AuthController from '../controllers/authController.js';
import authMiddleware from '../middlewares/authMiddleware.js';

const router = Router();

router.post('/register', AuthController.registrar);
router.post('/login', AuthController.login);
router.get('/me', authMiddleware, AuthController.obterUsuarioLogado);

export default router;
