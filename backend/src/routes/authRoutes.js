import { Router } from 'express';
import { login, logout, getMe, switchBranch } from '../controllers/authController.js';
import { protect } from '../middleware/auth.js';

const router = Router();

router.post('/login', login);
router.post('/logout', protect, logout);
router.get('/me', protect, getMe);
router.post('/switch-branch', protect, switchBranch);

export default router;
