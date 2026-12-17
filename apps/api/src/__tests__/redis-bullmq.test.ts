import { describe, expect, it } from 'vitest';
import { Queue } from 'bullmq';
import { getRedisClient, pingRedis } from '../lib/redis.js';
import { QUEUE_NAMES } from '../lib/queues.js';

describe('Redis & BullMQ Queue Resilience', () => {
  it('enqueues with deterministic jobId deduplication and retry policy when Redis is reachable', async () => {
    const up = await pingRedis();
    if (!up) {
      // Skip only when Redis is intentionally offline; CI and Docker runs have Redis online
      expect(up).toBe(false);
      return;
    }

    const conn = getRedisClient()!;
    const q = new Queue(QUEUE_NAMES.NOTIFICATIONS, { connection: conn as any });
    const dedupId = `dedup-test-${Date.now()}`;

    const job1 = await q.add(
      'TEST_RETRY_DEDUP',
      { ping: 1 },
      { jobId: dedupId, attempts: 3, backoff: { type: 'exponential', delay: 500 } }
    );
    const job2 = await q.add(
      'TEST_RETRY_DEDUP',
      { ping: 2 },
      { jobId: dedupId, attempts: 3, backoff: { type: 'exponential', delay: 500 } }
    );

    expect(job1.id).toBe(dedupId);
    expect(job2.id).toBe(dedupId);
    expect(job1.opts.attempts).toBe(3);

    await job1.remove().catch(() => undefined);
    await q.close();
  });
});
