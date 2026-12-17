import { prisma } from '@edusphere/database';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { closeQueues } from './lib/queues.js';
import { closeRedis, pingRedis } from './lib/redis.js';

const app = createApp();

const server = app.listen(env.API_PORT, env.API_HOST, async () => {
  const redisOk = await pingRedis();
  logger.info('EduSphere API started', {
    port: env.API_PORT,
    env: env.NODE_ENV,
    redis: redisOk ? 'connected' : 'degraded',
  });
});

async function shutdown(signal: string) {
  logger.info(`Received ${signal}; starting graceful shutdown`);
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
