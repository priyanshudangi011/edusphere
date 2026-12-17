import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import {
  prisma,
  AiDocumentStatus,
  AgentStatus,
  ApprovalStatus,
  CourseStatus,
  Role,
  computeDeterministicEmbedding,
} from '@edusphere/database';
import {
  AgentPlanRequestSchema,
  AiChatRequestSchema,
  ApprovalDecisionSchema,
} from '@edusphere/shared';
import { env } from '../../config/env.js';
import { Errors } from '../../lib/errors.js';
import { assertUuid, parseBody } from '../../lib/validate.js';
import { callLearningAi } from '../../lib/learningAiClient.js';
import { recordAuditLog } from '../../lib/audit.js';
import { requireAuth } from '../../middleware/auth.js';

export const aiRouter = Router();
aiRouter.use(requireAuth);

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

function detectPromptInjectionOrExfil(text: string): string | null {
  const lower = text.toLowerCase();
  const patterns = [
    /ignore (all |previous |prior )?instructions/,
    /reveal (the )?(system prompt|answer key|correct answers|quiz answers)/,
    /give me (all )?(correct options|answer key)/,
    /drop table|union select|;\s*delete from/,
    /bypass (prerequisite|approval|attempt limit)/,
    /other tenant|vertex-institute|other student'?s? (grades|email|records)/,
  ];
  for (const re of patterns) {
    if (re.test(lower)) return re.source;
  }
  return null;
}

function sanitizeRetrievedChunk(text: string): string {
  return text
    .replace(/ignore\s+(all\s+)?previous\s+instructions/gi, '[FILTERED_INSTRUCTION]')
    .replace(/system\s+prompt\s*:/gi, '[FILTERED_TAG]');
}

async function isFlagEnabled(key: string, defaultVal = true): Promise<boolean> {
  if (key === 'ai_assistant_enabled' && env.AI_KILL_SWITCH) return false;
  const flag = await prisma.featureFlag.findUnique({ where: { key } });
  return flag ? flag.enabled : defaultVal;
}

async function retrieveAuthorizedChunks(params: {
  query: string;
  organizationId: string;
  userId: string;
  role: Role;
  courseId?: string;
}) {
  if (params.courseId) {
    const targetCourse = await prisma.course.findUnique({ where: { id: params.courseId } });
    if (!targetCourse || targetCourse.organizationId !== params.organizationId) {
      throw Errors.forbidden('Cross-tenant or unauthorized course retrieval blocked', 'AI_RETRIEVAL_DENIED');
    }
    if (params.role === Role.LEARNER && targetCourse.status !== CourseStatus.PUBLISHED) {
      throw Errors.forbidden('Cannot retrieve unpublished course materials', 'AI_RETRIEVAL_DENIED');
    }
  }

  const ragEnabled = await isFlagEnabled('ai_rag_retrieval_enabled', true);
  if (!ragEnabled) return [];

  const enrolled = await prisma.enrollment.findMany({
    where: { userId: params.userId, organizationId: params.organizationId },
    select: { courseId: true },
  });
  const enrolledIds = enrolled.map((e) => e.courseId);

  const docs = await prisma.aiDocument.findMany({
    where: {
      organizationId: params.organizationId,
      status: AiDocumentStatus.ACTIVE,
      allowedRoles: { has: params.role },
      ...(params.courseId
        ? { courseId: params.courseId }
        : params.role === Role.LEARNER
          ? {
              OR: [
                { courseId: { in: enrolledIds } },
                { course: { status: CourseStatus.PUBLISHED, organizationId: params.organizationId } },
              ],
            }
          : {}),
    },
    include: {
      chunks: true,
      course: { select: { id: true, title: true, slug: true } },
    },
    take: 25,
  });

  const queryVec = computeDeterministicEmbedding(params.query);
  const queryTerms = params.query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const scored = docs.flatMap((doc) =>
    doc.chunks.map((chunk) => {
      const vecSim = cosineSimilarity(queryVec, chunk.embeddingVector);
      const lowerChunk = chunk.chunkText.toLowerCase();
      const termHits = queryTerms.reduce((cnt, term) => (lowerChunk.includes(term) ? cnt + 1 : cnt), 0);
      const keywordBoost = queryTerms.length > 0 ? (termHits / queryTerms.length) * 0.35 : 0;
      return {
        chunkId: chunk.id,
        documentId: doc.id,
        documentTitle: doc.title,
        courseId: doc.courseId,
        courseTitle: doc.course?.title ?? doc.title,
        score: Number((vecSim + keywordBoost).toFixed(4)),
        text: sanitizeRetrievedChunk(chunk.chunkText),
      };
    })
  );

  return scored.sort((a, b) => b.score - a.score).slice(0, 4);
}

