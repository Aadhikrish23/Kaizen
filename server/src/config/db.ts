import { prisma } from './prisma';
import { defaultAdminWarning, LEGACY_DEFAULT_ADMIN_EMAIL } from '../features/admin/admin.logic';

/** Log-only: tell operators if the legacy default admin account (old migration script) exists. Never blocks startup. */
const warnIfDefaultAdmin = async () => {
  try {
    const users = await prisma.user.findMany({ where: { email: LEGACY_DEFAULT_ADMIN_EMAIL }, select: { email: true, role: true, isActive: true } });
    const warning = defaultAdminWarning(users as any);
    if (warning) console.error(`[Kaizen SECURITY] ${warning}`);
  } catch {
    /* best effort */
  }
};

export const connectDB = async (): Promise<void> => {
  try {
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    console.log('[Kaizen DB] Connected to PostgreSQL (schema kaizen)');
    await warnIfDefaultAdmin();
  } catch (error) {
    console.error(`[Kaizen DB] Connection Error: ${(error as Error).message}`);
    // In dev, we don't crash the server so routes can still be inspected if Postgres isn't running locally yet
    if (process.env.NODE_ENV === 'production') {
      process.exit(1);
    }
  }
};

/** Live check for the health endpoint (bounded, so a hung database cannot hang the probe). */
export const isDbUp = async (): Promise<boolean> => {
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
    ]);
    return true;
  } catch {
    return false;
  }
};
