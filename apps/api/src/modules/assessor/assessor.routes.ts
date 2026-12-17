import { Router, type Request, type Response } from 'express';
import { prisma, GradeStatus, Role, SubmissionStatus } from '@edusphere/database';
import { GradeRubricSchema, ReviseGradeSchema } from '@edusphere/shared';
import { Errors } from '../../lib/errors.js';
import { assertUuid, parseBody } from '../../lib/validate.js';
import { recordAuditLog } from '../../lib/audit.js';
import { enqueueOutboxEvent } from '../../lib/queues.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { computeLetterGrade } from '../learning/learning.routes.js';

export const assessorRouter = Router();

assessorRouter.use(requireAuth, requireRole(Role.ASSESSOR, Role.ADMIN));

// Evaluation queue for assessor's organization
assessorRouter.get('/queue', async (req: Request, res: Response, next) => {
  try {
    const orgId = req.auth!.organizationId;
    const statusFilter = (req.query.status as SubmissionStatus | undefined) ?? undefined;

    const submissions = await prisma.assignmentSubmission.findMany({
      where: {
        assignment: { course: { organizationId: orgId } },
        ...(statusFilter ? { status: statusFilter } : {}),
      },
      orderBy: { submittedAt: 'desc' },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        assignment: {
          include: {
            course: { select: { id: true, title: true, slug: true } },
            rubric: { include: { criteria: { orderBy: { sortOrder: 'asc' } } } },
          },
        },
        rubricScores: true,
        grade: { include: { revisions: { orderBy: { createdAt: 'desc' } } } },
      },
    });

    res.json({ success: true, data: submissions, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Submission detail
assessorRouter.get('/submissions/:submissionId', async (req: Request, res: Response, next) => {
  try {
    const submissionId = assertUuid(String(req.params.submissionId), 'submissionId');
    const submission = await prisma.assignmentSubmission.findUnique({
      where: { id: submissionId },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
        assignment: {
          include: {
            course: { select: { id: true, title: true, organizationId: true } },
            rubric: { include: { criteria: { orderBy: { sortOrder: 'asc' } } } },
          },
        },
        rubricScores: true,
        grade: {
          include: {
            revisions: {
              orderBy: { createdAt: 'desc' },
              include: { revisedBy: { select: { fullName: true, email: true } } },
            },
          },
        },
      },
    });

    if (!submission || submission.assignment.course.organizationId !== req.auth!.organizationId) {
      throw Errors.notFound('Submission not found');
    }

    res.json({ success: true, data: submission, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Rubric-based grading & authorized publication
assessorRouter.post('/submissions/:submissionId/grade', async (req: Request, res: Response, next) => {
  try {
    const submissionId = assertUuid(String(req.params.submissionId), 'submissionId');
    const input = parseBody(GradeRubricSchema, req.body);

    const result = await prisma.$transaction(async (tx) => {
      const submission = await tx.assignmentSubmission.findUnique({
        where: { id: submissionId },
        include: {
          assignment: {
            include: {
              course: { select: { id: true, organizationId: true, title: true } },
              rubric: { include: { criteria: true } },
            },
          },
          grade: true,
        },
      });

      if (!submission || submission.assignment.course.organizationId !== req.auth!.organizationId) {
        throw Errors.notFound('Submission not found');
      }

      const criteria = submission.assignment.rubric?.criteria ?? [];
      const criteriaMap = new Map(criteria.map((c) => [c.id, c]));

      let numericScore = 0;
      let maxScore = 0;

      for (const c of criteria) {
        maxScore += c.maxPoints;
      }

      for (const item of input.criteriaScores) {
        const criterion = criteriaMap.get(item.criterionId);
        if (!criterion) {
          throw Errors.badRequest(`Criterion ${item.criterionId} does not belong to assignment rubric`);
        }
        if (item.pointsAwarded < 0 || item.pointsAwarded > criterion.maxPoints) {
          throw Errors.badRequest(
            `Points (${item.pointsAwarded}) for "${criterion.title}" must be between 0 and ${criterion.maxPoints}`
          );
        }
        numericScore += item.pointsAwarded;

        await tx.rubricScore.upsert({
          where: { submissionId_criterionId: { submissionId, criterionId: criterion.id } },
          update: { pointsAwarded: item.pointsAwarded, comment: item.comment ?? null },
          create: {
            submissionId,
            criterionId: criterion.id,
            pointsAwarded: item.pointsAwarded,
            comment: item.comment ?? null,
          },
        });
      }

      if (maxScore === 0) maxScore = submission.assignment.maxPoints;
      const percentage = Math.round((numericScore / maxScore) * 10000) / 100;
      const letterGrade = computeLetterGrade(percentage);
      const status = input.publishImmediately ? GradeStatus.PUBLISHED : GradeStatus.DRAFT;

      const grade = submission.grade
        ? await tx.grade.update({
            where: { id: submission.grade.id },
            data: {
              numericScore,
              maxScore,
              percentage,
              letterGrade,
              status,
              overallFeedback: input.overallFeedback,
              publishedById: input.publishImmediately ? req.auth!.userId : null,
              publishedAt: input.publishImmediately ? new Date() : null,
            },
          })
        : await tx.grade.create({
            data: {
              userId: submission.userId,
              courseId: submission.assignment.course.id,
              submissionId,
              numericScore,
              maxScore,
              percentage,
              letterGrade,
              status,
              overallFeedback: input.overallFeedback,
              publishedById: input.publishImmediately ? req.auth!.userId : null,
              publishedAt: input.publishImmediately ? new Date() : null,
            },
          });

      await tx.assignmentSubmission.update({
        where: { id: submissionId },
        data: { status: SubmissionStatus.GRADED },
      });

      await tx.feedback.create({
        data: {
          authorId: req.auth!.userId,
          targetUserId: submission.userId,
          courseId: submission.assignment.course.id,
          submissionId,
          category: 'SUBMISSION',
          message: input.overallFeedback,
        },
      });

      return { grade, submission };
    });

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      actorUserId: req.auth!.userId,
      action: 'ASSIGNMENT_GRADED',
      entityType: 'Grade',
      entityId: result.grade.id,
      requestId: req.requestId,
      metadata: {
        submissionId,
        numericScore: Number(result.grade.numericScore),
        percentage: Number(result.grade.percentage),
      },
    });

    await enqueueOutboxEvent('GRADE_PUBLISHED', 'Grade', result.grade.id, {
      userId: result.submission.userId,
      organizationId: req.auth!.organizationId,
      courseTitle: result.submission.assignment.course.title,
      percentage: Number(result.grade.percentage),
    });

    res.json({ success: true, data: result.grade, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Audited Grade Revision / Re-evaluation
assessorRouter.post('/grades/:gradeId/revise', async (req: Request, res: Response, next) => {
  try {
    const gradeId = assertUuid(String(req.params.gradeId), 'gradeId');
    const input = parseBody(ReviseGradeSchema, req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.grade.findUnique({
        where: { id: gradeId },
        include: {
          submission: { include: { assignment: { include: { course: true } } } },
          attempt: { include: { assessmentVersion: { include: { assessment: { include: { course: true } } } } } },
        },
      });
      if (!existing) throw Errors.notFound('Grade not found');

      const courseOrg =
        existing.submission?.assignment.course.organizationId ??
        existing.attempt?.assessmentVersion.assessment.course.organizationId;

      if (courseOrg !== req.auth!.organizationId) {
        throw Errors.notFound('Grade not found');
      }

      const maxScore = Number(existing.maxScore);
      if (input.newNumericScore < 0 || input.newNumericScore > maxScore) {
        throw Errors.badRequest(`New score must be between 0 and ${maxScore}`);
      }

      const newPercentage = maxScore > 0 ? Math.round((input.newNumericScore / maxScore) * 10000) / 100 : 0;

      await tx.gradeRevision.create({
        data: {
          gradeId,
          previousScore: existing.numericScore,
          newScore: input.newNumericScore,
          reason: input.reason,
          revisedById: req.auth!.userId,
        },
      });

      return tx.grade.update({
        where: { id: gradeId },
        data: {
          numericScore: input.newNumericScore,
          percentage: newPercentage,
          letterGrade: computeLetterGrade(newPercentage),
          status: GradeStatus.REVISED,
          overallFeedback: input.overallFeedback ?? existing.overallFeedback,
          publishedById: req.auth!.userId,
          publishedAt: new Date(),
        },
        include: { revisions: { orderBy: { createdAt: 'desc' } } },
      });
    });

    await recordAuditLog({
      organizationId: req.auth!.organizationId,
      actorUserId: req.auth!.userId,
      action: 'GRADE_REVISED',
      entityType: 'Grade',
      entityId: gradeId,
      requestId: req.requestId,
      metadata: { reason: input.reason, newScore: Number(updated.numericScore) },
    });

    res.json({ success: true, data: updated, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
