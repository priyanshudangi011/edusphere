import crypto from 'node:crypto';
import { Worker, type Job } from 'bullmq';
import {
  prisma,
  chunkMarkdownText,
  computeDeterministicEmbedding,
  OutboxStatus,
} from '@edusphere/database';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { QUEUE_NAMES } from './lib/queues.js';
import { closeRedis, getRedisClient, pingRedis } from './lib/redis.js';

async function handleOutboxAction(eventType: string, payload: Record<string, unknown>) {
  if (eventType === 'CERTIFICATE_ISSUED' && payload.userId && payload.organizationId) {
    await prisma.notification.create({
      data: {
        userId: String(payload.userId),
        organizationId: String(payload.organizationId),
        type: 'CERTIFICATE_ISSUED',
        title: 'Certificate Ready',
        body: `Your certificate ${payload.certificateCode ?? ''} has been issued and verified.`,
        metadataJson: payload as any,
      },
    });
  } else if (eventType === 'GRADE_PUBLISHED' && payload.userId && payload.organizationId) {
    await prisma.notification.create({
      data: {
        userId: String(payload.userId),
        organizationId: String(payload.organizationId),
        type: 'GRADE_PUBLISHED',
        title: `Grade Published: ${payload.courseTitle ?? 'Course'}`,
        body: `Your submission has been evaluated (${payload.percentage ?? ''}%).`,
        metadataJson: payload as any,
      },
    });
  } else if (eventType === 'AI_REINDEX_COURSE' && payload.courseId && payload.organizationId) {
    const courseId = String(payload.courseId);
    const orgId = String(payload.organizationId);
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      include: {
        topics: {
          orderBy: { sortOrder: 'asc' },
          include: { lessons: { orderBy: { sortOrder: 'asc' } } },
        },
      },
    });
    if (!course) return;

    const fullText = [
      `Course: ${course.title}`,
      `Category: ${course.category} | Difficulty: ${course.difficulty}`,
      `Description: ${course.description}`,
      ...course.topics.flatMap((t) =>
        t.lessons.map((l) => `Lesson: ${l.title}\n${l.contentMarkdown}`)
      ),
    ].join('\n\n');

    const contentHash = crypto.createHash('sha256').update(fullText).digest('hex');

    await prisma.$transaction(async (tx) => {
      await tx.aiDocument.updateMany({
        where: { organizationId: orgId, courseId, status: 'ACTIVE' },
        data: { status: 'REVOKED' },
      });
      const version = Number(payload.version ?? course.currentVersion);
      const doc = await tx.aiDocument.upsert({
        where: {
          organizationId_sourceRef_version: {
            organizationId: orgId,
            sourceRef: `course:${courseId}:v${version}`,
            version,
          },
        },
        update: { status: 'ACTIVE', contentHash, title: course.title },
        create: {
          organizationId: orgId,
          courseId,
          sourceType: 'COURSE_CONTENT',
          sourceRef: `course:${courseId}:v${version}`,
          title: course.title,
          contentHash,
          allowedRoles: ['LEARNER', 'INSTRUCTOR', 'COURSE_AUTHOR', 'ASSESSOR', 'ADMIN'],
          status: 'ACTIVE',
          version,
        },
      });
      await tx.aiChunk.deleteMany({ where: { documentId: doc.id } });
      const chunks = chunkMarkdownText(fullText, 650, 100);
      for (let i = 0; i < chunks.length; i++) {
        await tx.aiChunk.create({
          data: {
            documentId: doc.id,
            chunkIndex: i,
            chunkText: chunks[i],
            tokenCount: Math.ceil(chunks[i].length / 4),
            embeddingVersion: 'edusphere-hash-emb-v1',
            embeddingVector: computeDeterministicEmbedding(chunks[i]),
            metadataJson: { courseId, courseSlug: course.slug, courseTitle: course.title },
          },
        });
      }
    });
  }
}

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

async function pollOutboxEvents() {
  const pending = await prisma.outboxEvent.findMany({
    where: { status: OutboxStatus.PENDING, nextAttemptAt: { lte: new Date() } },
    orderBy: { createdAt: 'asc' },
    take: 20,
  });

  for (const evt of pending) {
    try {
      await handleOutboxAction(evt.eventType, (evt.payloadJson as Record<string, unknown>) ?? {});
      await prisma.outboxEvent.update({
        where: { id: evt.id },
        data: { status: OutboxStatus.PROCESSED, processedAt: new Date() },
      });
    } catch (err) {
      const nextAttempts = evt.attempts + 1;
      await prisma.outboxEvent.update({
        where: { id: evt.id },
        data: {
          attempts: nextAttempts,
          status: nextAttempts >= 5 ? OutboxStatus.FAILED : OutboxStatus.PENDING,
          nextAttemptAt: new Date(Date.now() + nextAttempts * 5000),
          lastError: String(err),
        },
      });
    }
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
    pollOutboxEvents().catch((err) =>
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
