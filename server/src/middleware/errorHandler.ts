import { Request, Response, NextFunction } from 'express';
import { ErrorResponse } from '../types/api';

export class AppError extends Error {
  constructor(public statusCode: number, public code: string, message: string, public details?: any) {
    super(message);
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

/** Map a Prisma error to an HTTP response, or null if it is not one we handle (then it is a plain 500). */
export const prismaErrorToResponse = (err: any): { status: number; code: string; message: string } | null => {
  if (err?.name === 'PrismaClientKnownRequestError') {
    switch (err.code) {
      case 'P2002': return { status: 409, code: 'CONFLICT', message: 'A record with the same unique value already exists' };
      case 'P2025': return { status: 404, code: 'NOT_FOUND', message: 'Record not found' };
      case 'P2003': return { status: 400, code: 'INVALID_REFERENCE', message: 'A referenced record does not exist' };
      case 'P2000': return { status: 400, code: 'VALIDATION_ERROR', message: 'A value is too long' };
    }
  }
  if (err?.name === 'PrismaClientValidationError') return { status: 400, code: 'VALIDATION_ERROR', message: 'Invalid data provided' };
  return null;
};

/** Requests the framework itself could not read (broken JSON, a body that is too large, a malformed address): the sender's mistake, not a 500. */
export const clientErrorToResponse = (err: any): { status: number; code: string; message: string } | null => {
  if (err instanceof AppError) return null;
  if (err?.type === 'entity.parse.failed') return { status: 400, code: 'INVALID_JSON', message: 'The request body is not valid JSON' };
  if (err?.type === 'entity.too.large') return { status: 413, code: 'TOO_LARGE', message: 'The request is too large' };
  if (err instanceof URIError) return { status: 400, code: 'BAD_REQUEST', message: 'The address contains invalid characters' };
  const status = err?.status ?? err?.statusCode;
  if (err?.expose === true && status >= 400 && status < 500) return { status, code: 'BAD_REQUEST', message: 'The request could not be read' };
  return null;
};

export const errorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
  const clientError = clientErrorToResponse(err);
  if (clientError) {
    const response: ErrorResponse = { success: false, error: { code: clientError.code, message: clientError.message } };
    return res.status(clientError.status).json(response);
  }
  console.error('[Error]', err);

  if (err instanceof AppError) {
    const response: ErrorResponse = {
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details
      }
    };
    return res.status(err.statusCode).json(response);
  }

  // Database errors from Prisma, mapped to the API's error shape (details of the query are never sent to the client)
  const prismaStatus = prismaErrorToResponse(err);
  if (prismaStatus) {
    const response: ErrorResponse = { success: false, error: { code: prismaStatus.code, message: prismaStatus.message } };
    return res.status(prismaStatus.status).json(response);
  }

  // Fallback for unhandled server errors
  const response: ErrorResponse = {
    success: false,
    error: {
      code: 'SERVER_ERROR',
      message: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message
    }
  };
  res.status(500).json(response);
};
