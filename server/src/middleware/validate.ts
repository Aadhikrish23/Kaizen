import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { ErrorResponse } from '../types/api';

/** Null characters cannot be stored as text in PostgreSQL; say so instead of failing later. Returns the path of the first one found. */
export const findNullCharacter = (value: unknown, path = ''): string | null => {
  if (typeof value === 'string') return value.includes('\u0000') ? path || 'value' : null;
  if (!value || typeof value !== 'object') return null;
  for (const [key, inner] of Object.entries(value)) {
    const here = path ? `${path}.${key}` : key;
    const found = key.includes('\u0000') ? path || 'body' : findNullCharacter(inner, here);
    if (found) return found;
  }
  return null;
};

/** One sentence a person can act on. Zod's own wording ("Invalid input: expected number") gets the name of the field in front. */
export const describeIssue = (issue: { path: PropertyKey[]; message: string }): string => {
  const field = [...issue.path].reverse().find((p) => typeof p === 'string' && !['body', 'query', 'params'].includes(p));
  const generic = /^(Invalid|Too (big|small)|Unrecognized)/.test(issue.message);
  return generic && field ? `${String(field)}: ${issue.message}` : issue.message;
};

const reject = (res: Response, details: { path: string; message: string }[], message: string) => {
  const response: ErrorResponse = { success: false, error: { code: 'VALIDATION_ERROR', message, details } };
  return res.status(400).json(response);
};

export const validateRequest = (schema: ZodSchema) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const nul = findNullCharacter({ body: req.body, query: req.query, params: req.params });
      if (nul) return reject(res, [{ path: nul, message: 'Contains a character that cannot be stored' }], 'The text contains a character that cannot be stored.');
      await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      });
      return next();
    } catch (error) {
      if (error instanceof ZodError) {
        return reject(
          res,
          error.issues.map((e) => ({ path: e.path.join('.'), message: e.message })),
          error.issues.length ? describeIssue(error.issues[0]) : 'Request validation failed',
        );
      }
      return next(error);
    }
  };
};
