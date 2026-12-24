import { idParam } from '../../middleware/idParam';
import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { validateRequest } from '../../middleware/validate';
import { getWorkoutsSchema, createWorkoutSchema, deleteWorkoutSchema } from './workout.schema';
import * as workoutController from './workout.controller';

const router = Router();
router.param('id', idParam);

router.get('/schedule', protect, workoutController.getSchedule);
router.get('/split/schedule', protect, workoutController.getSchedule);
router.get('/', protect, validateRequest(getWorkoutsSchema), workoutController.getWorkouts);
router.post('/', protect, validateRequest(createWorkoutSchema), workoutController.createWorkout);
router.delete('/:id', protect, validateRequest(deleteWorkoutSchema), workoutController.deleteWorkout);

export default router;