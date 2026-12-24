import { idParam } from '../../middleware/idParam';
import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { validateRequest } from '../../middleware/validate';
import { getMealLogsSchema, createMealLogSchema, updateMealLogSchema, deleteMealLogSchema } from './meal.schema';
import * as mealController from './meal.controller';

const router = Router();
router.param('id', idParam);

router.get('/', protect, validateRequest(getMealLogsSchema), mealController.getMealLogs);
router.post('/', protect, validateRequest(createMealLogSchema), mealController.createMealLog);
router.patch('/:id', protect, validateRequest(updateMealLogSchema), mealController.updateMealLog);
router.delete('/:id', protect, validateRequest(deleteMealLogSchema), mealController.deleteMealLog);

export default router;
