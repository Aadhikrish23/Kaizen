import { Router } from 'express';
import { validateRequest } from '../../middleware/validate';
import { registerSchema, loginSchema, resetPasswordSchema, changePasswordSchema } from './auth.schema';
import * as authController from './auth.controller';
import { loginLimiters, passwordChangeLimiter } from '../../middleware/loginRateLimit';
import { protect } from '../../middleware/auth.middleware';

const router = Router();

router.post('/register', validateRequest(registerSchema), authController.register);
router.post('/login', validateRequest(loginSchema), ...loginLimiters(), authController.login);
router.post('/refresh', authController.refresh);
router.post('/logout', authController.logout);
router.post('/forgot-password', validateRequest(resetPasswordSchema), authController.forgotPassword);
router.post('/change-password', protect, validateRequest(changePasswordSchema), passwordChangeLimiter(), authController.changePassword);
router.post('/logout-all', protect, authController.logoutEverywhere);
router.get('/me', protect, authController.getMe);

export default router;
