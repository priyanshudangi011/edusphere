import { Worker, type Job } from 'bullmq';
import { prisma, OutboxStatus } from '@edusphere/database';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { handleOutboxAction, pollOutboxEventsWithLeaderLock } from './lib/outboxProcessor.js';
import { closeQueues, QUEUE_NAMES } from './lib/queues.js';
import { closeRedis, getRedisClient, pingRedis } from './lib/redis.js';

const app = createApp();
let embeddedPoller: NodeJS.Timeout | null = null;
const embeddedWorkers: Worker[] = [];

const server = app.listen(env.API_PORT, env.API_HOST, async () => {
  const redisOk = await pingRedis();
  logger.info('EduSphere API started', {
    port: env.API_PORT,
    env: env.NODE_ENV,
    redis: redisOk ? 'connected' : 'degraded',
  });

  if (redisOk && process.env.ENABLE_BULLMQ_WORKER === 'true') {
    const conn = getRedisClient();
    if (conn) {
      for (const qName of Object.values(QUEUE_NAMES)) {
        const w = new Worker(
          qName,
          async (job: Job) => {
            const { outboxId, eventType, payload } = job.data as {
              outboxId?: string;
              eventType: string;
              payload: Record<string, unknown>;
            };
            await handleOutboxAction(eventType, payload);
            if (outboxId) {
              await prisma.outboxEvent.updateMany({
                where: { id: outboxId },
                data: { status: OutboxStatus.PROCESSED, processedAt: new Date() },
              });
            }
          },
          {
            connection: conn as any,
            concurrency: 2,
            stalledInterval: 300000,
            drainDelay: 30,
          }
        );
        embeddedWorkers.push(w);
      }
      logger.info('Embedded BullMQ workers started (low-command Upstash mode)');
    }
  }

  if (process.env.ENABLE_EMBEDDED_OUTBOX_POLLER === 'true') {
    embeddedPoller = setInterval(() => {
      pollOutboxEventsWithLeaderLock().catch((err) =>
        logger.error('Embedded outbox poller error', { error: String(err) })
      );
    }, 30000);
    logger.info('Embedded PostgreSQL advisory-lock outbox poller enabled (30s)');
  }
});

async function shutdown(signal: string) {
  logger.info(`Received ${signal}; starting graceful shutdown`);
  if (embeddedPoller) clearInterval(embeddedPoller);
  await Promise.all(embeddedWorkers.map((w) => w.close().catch(() => undefined)));
  server.close(async () => {
    await closeQueues();
    await closeRedis();
    await prisma.$disconnect();
    logger.info('Graceful shutdown complete');
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
