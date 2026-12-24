import { idParam } from '../../middleware/idParam';
import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { validateRequest } from '../../middleware/validate';
import { measurementLogSchema } from './measurement.schema';
import { deleteMeasurement, getMeasurements, upsertMeasurement } from './measurement.controller';

const router = Router();
router.param('id', idParam);

router.use(protect);

router.route('/')
  .get(getMeasurements)
  .post(validateRequest(measurementLogSchema), upsertMeasurement);

router.delete('/:id', deleteMeasurement);

export default router;
