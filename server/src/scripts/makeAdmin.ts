/**
 * Promote an existing user to admin. This is the ONLY way to create an admin: no API endpoint can set the role.
 *   npm run make-admin -- someone@example.com
  * Reads DATABASE_URL from the environment / server/.env like the server does.
 */
import dotenv from 'dotenv';
import { prisma } from '../config/prisma';

dotenv.config();

const main = async () => {
  const email = (process.argv[2] || '').trim().toLowerCase();
  if (!email || !email.includes('@')) {
    console.error('Usage: npm run make-admin -- <email>');
    process.exit(1);
  }
    const user = await prisma.user.update({ where: { email }, data: { role: 'admin', isActive: true } }).catch((e) => (e?.code === 'P2025' ? null : Promise.reject(e)));
  if (!user) {
    console.error(`No user with email ${email}. Register the account first, then run this again.`);
        await prisma.$disconnect();
    process.exit(2);
  }
  console.log(`${user.email} is now an admin.`);
    await prisma.$disconnect();
};

main().catch((err) => {
  console.error('make-admin failed:', err.message);
  process.exit(1);
});
