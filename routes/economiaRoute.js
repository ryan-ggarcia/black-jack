import { Router } from 'express';
import EconomiaController from '../controllers/economiaController.js';
import authMiddleware from '../middlewares/authMiddleware.js';

const router = Router();

router.use(authMiddleware);

router.get('/', EconomiaController.obter);
router.post('/resgatar', EconomiaController.resgatar);
router.post('/comprar', EconomiaController.comprar);

export default router;
