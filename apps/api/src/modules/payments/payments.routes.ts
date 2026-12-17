import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { prisma, CourseStatus, EnrollmentStatus, PaymentStatus } from '@edusphere/database';
import { env } from '../../config/env.js';
import { Errors } from '../../lib/errors.js';
import { assertUuid } from '../../lib/validate.js';
import { recordAuditLog } from '../../lib/audit.js';
import { requireAuth } from '../../middleware/auth.js';

export const paymentsRouter = Router();

export function signSandboxWebhook(payloadJson: string): string {
  return crypto
    .createHmac('sha256', env.PAYMENT_WEBHOOK_SECRET)
    .update(payloadJson)
    .digest('hex');
}

// Create Sandbox Checkout Session for a Paid Course
paymentsRouter.post('/sandbox/checkout', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const courseId = assertUuid(String(req.body?.courseId ?? ''), 'courseId');
    const idempotencyKey = String(req.body?.idempotencyKey ?? crypto.randomUUID());
    const userId = req.auth!.userId;
    const orgId = req.auth!.organizationId;

    const course = await prisma.course.findFirst({
      where: { id: courseId, organizationId: orgId, status: CourseStatus.PUBLISHED },
    });
    if (!course) throw Errors.notFound('Course not found');
    if (course.priceCents <= 0) {
      throw Errors.badRequest('Course is free; enroll directly without payment');
    }

    const existing = await prisma.paymentTransaction.findUnique({
      where: { idempotencyKey },
    });
    if (existing) {
      res.json({ success: true, data: existing, meta: { requestId: req.requestId } });
      return;
    }

    const txRecord = await prisma.paymentTransaction.create({
      data: {
        userId,
        courseId,
        idempotencyKey,
        amountCents: course.priceCents,
        currency: course.currency,
        status: PaymentStatus.PENDING,
        providerRef: `sbx_${crypto.randomBytes(6).toString('hex')}`,
      },
    });

    res.status(201).json({
      success: true,
      data: {
        transaction: txRecord,
        sandboxNote: 'Simulated sandbox payment only. Never enter real card details.',
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// Sandbox instant payment confirmation helper (creates signed webhook payload & processes idempotently)
paymentsRouter.post('/sandbox/confirm/:transactionId', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const transactionId = assertUuid(String(req.params.transactionId), 'transactionId');
    const txRecord = await prisma.paymentTransaction.findUnique({
      where: { id: transactionId },
      include: { course: true },
    });
    if (!txRecord || txRecord.userId !== req.auth!.userId) {
      throw Errors.notFound('Sandbox transaction not found');
    }

    const externalEventId = `evt_confirm_${txRecord.id}`;
    const result = await processVerifiedPaymentWebhook({
      provider: 'sandbox-pay',
      externalEventId,
      eventType: 'payment.succeeded',
      transactionId: txRecord.id,
      requestId: req.requestId,
    });

    res.json({ success: true, data: result, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

async function processVerifiedPaymentWebhook(params: {
  provider: string;
  externalEventId: string;
  eventType: string;
  transactionId: string;
  requestId?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const duplicate = await tx.webhookEvent.findUnique({
      where: {
        provider_externalEventId: {
          provider: params.provider,
          externalEventId: params.externalEventId,
        },
      },
    });
    if (duplicate) {
      return { deduplicated: true, webhookEventId: duplicate.id };
    }

    const payment = await tx.paymentTransaction.findUnique({
      where: { id: params.transactionId },
      include: { course: true },
    });
    if (!payment) throw Errors.notFound('Payment transaction not found');

    const webhook = await tx.webhookEvent.create({
      data: {
        provider: params.provider,
        externalEventId: params.externalEventId,
        eventType: params.eventType,
        payloadJson: params as any,
        signatureValid: true,
        status: 'PROCESSED',
      },
    });

    if (params.eventType === 'payment.succeeded') {
      await tx.paymentTransaction.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.SUCCEEDED, confirmedAt: new Date() },
      });

      const existingEnrollment = await tx.enrollment.findUnique({
        where: { userId_courseId: { userId: payment.userId, courseId: payment.courseId } },
      });
      if (!existingEnrollment) {
        await tx.enrollment.create({
          data: {
            userId: payment.userId,
            courseId: payment.courseId,
            organizationId: payment.course.organizationId,
            status: EnrollmentStatus.ACTIVE,
            progressPercent: 0,
            paymentTransactionId: payment.id,
          },
        });
      }

      await recordAuditLog({
        organizationId: payment.course.organizationId,
        actorUserId: payment.userId,
        action: 'SANDBOX_PAYMENT_CONFIRMED',
        entityType: 'PaymentTransaction',
        entityId: payment.id,
        requestId: params.requestId,
      });
    }

    return { deduplicated: false, webhookEventId: webhook.id, status: 'SUCCEEDED' };
  });
}

// Signed Sandbox Webhook Endpoint (Verifies HMAC signature + Deduplicates externalEventId!)
paymentsRouter.post('/webhooks/sandbox', async (req: Request, res: Response, next) => {
  try {
    const signature = req.header('X-EduSphere-Signature') ?? '';
    const rawBody = JSON.stringify(req.body ?? {});
    const expected = signSandboxWebhook(rawBody);

    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw Errors.unauthorized('Invalid sandbox webhook HMAC signature', 'INVALID_WEBHOOK_SIGNATURE');
    }

    const { externalEventId, eventType, transactionId } = req.body ?? {};
    if (!externalEventId || !eventType || !transactionId) {
      throw Errors.badRequest('externalEventId, eventType, and transactionId are required');
    }

    const result = await processVerifiedPaymentWebhook({
      provider: 'sandbox-pay',
      externalEventId: String(externalEventId),
      eventType: String(eventType),
      transactionId: assertUuid(String(transactionId), 'transactionId'),
      requestId: req.requestId,
    });

    res.json({ success: true, data: result, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
