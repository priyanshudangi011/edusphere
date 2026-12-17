import { Queue } from 'bullmq';
import { prisma } from '@edusphere/database';
import { getRedisClient, pingRedis } from './redis.js';
import { logger } from './logger.js';

export const QUEUE_NAMES = {
  NOTIFICATIONS: 'edusphere-notifications',
  CERTIFICATES: 'edusphere-certificates',
  AI_INGESTION: 'edusphere-ai-ingestion',
} as const;

let queues: Record<string, Queue> | null = null;

export async function getQueues(): Promise<Record<string, Queue> | null> {
  if (queues) return queues;
  const healthy = await pingRedis();
  if (!healthy) return null;
  const conn = getRedisClient();
  if (!conn) return null;

  queues = {
    [QUEUE_NAMES.NOTIFICATIONS]: new Queue(QUEUE_NAMES.NOTIFICATIONS, { connection: conn as any }),
    [QUEUE_NAMES.CERTIFICATES]: new Queue(QUEUE_NAMES.CERTIFICATES, { connection: conn as any }),
    [QUEUE_NAMES.AI_INGESTION]: new Queue(QUEUE_NAMES.AI_INGESTION, { connection: conn as any }),
  };
  return queues;
}

export async function enqueueOutboxEvent(
  eventType: string,
  aggregateType: string,
  aggregateId: string,
  payloadJson: Record<string, unknown>
): Promise<void> {
  const outbox = await prisma.outboxEvent.create({
    data: {
      eventType,
      aggregateType,
      aggregateId,
      payloadJson: payloadJson as any,
      status: 'PENDING',
    },
  });

  try {
    const qMap = await getQueues();
    if (!qMap) {
      logger.warn('Redis unavailable; outbox event queued in PostgreSQL for recovery', {
        outboxId: outbox.id,
        eventType,
      });
      return;
    }

    const targetQueue =
      eventType.startsWith('CERTIFICATE')
        ? QUEUE_NAMES.CERTIFICATES
        : eventType.startsWith('AI_')
          ? QUEUE_NAMES.AI_INGESTION
          : QUEUE_NAMES.NOTIFICATIONS;

    await qMap[targetQueue].add(
      eventType,
      { outboxId: outbox.id, eventType, aggregateType, aggregateId, payload: payloadJson },
      {
        jobId: outbox.id,
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      }
    );
  } catch (err) {
    logger.warn('Failed to enqueue to BullMQ; preserved in PostgreSQL outbox', {
      outboxId: outbox.id,
      error: String(err),
    });
  }
}

export async function closeQueues(): Promise<void> {
  if (!queues) return;
  await Promise.all(Object.values(queues).map((q) => q.close().catch(() => undefined)));
  queues = null;
}
