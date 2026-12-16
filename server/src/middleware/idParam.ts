import { RequestParamHandler } from 'express';
import { isValidId } from '../utils/ids';

/**
 * `router.param('id', idParam)`: a malformed id answers 400 INVALID_ID before it reaches the database
 * (ids are 24-hex text, so Prisma would otherwise just find nothing and answer 404).
 */
export const idParam: RequestParamHandler = (_req, res, next, value) => {
  if (isValidId(value)) return next();
  res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid id' } });
};