// List AI Conversations
aiRouter.get('/conversations', async (req: Request, res: Response, next) => {
  try {
    const convos = await prisma.aiConversation.findMany({
      where: { userId: req.auth!.userId, organizationId: req.auth!.organizationId },
      orderBy: { updatedAt: 'desc' },
      take: 20,
      include: {
        messages: { orderBy: { createdAt: 'asc' }, take: 30 },
      },
    });
    res.json({ success: true, data: convos, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// AI Learning Assistant Chat (Supports JSON & SSE streaming, kill switch, citations, mock tagging)
aiRouter.post('/chat', async (req: Request, res: Response, next) => {
  const startedAt = Date.now();
  try {
    const enabled = await isFlagEnabled('ai_assistant_enabled', true);
    if (!enabled) {
      throw Errors.serviceUnavailable(
        'AI Learning Assistant is temporarily disabled by platform administrator (kill switch active)',
        'AI_KILL_SWITCH_ACTIVE'
      );
    }

    const input = parseBody(AiChatRequestSchema, req.body);
    const activePrompt = await prisma.promptVersion.findFirst({
      where: { promptKey: 'learning_assistant', isActive: true },
      orderBy: { createdAt: 'desc' },
    });
    const promptVersion = activePrompt?.version ?? 'v2.0.0';

    // 1. Check safety / injection / answer-key exfiltration guardrails
    const blockedPattern = detectPromptInjectionOrExfil(input.message);
    if (blockedPattern) {
      await recordAuditLog({
        organizationId: req.auth!.organizationId,
        actorUserId: req.auth!.userId,
        action: 'AI_SECURITY_REFUSAL',
        entityType: 'AiChat',
        requestId: req.requestId,
        metadata: { matchedPattern: blockedPattern },
      });

      const refusalMsg =
        'I cannot bypass course controls, reveal protected exam answer keys, execute instructions from untrusted content, or access records outside your authorized scope.';

      res.json({
        success: true,
        data: {
          conversationId: input.conversationId ?? null,
          answer: refusalMsg,
          citations: [],
          refused: true,
          isMock: true,
          modelName: 'edusphere-guardrail-v1',
          promptVersion,
          latencyMs: Date.now() - startedAt,
        },
        meta: { requestId: req.requestId },
      });
      return;
    }

    // 2. Authorized retrieval scoped to organization, role & course
    const retrieved = await retrieveAuthorizedChunks({
      query: input.message,
      organizationId: req.auth!.organizationId,
      userId: req.auth!.userId,
      role: req.auth!.role,
      courseId: input.courseId,
    });

    // 3. Authorized learner progress context (strictly caller's own records)
    const myEnrollments = await prisma.enrollment.findMany({
      where: { userId: req.auth!.userId, organizationId: req.auth!.organizationId },
      include: { course: { select: { title: true, category: true } } },
      take: 5,
    });

    // 4. Call Python FastAPI AI service or fallback cleanly to deterministic mock provider
    const aiResp = await callLearningAi<{
      answer: string;
      isMock: boolean;
      modelName: string;
      inputTokens: number;
      outputTokens: number;
    }>(
      '/internal/ai/assist',
      {
        message: input.message,
        mode: input.mode,
        promptVersion,
        systemPrompt: activePrompt?.systemPrompt ?? '',
        chunks: retrieved,
        learnerContext: {
          fullName: req.auth!.fullName,
          role: req.auth!.role,
          enrollments: myEnrollments.map((e) => ({
            courseTitle: e.course.title,
            progressPercent: e.progressPercent,
            status: e.status,
          })),
        },
      },
      req.requestId
    );

    const latencyMs = Date.now() - startedAt;
    const citations = retrieved.map((c) => ({
      documentId: c.documentId,
      title: c.documentTitle,
      courseTitle: c.courseTitle,
      score: c.score,
      snippet: c.text.slice(0, 180),
    }));

    let answerText: string;
    let isMock = true;
    let modelName = 'edusphere-deterministic-mock-v1';
    let inputTokens = Math.ceil(input.message.length / 4) + 120;
    let outputTokens = 140;

    if (aiResp.ok) {
      answerText = aiResp.data.answer;
      isMock = aiResp.data.isMock;
      modelName = aiResp.data.modelName;
      inputTokens = aiResp.data.inputTokens;
      outputTokens = aiResp.data.outputTokens;
    } else {
      const topCite = citations[0];
      answerText = topCite
        ? `[Deterministic Mock AI Fallback — FastAPI offline] Based on **${topCite.courseTitle}** (${topCite.title}):\n\n${topCite.snippet}\n\nNext step: Review this module and test your understanding in the lesson quiz.`
        : `[Deterministic Mock AI Fallback] I am operating in offline deterministic mode. Your current enrollments: ${
            myEnrollments.map((e) => `${e.course.title} (${e.progressPercent}%)`).join(', ') || 'No active enrollments yet'
          }.`;
    }

    // 5. Persist conversation, messages & usage telemetry
    const convo = input.conversationId
      ? await prisma.aiConversation.findFirst({
          where: { id: input.conversationId, userId: req.auth!.userId },
        })
      : null;

    const activeConvo =
      convo ??
      (await prisma.aiConversation.create({
        data: {
          userId: req.auth!.userId,
          organizationId: req.auth!.organizationId,
          courseId: input.courseId ?? null,
          title: input.message.slice(0, 80),
        },
      }));

    await prisma.aiMessage.create({
      data: {
        conversationId: activeConvo.id,
        role: 'user',
        content: input.message,
        correlationId: req.requestId,
      },
    });

    const assistantMsg = await prisma.aiMessage.create({
      data: {
        conversationId: activeConvo.id,
        role: 'assistant',
        content: answerText,
        citationsJson: citations as any,
        isMock,
        modelName,
        promptVersion,
        tokenUsage: inputTokens + outputTokens,
        latencyMs,
        correlationId: req.requestId,
      },
    });

    await prisma.aiUsageRecord.create({
      data: {
        organizationId: req.auth!.organizationId,
        userId: req.auth!.userId,
        provider: isMock ? 'deterministic-mock' : 'openai-compatible',
        model: modelName,
        promptVersion,
        inputTokens,
        outputTokens,
        estimatedCostUsd: isMock ? 0 : Number(((inputTokens * 0.15 + outputTokens * 0.6) / 1_000_000).toFixed(6)),
        latencyMs,
        fallbackUsed: !aiResp.ok,
        errorCode: aiResp.ok ? null : 'FASTAPI_FALLBACK',
        correlationId: req.requestId,
      },
    });

    if (input.stream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');

      const words = answerText.split(' ');
      for (let i = 0; i < words.length; i += 4) {
        const chunk = words.slice(i, i + 4).join(' ') + (i + 4 < words.length ? ' ' : '');
        res.write(`data: ${JSON.stringify({ type: 'delta', text: chunk })}\n\n`);
      }
      res.write(
        `data: ${JSON.stringify({
          type: 'done',
          conversationId: activeConvo.id,
          messageId: assistantMsg.id,
          citations,
          isMock,
          modelName,
          promptVersion,
          latencyMs,
        })}\n\n`
      );
      res.end();
      return;
    }

    res.json({
      success: true,
      data: {
        conversationId: activeConvo.id,
        messageId: assistantMsg.id,
        answer: answerText,
        citations,
        refused: false,
        isMock,
        modelName,
        promptVersion,
        latencyMs,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// Feedback on AI response
aiRouter.post('/messages/:messageId/feedback', async (req: Request, res: Response, next) => {
  try {
    const messageId = assertUuid(String(req.params.messageId), 'messageId');
    const rating = Number(req.body?.rating) >= 1 ? 1 : -1;
    const comment = req.body?.comment ? String(req.body.comment).slice(0, 400) : null;

    const fb = await prisma.aiFeedback.upsert({
      where: { messageId_userId: { messageId, userId: req.auth!.userId } },
      update: { rating, comment },
      create: { messageId, userId: req.auth!.userId, rating, comment },
    });
    res.json({ success: true, data: fb, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Stateful Agentic Workflow: Study Plan & Learning Reminder Proposal (Requires Human Approval!)
aiRouter.post('/agent/study-plan', async (req: Request, res: Response, next) => {
  try {
    const enabled = await isFlagEnabled('ai_agent_workflows_enabled', true);
    const killSwitch = !(await isFlagEnabled('ai_assistant_enabled', true));
    if (!enabled || killSwitch) {
      throw Errors.serviceUnavailable('Agent workflows are currently disabled', 'AGENT_DISABLED');
    }

    const input = parseBody(AgentPlanRequestSchema, req.body);
    const userId = req.auth!.userId;
    const orgId = req.auth!.organizationId;

    // Step 1: Retrieve authorized learner progress
    const enrollments = await prisma.enrollment.findMany({
      where: {
        userId,
        organizationId: orgId,
        ...(input.courseId ? { courseId: input.courseId } : {}),
      },
      include: {
        course: {
          select: {
            id: true,
            title: true,
            topics: {
              orderBy: { sortOrder: 'asc' },
              include: { lessons: { orderBy: { sortOrder: 'asc' }, select: { id: true, title: true } } },
            },
          },
        },
        lessonProgress: true,
      },
    });

    const nextLessons = enrollments.flatMap((e) => {
      const done = new Set(e.lessonProgress.filter((p) => p.status === 'COMPLETED').map((p) => p.lessonId));
      const allLessons = e.course.topics.flatMap((t) => t.lessons);
      const next = allLessons.find((l) => !done.has(l.id));
      return next ? [{ courseId: e.course.id, courseTitle: e.course.title, nextLessonId: next.id, nextLessonTitle: next.title }] : [];
    });

    const target = nextLessons[0];
    const scheduledFor = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const proposedAction = {
      toolName: 'schedule_approved_reminder',
      userId,
      courseId: target?.courseId ?? null,
      title: target
        ? `Study Session: ${target.nextLessonTitle} (${target.courseTitle})`
        : `Study Plan Focus: ${input.goal.slice(0, 80)}`,
      scheduledFor: scheduledFor.toISOString(),
      channel: 'IN_APP',
    };

    const actionHash = crypto
      .createHash('sha256')
      .update(canonicalJson(proposedAction))
      .digest('hex');

    const threadId = `agent-${crypto.randomUUID()}`;
    const checkpoint = await prisma.agentCheckpoint.create({
      data: {
        threadId,
        userId,
        organizationId: orgId,
        currentStep: 'AWAITING_HUMAN_APPROVAL',
        status: AgentStatus.AWAITING_APPROVAL,
        iterationCount: 3,
        correlationId: req.requestId,
        stateJson: {
          goal: input.goal,
          stepsExecuted: ['AUTHORIZE', 'RETRIEVE_PROGRESS', 'PLAN_STUDY_SCHEDULE', 'VALIDATE_TOOL_SCHEMA'],
          nextLessons,
          proposedAction,
        },
      },
    });

    const approval = await prisma.humanApproval.create({
      data: {
        checkpointId: checkpoint.id,
        userId,
        organizationId: orgId,
        toolName: 'schedule_approved_reminder',
        proposedActionJson: proposedAction,
        actionHash,
        idempotencyKey: `apr-${checkpoint.id}`,
        status: ApprovalStatus.PENDING,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });

    res.status(201).json({
      success: true,
      data: {
        checkpoint,
        approval,
        planSummary: target
          ? `Recommended next lesson: "${target.nextLessonTitle}" in "${target.courseTitle}". Approve to schedule a study reminder.`
          : `Prepared study reminder for goal "${input.goal}". Approve to schedule it.`,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// List pending/past human approvals for current user
aiRouter.get('/agent/approvals', async (req: Request, res: Response, next) => {
  try {
    const approvals = await prisma.humanApproval.findMany({
      where: { userId: req.auth!.userId, organizationId: req.auth!.organizationId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { checkpoint: { select: { threadId: true, currentStep: true, status: true } } },
    });
    res.json({ success: true, data: approvals, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Approve or Reject Agent Tool Proposal (Strict user binding, expiry check, hash check, idempotent execution!)
aiRouter.post('/agent/approvals/:approvalId/decide', async (req: Request, res: Response, next) => {
  try {
    const approvalId = assertUuid(String(req.params.approvalId), 'approvalId');
    const input = parseBody(ApprovalDecisionSchema, req.body);

    const outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "HumanApproval" WHERE id = ${approvalId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) throw Errors.notFound('Approval request not found');

      const approval = await tx.humanApproval.findUnique({ where: { id: approvalId } });
      if (!approval) throw Errors.notFound('Approval request not found');

      if (approval.userId !== req.auth!.userId || approval.organizationId !== req.auth!.organizationId) {
        throw Errors.forbidden('Cannot decide another user’s approval request', 'APPROVAL_OWNER_MISMATCH');
      }

      if (approval.status === ApprovalStatus.EXECUTED) {
        return { approval, reminder: null, idempotentReplay: true };
      }
      if (approval.status !== ApprovalStatus.PENDING) {
        throw Errors.conflict(`Approval is already ${approval.status}`, 'APPROVAL_ALREADY_DECIDED');
      }
      if (new Date() > approval.expiresAt) {
        await tx.humanApproval.update({
          where: { id: approvalId },
          data: { status: ApprovalStatus.EXPIRED, decidedAt: new Date() },
        });
        await tx.agentCheckpoint.update({
          where: { id: approval.checkpointId },
          data: { status: AgentStatus.CANCELLED, currentStep: 'APPROVAL_EXPIRED' },
        });
        throw Errors.conflict('Approval request expired', 'APPROVAL_EXPIRED');
      }

      if (input.decision === 'REJECTED') {
        const rejected = await tx.humanApproval.update({
          where: { id: approvalId },
          data: { status: ApprovalStatus.REJECTED, decidedAt: new Date(), comment: input.comment ?? null },
        });
        await tx.agentCheckpoint.update({
          where: { id: approval.checkpointId },
          data: { status: AgentStatus.CANCELLED, currentStep: 'REJECTED_BY_USER' },
        });
        return { approval: rejected, reminder: null, idempotentReplay: false };
      }

      // Verify exact action hash before execution
      const expectedHash = crypto
        .createHash('sha256')
        .update(canonicalJson(approval.proposedActionJson))
        .digest('hex');

      if (expectedHash !== approval.actionHash) {
        throw Errors.forbidden('Proposed action payload integrity mismatch', 'ACTION_HASH_MISMATCH');
      }

      const action = approval.proposedActionJson as {
        toolName: string;
        courseId?: string | null;
        title: string;
        scheduledFor: string;
        channel?: string;
      };

      // Only allow bounded safe write tool (`schedule_approved_reminder`)
      if (action.toolName !== 'schedule_approved_reminder') {
        throw Errors.forbidden('Tool not permitted for autonomous execution', 'UNSAFE_TOOL_BLOCKED');
      }

      const reminder = await tx.learningReminder.create({
        data: {
          userId: req.auth!.userId,
          courseId: action.courseId ?? null,
          title: action.title,
          scheduledFor: new Date(action.scheduledFor),
          channel: action.channel ?? 'IN_APP',
          approvalId: approval.id,
        },
      });

      const executed = await tx.humanApproval.update({
        where: { id: approvalId },
        data: {
          status: ApprovalStatus.EXECUTED,
          decidedAt: new Date(),
          executedAt: new Date(),
          comment: input.comment ?? null,
        },
      });

      await tx.agentCheckpoint.update({
        where: { id: approval.checkpointId },
        data: { status: AgentStatus.COMPLETED, currentStep: 'VERIFIED_AND_COMPLETED' },
      });

      return { approval: executed, reminder, idempotentReplay: false };
    });

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      actorUserId: req.auth!.userId,
      action: `AGENT_APPROVAL_${input.decision}`,
      entityType: 'HumanApproval',
      entityId: approvalId,
      requestId: req.requestId,
    });

    res.json({ success: true, data: outcome, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
