
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { prisma } from '../config/prisma';
import { COMPREHENSIVE_EXERCISE_CATALOG } from '../features/planner/engine/exerciseCatalog';

dotenv.config();


async function updateVideos() {
    await prisma.$connect();
  console.log('[VideoUpdater] Connected to PostgreSQL.');

  const videoData = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'exerciseVideoData.json'), 'utf8')
  );

  // Exercises of the planner's catalog get their video and steps from there when the server starts
  const inCatalog = new Set(COMPREHENSIVE_EXERCISE_CATALOG.map((e) => e.name.toLowerCase()));
  let updated = 0;
  for (const [name, meta] of Object.entries(videoData)) {
    if (inCatalog.has(name.toLowerCase())) continue;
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
