import crypto from 'node:crypto';
import express, { type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { prisma } from '@edusphere/database';
import { env } from './config/env.js';
import { pingRedis } from './lib/redis.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { coursesRouter } from './modules/courses/courses.routes.js';
import { learningRouter } from './modules/learning/learning.routes.js';
import { assessorRouter } from './modules/assessor/assessor.routes.js';
import { instructorRouter } from './modules/instructor/instructor.routes.js';
import { paymentsRouter } from './modules/payments/payments.routes.js';
import { mediaRouter, notificationsRouter } from './modules/notifications/notifications.routes.js';
import { aiRouter } from './modules/ai/ai.routes.js';
import { adminRouter } from './modules/admin/admin.routes.js';
import { docsRouter } from './modules/docs/openapi.routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(requestIdMiddleware);
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || env.CORS_ORIGINS.includes(origin)) {
          cb(null, true);
        } else {
          cb(new Error('CORS origin not allowed'));
        }
      },
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: env.NODE_ENV === 'test' ? 2000 : 200,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', limiter);

  // Health & Readiness
  app.get('/api/v1/health', async (req: Request, res: Response) => {
    let dbOk = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbOk = true;
    } catch {
      dbOk = false;
    }
    const redisOk = await pingRedis();

    res.status(dbOk ? 200 : 503).json({
      success: dbOk,
      data: {
        service: 'edusphere-api',
        status: dbOk ? (redisOk ? 'healthy' : 'degraded_redis') : 'unhealthy',
        postgres: dbOk ? 'connected' : 'disconnected',
        redis: redisOk ? 'connected' : 'degraded',
        timestamp: new Date().toISOString(),
      },
      meta: { requestId: req.requestId },
    });
  });

  // Deterministic SVG course cover artwork
  app.get('/api/v1/assets/course-cover/:slug.svg', (req: Request, res: Response) => {
    const slug = String(req.params.slug).replace(/[^a-z0-9-]/gi, '');
    const hash = crypto.createHash('md5').update(slug).digest();
    const palettes = [
      ['#4F46E5', '#0D9488'],
      ['#0F172A', '#6366F1'],
      ['#1E293B', '#F59E0B'],
      ['#312E81', '#14B8A6'],
      ['#0F766E', '#4F46E5'],
    ];
    const [c1, c2] = palettes[hash[0] % palettes.length];
    const label = slug
      .split('-')
      .slice(0, 3)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');

    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="640" height="360" fill="url(#g)" rx="16"/>
  <circle cx="540" cy="70" r="95" fill="#ffffff" fill-opacity="0.1"/>
  <circle cx="90" cy="300" r="110" fill="#ffffff" fill-opacity="0.08"/>
  <rect x="36" y="36" width="124" height="32" rx="16" fill="#ffffff" fill-opacity="0.18"/>
  <text x="98" y="57" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="13" font-weight="700" fill="#ffffff">EDUSPHERE</text>
  <text x="36" y="210" font-family="Inter,system-ui,sans-serif" font-size="28" font-weight="700" fill="#ffffff">${label}</text>
  <text x="36" y="248" font-family="Inter,system-ui,sans-serif" font-size="15" fill="#E2E8F0">Interactive Curriculum &amp; Verified Certification</text>
</svg>`);
  });

  app.use('/api/v1/auth', authRouter);
  app.use('/api/v1/courses', coursesRouter);
  app.use('/api/v1/learning', learningRouter);
  app.use('/api/v1/assessor', assessorRouter);
  app.use('/api/v1/instructor', instructorRouter);
  app.use('/api/v1/payments', paymentsRouter);
  app.use('/api/v1/notifications', notificationsRouter);
  app.use('/api/v1/media', mediaRouter);
  app.use('/api/v1/ai', aiRouter);
  app.use('/api/v1/admin', adminRouter);
  app.use('/api/v1', docsRouter);

  app.use((req, res) => {
    res.status(404).json({
      success: false,
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: `Cannot ${req.method} ${req.originalUrl}`,
        requestId: req.requestId,
      },
    });
  });

  app.use(errorHandler);
  return app;
}
