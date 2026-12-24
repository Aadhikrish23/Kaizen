import { z } from 'zod';

/** bcrypt only reads the first 72 bytes: a longer password would be cut without a word. */
export const MAX_PASSWORD_BYTES = 72;

// The passwords everybody tries first (compared in lower case)
const COMMON = new Set(
  ('password password1 password12 password123 password1234 passw0rd p@ssw0rd p@ssword 12345678 123456789 1234567890 12345678910 87654321 987654321 0987654321 11111111 00000000 22222222 88888888 99999999 ' +
    '12341234 12121212 11223344 1122334455 123123123 123321123 147258369 qwertyui qwertyuiop qwerty12 qwerty123 qwerty1234 1q2w3e4r 1q2w3e4r5t 1qaz2wsx q1w2e3r4 zaq12wsx asdfghjk asdfghjkl zxcvbnm1 abcd1234 abc12345 a1b2c3d4 ' +
    'iloveyou iloveyou1 sunshine princess football baseball superman batman123 starwars pokemon1 dragon123 monkey123 michael1 jennifer trustno1 letmein1 letmein123 welcome1 welcome123 whatever computer internet ' +
    'admin123 admin1234 administrator changeme changeme1 kaizen123 kaizen1234 fitness1 fitness123').split(' ')
);

export const passwordProblem = (password: string, about: { email?: string; name?: string } = {}): string | null => {
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) return `Password can have at most ${MAX_PASSWORD_BYTES} characters (fewer with accents or emoji)`;
  const lower = password.trim().toLowerCase();
  if (COMMON.has(lower) || /^(.)\1*$/.test(lower)) return 'This password is on every list of common passwords. Please choose another one, for example three words that do not belong together.';
  const email = about.email?.trim().toLowerCase();
  if (email && (lower === email || lower === email.split('@')[0])) return 'Please choose a password that is not your e-mail address';
  if (about.name && lower === about.name.trim().toLowerCase()) return 'Please choose a password that is not your name';
  return null;
};

export const newPassword = z.string().min(8, 'Password must be at least 8 characters').superRefine((v, ctx) => {
  const problem = passwordProblem(v);
  if (problem) ctx.addIssue({ code: 'custom', message: problem });
});
