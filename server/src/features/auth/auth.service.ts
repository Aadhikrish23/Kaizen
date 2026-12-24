import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { prisma, isUniqueViolation } from '../../config/prisma';
import { newId } from '../../utils/ids';
import { toDoc } from '../../utils/doc';
import { hashToken, consumeRefreshToken, signRefreshToken, refreshTokenStore } from './refreshTokenUtils';

/** Data access for sign-in, a seam so tests can run the flow without a database. */
export const authDb = {
  findUserByEmail: (email: string) => prisma.user.findUnique({ where: { email } }),
};

export const normalizeEmail = (email: unknown): string => String(email ?? '').trim().toLowerCase();
import { isValidTimezone } from '../../utils/dates';
import { AppError } from '../../middleware/errorHandler';
import { safeCalorieTarget } from '../health/bodyRules';
import { passwordProblem } from './password.rules';

import { getJwtSecret, getJwtRefreshSecret } from '../../config/secrets';

export const generateTokens = async (userId: string) => {
  const accessToken = jwt.sign({ id: userId }, getJwtSecret(), { expiresIn: '15m' });
  
  const refreshString = signRefreshToken(userId, getJwtRefreshSecret());
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  await prisma.refreshToken.create({ data: { tokenHash: hashToken(refreshString), userId, expiresAt } });

  return { accessToken, refreshToken: refreshString };
};

export const formatUserResponse = (user: any) => ({
  id: user._id?.toString() || user.id,
  name: user.name,
  email: user.email,
  role: user.role || 'user',
  onboardingComplete: !!user.onboardingComplete,
  dob: user.dob,
  gender: user.gender,
  heightCm: user.heightCm,
  currentWeightKg: user.currentWeightKg,
  activityLevel: user.activityLevel,
  goal: user.goal,
  targetWeightKg: user.targetWeightKg,
  targetDate: user.targetDate,
  calorieDailyTarget: typeof user.calorieDailyTarget === 'number' ? safeCalorieTarget(user) : user.calorieDailyTarget,
  proteinDailyTargetG: user.proteinDailyTargetG,
  waterDailyTargetMl: user.waterDailyTargetMl,
  units: user.units || 'metric',
  timezone: user.timezone || 'UTC',
});

export const register = async (data: any) => {
  const email = normalizeEmail(data.email);
  const existingUser = await prisma.user.findUnique({ where: { email } });
  if (existingUser) {
    throw new AppError(409, 'USER_EXISTS', 'User with this email already exists');
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(data.password, salt);

    // The user and their personal workspace (same id) are created together or not at all.
  const id = newId();
  let user;
  try {
    user = await prisma.$transaction(async (tx) => {
      await tx.workspace.create({ data: { id, name: `${String(data.name).trim()}'s workspace`, ownerId: id } });
      return tx.user.create({
        data: {
          id,
          name: String(data.name).trim(),
          email,
          passwordHash,
          onboardingComplete: false,
          ...(isValidTimezone(data.timezone) ? { timezone: data.timezone } : {}),
        },
      });
    });
  } catch (err) {
    // A concurrent registration with the same email won the race
    if (isUniqueViolation(err)) throw new AppError(409, 'USER_EXISTS', 'User with this email already exists');
    throw err;
  }

  const tokens = await generateTokens(user.id);
  
  return {
    user: formatUserResponse(toDoc(user)),
    ...tokens
  };
};

const unusedHash = bcrypt.hash(newId(), 10);

export const login = async (data: any) => {
  const user = await authDb.findUserByEmail(normalizeEmail(data.email));
  // The same work is done for an unknown address, so the answer takes as long as for a known one
  const isMatch = await bcrypt.compare(data.password, user?.passwordHash ?? (await unusedHash));
  if (!user || !isMatch) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
  // Checked after the password so account state is not revealed to someone who does not know it
  if (user.isActive === false) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been deactivated');
  }

  // Adopt the browser timezone only while the account is still on the default.
  if (isValidTimezone(data.timezone) && (!user.timezone || user.timezone === 'UTC') && data.timezone !== 'UTC') {
    user.timezone = data.timezone;
    await prisma.user.update({ where: { id: user.id }, data: { timezone: data.timezone } });
  }

  const tokens = await generateTokens(user.id);
  
  return {
    user: formatUserResponse(toDoc(user)),
    ...tokens
  };
};

export const refresh = async (token: string) => {
  const invalid = () => new AppError(401, 'INVALID_TOKEN', 'Refresh token is invalid or expired');

  // Defence in depth: reject anything not signed by us before touching the database.
  try {
    jwt.verify(token, getJwtRefreshSecret());
  } catch {
    throw invalid();
  }

  // Single atomic delete: a replayed or concurrent request finds nothing and gets 401.
  const userId = await consumeRefreshToken(refreshTokenStore, token);
  if (!userId || !(await prisma.user.findFirst({ where: { id: userId, isActive: { not: false } }, select: { id: true } }))) {
    throw invalid();
  }

  return generateTokens(userId);
};

export const logout = async (token: string) => {
  await prisma.refreshToken.updateMany({ where: { tokenHash: hashToken(token) }, data: { revokedAt: new Date() } });
};

/** Sign out everywhere: no device can renew its session any more (an access token already handed out ends within 15 minutes). */
export const logoutEverywhere = async (userId: string) => {
  await prisma.refreshToken.deleteMany({ where: { userId } });
};

/** Change the password of a signed-in user. Every other session ends; this one goes on with new tokens. */
export const changePassword = async (userId: string, currentPassword: string, newPassword: string) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true, email: true, name: true } });
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new AppError(400, 'WRONG_PASSWORD', 'Your current password is not correct'); // not 401: the session itself is fine
  }
  if (currentPassword === newPassword) throw new AppError(400, 'VALIDATION_ERROR', 'Please choose a password that is different from the current one');
  const problem = passwordProblem(newPassword, user);
  if (problem) throw new AppError(400, 'VALIDATION_ERROR', problem);

  const passwordHash = await bcrypt.hash(newPassword, 10);
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
    prisma.refreshToken.deleteMany({ where: { userId } }),
  ]);
  return generateTokens(userId);
};

/** What a person who forgot their password can really do. There is no e-mail service, so nothing is sent and nothing is pretended. */
export const FORGOT_PASSWORD_HELP =
  'Kaizen cannot send e-mails yet, so it cannot send you a reset link. Please ask the person who runs this Kaizen server: they can set a new password for you. After signing in with it, change it under Settings.';
