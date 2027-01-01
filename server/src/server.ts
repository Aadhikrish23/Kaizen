import express, { Request, Response } from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import compression from 'compression';
import { queryGuard } from './middleware/queryGuard';
import { connectDB, isDbUp } from './config/db';
import { assertSecretsConfigured } from './config/secrets';
import { createApiLimiter, trustProxySetting } from './middleware/globalRateLimit';
import { syncCatalogWithDb } from './features/planner/planner.service';
import { isInternalRequest } from './middleware/internalAuth';

// 1. Load environment variables
dotenv.config();

// 2. Initialize Express application
const app = express();
const PORT = process.env.PORT || 5000;

// 3. Validate secrets, then connect to PostgreSQL
assertSecretsConfigured();
// The exercise directory is there before the first person opens it
connectDB().then(syncCatalogWithDb).catch((err) => console.error('[Kaizen Server] Exercise catalog not updated:', err));

// 4. Middlewares
app.set('trust proxy', trustProxySetting());
app.use(helmet());
app.use(compression());
app.use(queryGuard);

// Public health check: mounted before the rate limiter and auth so probes are never blocked.
app.get('/api/v1/health', async (req: Request, res: Response) => {
  res.json({
    success: true,
    data: { status: 'ok', db: (await isDbUp()) ? 'up' : 'down' }
  });
});

// Before the limiter: a browser must be able to read a "too many requests" answer, and its preflight requests are not counted
app.use(cors({
  origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  credentials: true,
  maxAge: 600
}));

// The reminders router is polled by every open tab, so it must not drain the budget of the app. It is exempt here ONLY because it
// carries its own limits (see reminders.routes.ts): a generous IP ceiling before `protect` and a per-user limiter after it.
app.use('/api', createApiLimiter((req) => {
  const path = req.originalUrl.split('?')[0];
  if (path.startsWith('/api/v1/reminders')) return true;
  // The AI service calls back into this API as the user: with the shared server secret those calls skip the budget
  // (it would otherwise be shared by every user's AI request). Never for sign-in/sign-up, which keep their IP protection.
  return !path.startsWith('/api/v1/auth') && isInternalRequest(req);
}));

app.use(express.json());

// 5. Feature Route Handlers
import waterRouter from './features/water/water.routes';
import habitsRouter from './features/habits/habits.routes';
import mealsRouter from './features/meals/meals.routes';
import weightRouter from './features/weight/weight.routes';
import exercisesRouter from './features/exercises/exercises.routes';
import workoutsRouter from './features/workouts/workouts.routes';
import summaryRouter from './features/summary/summary.routes';
import authRouter from './features/auth/auth.routes';
import profileRouter from './features/profile/profile.routes';
import foodsRouter from './features/foods/foods.routes';
import recipesRouter from './features/recipes/recipes.routes';
import measurementsRouter from './features/measurements/measurements.routes';
import routinesRouter from './features/routines/routines.routes';
import inventoryRouter from './features/inventory/inventory.routes';
import plannerRouter from './features/planner/planner.routes';
import sleepRouter from './features/sleep/sleep.routes';
import analyticsRouter from './features/analytics/analytics.routes';
import aiRouter from './features/ai/ai.routes';
import searchRouter from './features/search/search.routes';
import adminRouter from './features/admin/admin.routes';
import remindersRouter from './features/reminders/reminders.routes';
import reportsRouter from './features/reports/reports.routes';
import gamificationRouter from './features/gamification/gamification.routes';
import externalFoodRouter from './features/externalFood/externalFood.routes';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yamljs';
import path from 'path';

app.use(cookieParser());

const swaggerDocument = YAML.load(path.join(__dirname, 'docs', 'swagger.yml'));
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/profile', profileRouter);
app.use('/api/v1/foods', foodsRouter);
app.use('/api/v1/recipes', recipesRouter);
app.use('/api/v1/analytics', analyticsRouter);
app.use('/api/v1/ai', aiRouter);
app.use('/api/v1/search', searchRouter);
app.use('/api/v1/admin', adminRouter);
app.use('/api/v1/reminders', remindersRouter);
app.use('/api/v1/reports', reportsRouter);
app.use('/api/v1/gamification', gamificationRouter);
app.use('/api/v1/external', externalFoodRouter);
app.use('/api/v1/water', waterRouter);
app.use('/api/v1/habits', habitsRouter);
app.use('/api/v1/meals', mealsRouter);
app.use('/api/v1/weight', weightRouter);
app.use('/api/v1/exercises', exercisesRouter);
app.use('/api/v1/workouts', workoutsRouter);
app.use('/api/v1/summary', summaryRouter);
app.use('/api/v1/measurements', measurementsRouter);
app.use('/api/v1/routines', routinesRouter);
app.use('/api/v1/inventory', inventoryRouter);
app.use('/api/v1/planner', plannerRouter);
app.use('/api/v1/sleep', sleepRouter);

import { errorHandler } from './middleware/errorHandler';
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'There is nothing at this address' } });
});
app.use(errorHandler);

// 6. Start listener
app.listen(PORT, () => {
  console.log(`[Kaizen Server] Running on http://localhost:${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
});

export default app;
