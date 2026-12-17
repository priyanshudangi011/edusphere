import crypto from 'node:crypto';
import {
  prisma,
  chunkMarkdownText,
  computeDeterministicEmbedding,
  OutboxStatus,
} from '@edusphere/database';
import { logger } from './logger.js';

export async function handleOutboxAction(eventType: string, payload: Record<string, unknown>) {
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

export async function pollOutboxEventsWithLeaderLock() {
  const lockRows = await prisma.$queryRaw<{ acquired: boolean }[]>`
    SELECT pg_try_advisory_lock(88442211) AS acquired
  `;
  if (!lockRows[0]?.acquired) return;

  try {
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
  } catch (err) {
    logger.error('Outbox leader poll error', { error: String(err) });
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(88442211)`.catch(() => undefined);
  }
}
