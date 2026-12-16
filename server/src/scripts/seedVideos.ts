
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { prisma } from '../config/prisma';

dotenv.config();


async function updateVideos() {
    await prisma.$connect();
  console.log('[VideoUpdater] Connected to PostgreSQL.');

  const videoData = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'exerciseVideoData.json'), 'utf8')
  );

  let updated = 0;
  for (const [name, meta] of Object.entries(videoData)) {
        // Exact name, case-insensitive (mode: 'insensitive' on equals does not treat % or _ as wildcards)
    const res = await prisma.exercise.updateMany({
      where: { name: { equals: name, mode: 'insensitive' } },
      data: { videoUrl: (meta as any).videoUrl, formTips: (meta as any).formTips },
    });
    updated += res.count;
  }

  console.log(`[VideoUpdater] Updated ${updated} exercise records with live video URLs and form tips!`);
  process.exit(0);
}

updateVideos().catch(err => {
  console.error(err);
  process.exit(1);
});
