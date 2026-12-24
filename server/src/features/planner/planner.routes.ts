import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { validateRequest } from '../../middleware/validate';
import {
  configurePlanSchema,
  adaptPlanSchema,
  activateDaySchema,
  swapExerciseSchema,
  saveCustomPlanSchema,
  addExerciseToDaySchema,
  removeExerciseFromDaySchema
} from './planner.schema';
import * as plannerController from './planner.controller';

const router = Router();

router.get('/', protect, plannerController.getPlan);
router.delete('/', protect, plannerController.deletePlan);
router.post('/configure', protect, validateRequest(configurePlanSchema), plannerController.configurePlan);
router.put('/custom', protect, validateRequest(saveCustomPlanSchema, { keepOnlyKnown: true }), plannerController.saveCustomPlan);
router.post('/exercise', protect, validateRequest(addExerciseToDaySchema, { keepOnlyKnown: true }), plannerController.addExerciseToDay);
router.delete('/exercise', protect, validateRequest(removeExerciseFromDaySchema), plannerController.removeExerciseFromDay);
router.post('/adapt', protect, validateRequest(adaptPlanSchema), plannerController.adaptPlan);
router.post('/activate', protect, validateRequest(activateDaySchema), plannerController.activateDay);
router.post('/swap', protect, validateRequest(swapExerciseSchema), plannerController.swapExercise);

export default router;
