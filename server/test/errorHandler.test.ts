import test from 'node:test';
import assert from 'node:assert/strict';
import { prismaErrorToResponse } from '../src/middleware/errorHandler';

test('Prisma errors map to client errors and never leak query details', () => {
  const known = (code: string) => ({ name: 'PrismaClientKnownRequestError', code, message: 'Invalid `prisma.user.create()` invocation: secret SQL details' });
  assert.deepEqual(prismaErrorToResponse(known('P2002'))?.status, 409);
  assert.deepEqual(prismaErrorToResponse(known('P2025'))?.status, 404);
  assert.deepEqual(prismaErrorToResponse(known('P2003'))?.status, 400);
  assert.deepEqual(prismaErrorToResponse(known('P2000'))?.status, 400);
  assert.equal(prismaErrorToResponse({ name: 'PrismaClientValidationError', message: 'bad' })?.status, 400);
  for (const c of ['P2002', 'P2025', 'P2003', 'P2000']) assert.ok(!/secret|prisma\./.test(prismaErrorToResponse(known(c))!.message));
  assert.equal(prismaErrorToResponse(known('P9999')), null); // unknown database errors stay a 500
  assert.equal(prismaErrorToResponse(new Error('boom')), null);
});
