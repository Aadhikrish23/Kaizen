import { z } from 'zod';
import { isValidTimezone } from '../../utils/dates';
import { newPassword, passwordProblem } from './password.rules';

export const registerSchema = z.object({
  body: z.object({
    name: z.string().min(2, 'Name must be at least 2 characters').max(100, 'Name can have at most 100 characters'),
    email: z.string().email('Invalid email format').max(254, 'Email is too long'),
    password: newPassword,
    timezone: z.string().refine(isValidTimezone, 'Invalid IANA timezone').optional()
  }).superRefine((b, ctx) => {
    const problem = passwordProblem(b.password, b);
    if (problem && !passwordProblem(b.password)) ctx.addIssue({ code: 'custom', path: ['password'], message: problem });
  })
});

export const loginSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email format'),
    password: z.string().min(1, 'Password is required'),
    timezone: z.string().refine(isValidTimezone, 'Invalid IANA timezone').optional()
  })
});

export const resetPasswordSchema = z.object({
  body: z.object({
    email: z.string().email('Invalid email format')
  })
});

export const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Please enter your current password').max(1000),
    newPassword
  }).strict()
});
