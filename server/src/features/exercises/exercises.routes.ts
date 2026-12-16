import { idParam } from '../../middleware/idParam';
import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { validateRequest } from '../../middleware/validate';
import { getExercisesSchema, createExerciseSchema, deleteExerciseSchema } from './exercise.schema';
import * as exerciseController from './exercise.controller';

const router = Router();
router.param('id', idParam);

router.get('/', protect, validateRequest(getExercisesSchema), exerciseController.getExercises);
router.post('/', protect, validateRequest(createExerciseSchema), exerciseController.createExercise);
router.delete('/:id', protect, validateRequest(deleteExerciseSchema), exerciseController.deleteExercise);

export default router;