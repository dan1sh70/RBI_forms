import { Router } from 'express';
import { login, logout, getMe, switchBranch } from '../controllers/authController.js';
import { protect, protectAllowBlocked } from '../middleware/auth.js';

const router = Router();

router.post('/login', login);
router.post('/logout', protectAllowBlocked, logout);
router.get('/me', protectAllowBlocked, getMe);
router.post('/switch-branch', protect, switchBranch);

export default router;
