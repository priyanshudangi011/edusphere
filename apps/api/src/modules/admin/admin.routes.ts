import { Router, type Request, type Response } from 'express';
import { prisma, Role } from '@edusphere/database';
import { Errors } from '../../lib/errors.js';
import { assertUuid } from '../../lib/validate.js';
import { recordAuditLog } from '../../lib/audit.js';
import { getQueues, QUEUE_NAMES } from '../../lib/queues.js';
import { isRedisHealthy } from '../../lib/redis.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole(Role.ADMIN));

// Platform Overview + AI Observability + Queue Metrics
adminRouter.get('/overview', async (req: Request, res: Response, next) => {
  try {
    const orgId = req.auth!.organizationId;

    const [
      userCount,
      courseCount,
      enrollmentCount,
      certificateCount,
      auditLogs,
      flags,
      prompts,
      aiUsage,
      outboxPending,
      outboxFailed,
    ] = await Promise.all([
      prisma.membership.count({ where: { organizationId: orgId } }),
      prisma.course.count({ where: { organizationId: orgId } }),
      prisma.enrollment.count({ where: { organizationId: orgId } }),
      prisma.certificate.count({ where: { course: { organizationId: orgId } } }),
      prisma.auditLog.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: { actor: { select: { email: true, fullName: true } } },
      }),
      prisma.featureFlag.findMany({ orderBy: { key: 'asc' } }),
      prisma.promptVersion.findMany({ orderBy: [{ promptKey: 'asc' }, { createdAt: 'desc' }] }),
      prisma.aiUsageRecord.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      prisma.outboxEvent.count({ where: { status: 'PENDING' } }),
      prisma.outboxEvent.count({ where: { status: 'FAILED' } }),
    ]);

    const avgLatencyMs =
      aiUsage.length > 0
        ? Math.round(aiUsage.reduce((a, r) => a + r.latencyMs, 0) / aiUsage.length)
        : 0;
    const totalCostUsd = aiUsage.reduce((a, r) => a + Number(r.estimatedCostUsd), 0);
    const fallbackCount = aiUsage.filter((r) => r.fallbackUsed).length;

    let queueMetrics: Record<string, unknown> = { redisHealthy: isRedisHealthy(), queues: {} };
    const qMap = await getQueues();
    if (qMap) {
      const counts: Record<string, unknown> = {};
      for (const name of Object.values(QUEUE_NAMES)) {
        counts[name] = await qMap[name].getJobCounts('waiting', 'active', 'completed', 'failed');
      }
      queueMetrics = { redisHealthy: true, queues: counts };
    }

    res.json({
      success: true,
      data: {
        stats: { userCount, courseCount, enrollmentCount, certificateCount },
        aiObservability: {
          totalRequests: aiUsage.length,
          avgLatencyMs,
          totalCostUsd: Number(totalCostUsd.toFixed(6)),
          fallbackCount,
          recentRecords: aiUsage.slice(0, 15),
        },
        queueMetrics,
        outbox: { pending: outboxPending, failed: outboxFailed },
        flags,
        prompts,
        auditLogs,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// List users & roles in tenant
adminRouter.get('/users', async (req: Request, res: Response, next) => {
  try {
    const memberships = await prisma.membership.findMany({
      where: { organizationId: req.auth!.organizationId },
      include: {
        user: { select: { id: true, email: true, fullName: true, isActive: true, createdAt: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ success: true, data: memberships, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Update user role or active status
adminRouter.patch('/users/:userId/role', async (req: Request, res: Response, next) => {
  try {
    const userId = assertUuid(String(req.params.userId), 'userId');
    const role = req.body?.role as Role;
    if (!Object.values(Role).includes(role)) {
      throw Errors.badRequest('Invalid role value');
    }

    const updated = await prisma.membership.update({
      where: {
        userId_organizationId: { userId, organizationId: req.auth!.organizationId },
      },
      data: { role },
    });

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      actorUserId: req.auth!.userId,
      action: 'USER_ROLE_UPDATED',
      entityType: 'Membership',
      entityId: updated.id,
      requestId: req.requestId,
      metadata: { targetUserId: userId, newRole: role },
    });

    res.json({ success: true, data: updated, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Toggle Feature Flag (including AI Kill Switch)
adminRouter.patch('/flags/:key', async (req: Request, res: Response, next) => {
  try {
    const key = String(req.params.key);
    const enabled = Boolean(req.body?.enabled);

    const flag = await prisma.featureFlag.upsert({
      where: { key },
      update: { enabled },
      create: { key, enabled },
    });

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      actorUserId: req.auth!.userId,
      action: 'FEATURE_FLAG_UPDATED',
      entityType: 'FeatureFlag',
      entityId: flag.id,
      requestId: req.requestId,
      metadata: { key, enabled },
    });

    res.json({ success: true, data: flag, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Rollback / Activate Prompt Version
adminRouter.post('/prompts/:promptKey/activate', async (req: Request, res: Response, next) => {
  try {
    const promptKey = String(req.params.promptKey);
    const version = String(req.body?.version ?? '');
    if (!version) throw Errors.badRequest('Target version is required');

    const target = await prisma.promptVersion.findUnique({
      where: { promptKey_version: { promptKey, version } },
    });
    if (!target) throw Errors.notFound('Prompt version not found');

    await prisma.$transaction([
      prisma.promptVersion.updateMany({
        where: { promptKey, isActive: true },
        data: { isActive: false },
      }),
      prisma.promptVersion.update({
        where: { id: target.id },
        data: { isActive: true },
      }),
    ]);

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      actorUserId: req.auth!.userId,
      action: 'PROMPT_VERSION_ACTIVATED',
      entityType: 'PromptVersion',
      entityId: target.id,
      requestId: req.requestId,
      metadata: { promptKey, version },
    });

    res.json({ success: true, data: { promptKey, activeVersion: version }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Certificate Governance (list & revoke)
adminRouter.get('/certificates', async (req: Request, res: Response, next) => {
  try {
    const certs = await prisma.certificate.findMany({
      where: { course: { organizationId: req.auth!.organizationId } },
      orderBy: { issuedAt: 'desc' },
      take: 50,
    });
    res.json({ success: true, data: certs, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/certificates/:certId/revoke', async (req: Request, res: Response, next) => {
  try {
    const certId = assertUuid(String(req.params.certId), 'certId');
    const reason = String(req.body?.reason ?? 'Administrative revocation');
    const cert = await prisma.certificate.update({
      where: { id: certId },
      data: { revokedAt: new Date(), revocationReason: reason },
    });
    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      actorUserId: req.auth!.userId,
      action: 'CERTIFICATE_REVOKED',
      entityType: 'Certificate',
      entityId: certId,
      requestId: req.requestId,
      metadata: { reason },
    });
    res.json({ success: true, data: cert, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Recover failed / pending outbox jobs
adminRouter.post('/jobs/recover', async (req: Request, res: Response, next) => {
  try {
    const updated = await prisma.outboxEvent.updateMany({
      where: { status: 'FAILED' },
      data: { status: 'PENDING', nextAttemptAt: new Date() },
    });
    res.json({ success: true, data: { requeuedCount: updated.count }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Controlled Incident Simulation (Non-production / sandbox exercises only!)
adminRouter.post('/incidents/simulate', async (req: Request, res: Response, next) => {
  try {
    const scenario = String(req.body?.scenario ?? 'ai_kill_switch');
    let details: Record<string, unknown> = {};

    if (scenario === 'ai_kill_switch') {
      await prisma.featureFlag.upsert({
        where: { key: 'ai_assistant_enabled' },
        update: { enabled: false },
        create: { key: 'ai_assistant_enabled', enabled: false },
      });
      details = { action: 'ai_assistant_enabled set to false; core LMS remains operational' };
    } else if (scenario === 'prompt_rollback') {
      await prisma.$transaction([
        prisma.promptVersion.updateMany({
          where: { promptKey: 'learning_assistant' },
          data: { isActive: false },
        }),
        prisma.promptVersion.updateMany({
          where: { promptKey: 'learning_assistant', version: 'v1.0.0' },
          data: { isActive: true },
        }),
      ]);
      details = { action: 'Rolled back learning_assistant prompt to v1.0.0' };
    } else if (scenario === 'restore_nominal') {
      await prisma.featureFlag.upsert({
        where: { key: 'ai_assistant_enabled' },
        update: { enabled: true },
        create: { key: 'ai_assistant_enabled', enabled: true },
      });
      await prisma.$transaction([
        prisma.promptVersion.updateMany({
          where: { promptKey: 'learning_assistant' },
          data: { isActive: false },
        }),
        prisma.promptVersion.updateMany({
          where: { promptKey: 'learning_assistant', version: 'v2.0.0' },
          data: { isActive: true },
        }),
      ]);
      details = { action: 'Restored AI kill switch=true and prompt=v2.0.0' };
    }

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      actorUserId: req.auth!.userId,
      action: 'INCIDENT_SIMULATION_EXECUTED',
      entityType: 'System',
      requestId: req.requestId,
      metadata: { scenario, ...details },
    });

    res.json({ success: true, data: { scenario, ...details }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
