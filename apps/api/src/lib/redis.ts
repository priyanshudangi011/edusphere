import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { logger } from './logger.js';

let redisClient: Redis | null = null;
let redisHealthy = false;

export function getRedisClient(): Redis | null {
  if (redisClient) return redisClient;
  try {
    const isTls = env.REDIS_URL.startsWith('rediss://');
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: true,
      ...(isTls ? { tls: { rejectUnauthorized: true } } : {}),
      retryStrategy(times: number) {
        if (times > 5) return null;
        return Math.min(times * 500, 3000);
      },
    });

    redisClient.on('ready', () => {
      redisHealthy = true;
      logger.info('Redis connection ready');
    });
    redisClient.on('error', (err: Error) => {
      redisHealthy = false;
      logger.warn('Redis error (degraded mode active)', { error: err.message });
    });
    redisClient.on('close', () => {
      redisHealthy = false;
    });

    return redisClient;
  } catch (err) {
    logger.warn('Redis initialization failed', { error: String(err) });
    return null;
  }
}

export async function pingRedis(): Promise<boolean> {
  const client = getRedisClient();
  if (!client) return false;
  try {
    if (client.status === 'wait') {
      await client.connect();
    }
    const res = await Promise.race([
      client.ping(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), 1500)),
    ]);
    redisHealthy = res === 'PONG';
    return redisHealthy;
  } catch {
    redisHealthy = false;
    return false;
  }
}

export function isRedisHealthy(): boolean {
  return redisHealthy;
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
    } catch {
      redisClient.disconnect();
    }
    redisClient = null;
    redisHealthy = false;
  }
}
