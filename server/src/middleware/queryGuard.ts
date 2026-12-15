import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';

/**
 * Query-string values must be plain strings. Express's `qs` parser turns `?date[gt]=0` or `?id=a&id=b` into an object or
 * an array, and Prisma would read an object as a filter operator (`{ gt: '0' }`), widening a lookup the code meant as an
 * equality match. Rejecting them up front replaces what express-mongo-sanitize did in the Mongo era.
 */
export const queryGuard = (req: Request, _res: Response, next: NextFunction) => {
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value !== 'string') {
      return next(new AppError(400, 'VALIDATION_ERROR', `Query parameter "${key}" must be a single plain value`));
    }
  }
  next();
};
