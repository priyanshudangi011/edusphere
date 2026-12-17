import { Worker, type Job } from 'bullmq';
import { prisma, OutboxStatus } from '@edusphere/database';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { QUEUE_NAMES } from './lib/queues.js';
import { handleOutboxAction, pollOutboxEventsWithLeaderLock } from './lib/outboxProcessor.js';
import { closeRedis, getRedisClient, pingRedis } from './lib/redis.js';

async function processJob(job: Job) {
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
}

async function main() {
  const workers: Worker[] = [];
  const redisUp = await pingRedis();
  const conn = getRedisClient();

  if (redisUp && conn) {
    for (const qName of Object.values(QUEUE_NAMES)) {
      const w = new Worker(qName, processJob, {
        connection: conn as any,
        concurrency: 5,
      });
      w.on('failed', (job, err) => {
        logger.error('BullMQ job failed', { queue: qName, jobId: job?.id, error: err.message });
      });
      workers.push(w);
    }
    logger.info('EduSphere BullMQ workers started', { queues: Object.values(QUEUE_NAMES), env: env.NODE_ENV });
  } else {
    logger.warn('Redis unavailable; running PostgreSQL Outbox fallback poller');
  }

  const timer = setInterval(() => {
    pollOutboxEventsWithLeaderLock().catch((err) =>
      logger.error('Outbox polling error', { error: String(err) })
    );
  }, 5000);

  const shutdown = async () => {
    clearInterval(timer);
    await Promise.all(workers.map((w) => w.close()));
    await closeRedis();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  logger.error('Worker bootstrap failed', { error: String(err) });
  process.exit(1);
});
