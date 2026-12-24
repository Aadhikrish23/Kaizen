/**
 * For the person who runs the server: give somebody who forgot their password a new, temporary one. It is shown once here (hand it over
 * in person or by phone), all their sessions end, and they change it under Settings.
 *   npm run reset-password -- someone@example.com        (production image: node dist/scripts/resetPassword.js <email>)
 */
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { prisma } from '../config/prisma';

dotenv.config();

const main = async () => {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email.includes('@')) {
    console.error('Usage: npm run reset-password -- <email>');
    process.exitCode = 1;
    return;
  }
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) {
    console.error(`No user with email ${email}.`);
    process.exitCode = 2;
    return;
  }
  const temporary = crypto.randomBytes(9).toString('base64url');
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(temporary, 10) } }),
    prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
  ]);
  console.log(`Temporary password for ${email}: ${temporary}`);
};

main()
  .catch((err) => {
    console.error('reset-password failed:', err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
