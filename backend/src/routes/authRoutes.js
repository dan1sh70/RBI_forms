import { Router } from 'express';
import { login, logout, getMe, switchBranch } from '../controllers/authController.js';
import { changePassword, disableTwoFactor, enableTwoFactor, forgotPassword, resetPassword, signOutEverywhere, startTwoFactor } from '../controllers/accountController.js';
import { authorize, protect, protectAllowBlocked } from '../middleware/auth.js';
import { forgotLimiter, signInLimiter } from '../middleware/rateLimits.js';

const router = Router();

router.post('/login', signInLimiter, login);
router.post('/forgot-password', forgotLimiter, forgotPassword);
router.post('/reset-password', signInLimiter, resetPassword);
router.post('/logout', protectAllowBlocked, logout);
router.get('/me', protectAllowBlocked, getMe);
router.post('/switch-branch', protect, switchBranch);
router.post('/change-password', protectAllowBlocked, changePassword);
router.post('/sign-out-everywhere', protect, signOutEverywhere);
router.post('/two-factor/start', protect, authorize('superadmin'), startTwoFactor);
router.post('/two-factor/enable', protect, authorize('superadmin'), enableTwoFactor);
router.post('/two-factor/disable', protect, authorize('superadmin'), disableTwoFactor);

export default router;
