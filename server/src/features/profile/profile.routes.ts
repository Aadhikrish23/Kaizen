import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { validateRequest } from '../../middleware/validate';
import { updateProfileSchema, completeOnboardingSchema, tdeeSchema } from './profile.schema';
import * as profileController from './profile.controller';

const router = Router();

router.get('/', protect, profileController.getProfile);
router.patch('/', protect, validateRequest(updateProfileSchema), profileController.updateProfile);
router.get('/goal-history', protect, profileController.getGoalHistory);
router.get('/goal-progress', protect, profileController.getGoalProgressSummary);
router.post('/onboarding', protect, validateRequest(completeOnboardingSchema), profileController.completeOnboarding);
router.post('/tdee', protect, validateRequest(tdeeSchema), profileController.computeTDEE);

export default router;
