import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import {
  prisma,
  CourseStatus,
  EnrollmentStatus,
  LessonProgressStatus,
  AttemptStatus,
  GradeStatus,
  SubmissionStatus,
  PaymentStatus,
  Role,
} from '@edusphere/database';
import { CreateSubmissionSchema, SubmitAttemptAnswersSchema } from '@edusphere/shared';
import { Errors } from '../../lib/errors.js';
import { assertUuid, parseBody } from '../../lib/validate.js';
import { recordAuditLog } from '../../lib/audit.js';
import { enqueueOutboxEvent } from '../../lib/queues.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';

export const learningRouter = Router();

export function computeLetterGrade(pct: number): string {
  if (pct >= 90) return 'A';
  if (pct >= 80) return 'B';
  if (pct >= 70) return 'C';
  if (pct >= 60) return 'D';
  return 'F';
}

// Learner Dashboard Summary
learningRouter.get('/dashboard', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const userId = req.auth!.userId;
    const orgId = req.auth!.organizationId;

    const [enrollments, grades, certificates, reminders, recommendations] = await Promise.all([
      prisma.enrollment.findMany({
        where: { userId, organizationId: orgId },
        orderBy: { updatedAt: 'desc' },
        include: {
          course: {
            select: {
              id: true,
              slug: true,
              title: true,
              subtitle: true,
              category: true,
              difficulty: true,
              estimatedMinutes: true,
              thumbnailUrl: true,
              topics: {
                orderBy: { sortOrder: 'asc' },
                include: { lessons: { orderBy: { sortOrder: 'asc' }, select: { id: true, title: true } } },
              },
            },
          },
          lessonProgress: true,
        },
      }),
      prisma.grade.findMany({
        where: { userId, status: { in: [GradeStatus.PUBLISHED, GradeStatus.REVISED] } },
        orderBy: { updatedAt: 'desc' },
        include: {
          attempt: { select: { assessmentVersion: { select: { assessment: { select: { title: true, courseId: true } } } } } },
          submission: { select: { assignment: { select: { title: true, courseId: true } } } },
        },
      }),
      prisma.certificate.findMany({
        where: { userId, revokedAt: null },
        orderBy: { issuedAt: 'desc' },
      }),
      prisma.learningReminder.findMany({
        where: { userId },
        orderBy: { scheduledFor: 'asc' },
        take: 5,
      }),
      prisma.course.findMany({
        where: {
          organizationId: orgId,
          status: CourseStatus.PUBLISHED,
          enrollments: { none: { userId } },
        },
        take: 4,
        orderBy: { publishedAt: 'desc' },
        select: {
          id: true,
          slug: true,
          title: true,
          category: true,
          difficulty: true,
          estimatedMinutes: true,
          priceCents: true,
          thumbnailUrl: true,
        },
      }),
    ]);

    res.json({
      success: true,
      data: { enrollments, grades, certificates, reminders, recommendations },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// Enroll in a course (Free immediate; Paid requires SUCCEEDED PaymentTransaction)
learningRouter.post('/courses/:courseId/enroll', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const courseId = assertUuid(String(req.params.courseId), 'courseId');
    const userId = req.auth!.userId;
    const orgId = req.auth!.organizationId;

    const course = await prisma.course.findUnique({ where: { id: courseId } });
    if (!course || course.organizationId !== orgId || course.status !== CourseStatus.PUBLISHED) {
      throw Errors.notFound('Published course not found in your organization');
    }

    const existing = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
    if (existing) {
      throw Errors.conflict('You are already enrolled in this course', 'ALREADY_ENROLLED');
    }

    let paymentTransactionId: string | null = null;
    if (course.priceCents > 0) {
      const paidTx = await prisma.paymentTransaction.findFirst({
        where: {
          userId,
          courseId,
          status: PaymentStatus.SUCCEEDED,
          enrollment: null,
        },
        orderBy: { confirmedAt: 'desc' },
      });
      if (!paidTx) {
        throw Errors.forbidden(
          'Paid course enrollment requires confirmed sandbox payment',
          'PAYMENT_REQUIRED'
        );
      }
      paymentTransactionId = paidTx.id;
    }

    const enrollment = await prisma.enrollment.create({
      data: {
        userId,
        courseId,
        organizationId: orgId,
        status: EnrollmentStatus.ACTIVE,
        progressPercent: 0,
        paymentTransactionId,
      },
    });

    await recordAuditLog({
      organizationId: orgId,
      actorUserId: userId,
      action: 'COURSE_ENROLLED',
      entityType: 'Enrollment',
      entityId: enrollment.id,
      requestId: req.requestId,
      metadata: { courseId, paid: course.priceCents > 0 },
    });

    await enqueueOutboxEvent('ENROLLMENT_CREATED', 'Enrollment', enrollment.id, {
      userId,
      courseId,
      courseTitle: course.title,
      organizationId: orgId,
    });

    res.status(201).json({ success: true, data: enrollment, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Get Lesson Detail (Enforces enrollment + server-side sequential prerequisites!)
learningRouter.get('/lessons/:lessonId', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const lessonId = assertUuid(String(req.params.lessonId), 'lessonId');
    const userId = req.auth!.userId;
    const orgId = req.auth!.organizationId;

    const lesson = await prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        topic: {
          include: {
            course: { select: { id: true, organizationId: true, title: true, slug: true, status: true } },
          },
        },
        prerequisites: {
          include: { prerequisiteLesson: { select: { id: true, title: true } } },
        },
        resources: true,
        assessments: {
          where: { isPublished: true },
          select: { id: true, title: true },
        },
        assignments: {
          select: { id: true, title: true },
        },
      },
    });

    if (!lesson || lesson.topic.course.organizationId !== orgId) {
      throw Errors.notFound('Lesson not found');
    }

    const isStaff = req.auth!.role === Role.ADMIN || req.auth!.role === Role.COURSE_AUTHOR || req.auth!.role === Role.INSTRUCTOR;
    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: lesson.topic.course.id } },
      include: { lessonProgress: true },
    });

    if (!isStaff && !lesson.isFreePreview && (!enrollment || enrollment.status === EnrollmentStatus.REVOKED)) {
      throw Errors.forbidden('Active course enrollment is required to access this lesson', 'ENROLLMENT_REQUIRED');
    }

    // Server-side prerequisite enforcement
    if (!isStaff && !lesson.isFreePreview && enrollment && lesson.prerequisites.length > 0) {
      const completedSet = new Set(
        enrollment.lessonProgress
          .filter((p) => p.status === LessonProgressStatus.COMPLETED)
          .map((p) => p.lessonId)
      );
      const missing = lesson.prerequisites.filter((pr) => !completedSet.has(pr.prerequisiteLessonId));
      if (missing.length > 0) {
        throw Errors.forbidden(
          `Complete prerequisite lesson first: ${missing[0].prerequisiteLesson.title}`,
          'PREREQUISITE_NOT_MET'
        );
      }
    }

    res.json({
      success: true,
      data: {
        ...lesson,
        progress: enrollment?.lessonProgress.find((p) => p.lessonId === lessonId) ?? null,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// Mark Lesson Completed (Server-enforced prerequisite + recalculates Enrollment.progressPercent in TX)
learningRouter.post('/lessons/:lessonId/complete', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const lessonId = assertUuid(String(req.params.lessonId), 'lessonId');
    const userId = req.auth!.userId;
    const orgId = req.auth!.organizationId;
    const watchedSeconds = Math.max(0, Number(req.body?.watchedSeconds ?? 0) || 0);

    const result = await prisma.$transaction(async (tx) => {
      const lesson = await tx.lesson.findUnique({
        where: { id: lessonId },
        include: {
          topic: { include: { course: true } },
          prerequisites: { include: { prerequisiteLesson: { select: { id: true, title: true } } } },
        },
      });
      if (!lesson || lesson.topic.course.organizationId !== orgId) {
        throw Errors.notFound('Lesson not found');
      }

      const courseId = lesson.topic.course.id;
      const enrollment = await tx.enrollment.findUnique({
        where: { userId_courseId: { userId, courseId } },
      });
      if (!enrollment || enrollment.status === EnrollmentStatus.REVOKED) {
        throw Errors.forbidden('Active enrollment required', 'ENROLLMENT_REQUIRED');
      }

      if (lesson.prerequisites.length > 0) {
        const completedPrereqs = await tx.lessonProgress.findMany({
          where: {
            enrollmentId: enrollment.id,
            lessonId: { in: lesson.prerequisites.map((p) => p.prerequisiteLessonId) },
            status: LessonProgressStatus.COMPLETED,
          },
        });
        if (completedPrereqs.length < lesson.prerequisites.length) {
          throw Errors.forbidden(
            'Cannot complete lesson before completing its prerequisites',
            'PREREQUISITE_NOT_MET'
          );
        }
      }

      const lp = await tx.lessonProgress.upsert({
        where: { enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId } },
        update: {
          status: LessonProgressStatus.COMPLETED,
          watchedSeconds: Math.max(watchedSeconds, lesson.durationMinutes * 60),
          completedAt: new Date(),
        },
        create: {
          enrollmentId: enrollment.id,
          lessonId,
          status: LessonProgressStatus.COMPLETED,
          watchedSeconds: Math.max(watchedSeconds, lesson.durationMinutes * 60),
          completedAt: new Date(),
        },
      });

      const totalLessons = await tx.lesson.count({ where: { topic: { courseId } } });
      const completedLessons = await tx.lessonProgress.count({
        where: { enrollmentId: enrollment.id, status: LessonProgressStatus.COMPLETED },
      });
      const progressPercent = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

      const updatedEnrollment = await tx.enrollment.update({
        where: { id: enrollment.id },
        data: { progressPercent },
      });

      return { lessonProgress: lp, progressPercent: updatedEnrollment.progressPercent };
    });

    res.json({ success: true, data: result, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Get Assessment Definition (Never exposes isCorrect or explanation before release!)
learningRouter.get('/assessments/:assessmentId', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const assessmentId = assertUuid(String(req.params.assessmentId), 'assessmentId');
    const orgId = req.auth!.organizationId;
    const userId = req.auth!.userId;

    const assessment = await prisma.assessment.findUnique({
      where: { id: assessmentId },
      include: {
        course: { select: { id: true, organizationId: true, title: true } },
        versions: {
          orderBy: { versionNumber: 'desc' },
          take: 1,
          include: {
            questions: {
              orderBy: { sortOrder: 'asc' },
              include: {
                options: {
                  orderBy: { sortOrder: 'asc' },
                  select: { id: true, label: true, sortOrder: true },
                },
              },
            },
          },
        },
      },
    });

    if (!assessment || assessment.course.organizationId !== orgId) {
      throw Errors.notFound('Assessment not found');
    }

    const latestVersion = assessment.versions[0];
    if (!latestVersion) {
      throw Errors.notFound('No published assessment version');
    }

    const attempts = await prisma.assessmentAttempt.findMany({
      where: { userId, assessmentVersionId: latestVersion.id },
      orderBy: { attemptNumber: 'desc' },
    });

    res.json({
      success: true,
      data: {
        id: assessment.id,
        title: assessment.title,
        description: assessment.description,
        courseId: assessment.courseId,
        version: latestVersion,
        attempts,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// Start Assessment Attempt (Transactional + PostgreSQL Row Lock to enforce maxAttempts under concurrency!)
learningRouter.post('/assessments/:assessmentId/attempts', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const assessmentId = assertUuid(String(req.params.assessmentId), 'assessmentId');
    const userId = req.auth!.userId;
    const orgId = req.auth!.organizationId;

    const attempt = await prisma.$transaction(async (tx) => {
      const assessment = await tx.assessment.findUnique({
        where: { id: assessmentId },
        include: {
          course: { select: { id: true, organizationId: true } },
          versions: { orderBy: { versionNumber: 'desc' }, take: 1 },
        },
      });
      if (!assessment || assessment.course.organizationId !== orgId) {
        throw Errors.notFound('Assessment not found');
      }
      const version = assessment.versions[0];
      if (!version) throw Errors.notFound('Assessment version not found');

      // Row-level lock on user's enrollment prevents concurrent attempt creation race!
      const lockedEnrollments = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT id, status FROM "Enrollment"
        WHERE "userId" = ${userId}::uuid AND "courseId" = ${assessment.courseId}::uuid
        FOR UPDATE
      `;
      if (lockedEnrollments.length === 0 || lockedEnrollments[0].status === 'REVOKED') {
        throw Errors.forbidden('Active enrollment required to attempt assessment', 'ENROLLMENT_REQUIRED');
      }

      if (version.dueAt && new Date() > version.dueAt) {
        throw Errors.conflict('Assessment deadline has passed', 'ASSESSMENT_DEADLINE_PASSED');
      }

      const existingCount = await tx.assessmentAttempt.count({
        where: { userId, assessmentVersionId: version.id },
      });

      if (existingCount >= version.maxAttempts) {
        throw Errors.conflict(
          `Maximum attempt limit (${version.maxAttempts}) reached`,
          'ATTEMPT_LIMIT_EXCEEDED'
        );
      }

      const startedAt = new Date();
      const expiresAt = new Date(startedAt.getTime() + version.timeLimitMinutes * 60 * 1000);

      return tx.assessmentAttempt.create({
        data: {
          userId,
          assessmentVersionId: version.id,
          attemptNumber: existingCount + 1,
          status: AttemptStatus.IN_PROGRESS,
          startedAt,
          expiresAt,
        },
      });
    });

    res.status(201).json({ success: true, data: attempt, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Submit Assessment Attempt (Server-time deadline check, idempotency, deterministic MCQ grading)
learningRouter.post('/attempts/:attemptId/submit', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const attemptId = assertUuid(String(req.params.attemptId), 'attemptId');
    const userId = req.auth!.userId;
    const input = parseBody(SubmitAttemptAnswersSchema, req.body);

    const graded = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "AssessmentAttempt" WHERE id = ${attemptId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) throw Errors.notFound('Attempt not found');

      const attempt = await tx.assessmentAttempt.findUnique({
        where: { id: attemptId },
        include: {
          assessmentVersion: {
            include: {
              assessment: { select: { id: true, courseId: true, title: true } },
              questions: { include: { options: true } },
            },
          },
          grade: true,
        },
      });

      if (!attempt || attempt.userId !== userId) {
        throw Errors.forbidden('You do not own this assessment attempt');
      }

      // Idempotent return if already graded
      if (attempt.status === AttemptStatus.GRADED || attempt.status === AttemptStatus.SUBMITTED) {
        return attempt;
      }

      const now = new Date();
      if (now > attempt.expiresAt || (attempt.assessmentVersion.dueAt && now > attempt.assessmentVersion.dueAt)) {
        await tx.assessmentAttempt.update({
          where: { id: attemptId },
          data: { status: AttemptStatus.EXPIRED },
        });
        throw Errors.conflict('Assessment time limit expired on server clock', 'ATTEMPT_EXPIRED');
      }

      const answersByQuestion = new Map(input.answers.map((a) => [a.questionId, a]));
      let totalScore = 0;
      let maxScore = 0;

      for (const q of attempt.assessmentVersion.questions) {
        maxScore += q.points;
        const submitted = answersByQuestion.get(q.id);
        const selectedIds = submitted?.selectedOptionIds ?? [];
        const correctOptionIds = q.options.filter((o) => o.isCorrect).map((o) => o.id).sort();
        const normalizedSelected = [...new Set(selectedIds)].sort();

        const isCorrect =
          q.questionType !== 'SHORT_TEXT' &&
          correctOptionIds.length > 0 &&
          correctOptionIds.length === normalizedSelected.length &&
          correctOptionIds.every((id, idx) => id === normalizedSelected[idx]);

        const pointsAwarded = isCorrect ? q.points : 0;
        totalScore += pointsAwarded;

        await tx.submittedAnswer.upsert({
          where: { attemptId_questionId: { attemptId, questionId: q.id } },
          update: {
            selectedOptionIds: normalizedSelected,
            textAnswer: submitted?.textAnswer ?? null,
            pointsAwarded,
            isCorrect,
          },
          create: {
            attemptId,
            questionId: q.id,
            selectedOptionIds: normalizedSelected,
            textAnswer: submitted?.textAnswer ?? null,
            pointsAwarded,
            isCorrect,
          },
        });
      }

      const percentage = maxScore > 0 ? Math.round((totalScore / maxScore) * 10000) / 100 : 0;
      const passed = percentage >= attempt.assessmentVersion.passingScorePct;

      const updatedAttempt = await tx.assessmentAttempt.update({
        where: { id: attemptId },
        data: {
          status: AttemptStatus.GRADED,
          submittedAt: now,
          score: totalScore,
          maxScore,
          percentage,
          passed,
          idempotencyKey: input.idempotencyKey ?? null,
        },
      });

      await tx.grade.create({
        data: {
          userId,
          courseId: attempt.assessmentVersion.assessment.courseId,
          attemptId: attempt.id,
          numericScore: totalScore,
          maxScore,
          percentage,
          letterGrade: computeLetterGrade(percentage),
          status: GradeStatus.PUBLISHED,
          overallFeedback: passed
            ? 'Deterministic MCQ evaluation passed threshold.'
            : 'Score below passing threshold; review module readings and retry if attempts remain.',
          publishedAt: now,
        },
      });

      return updatedAttempt;
    });

    res.json({ success: true, data: graded, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Submit Assignment (Idempotent via unique (assignmentId, userId, idempotencyKey))
learningRouter.post('/assignments/:assignmentId/submit', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const assignmentId = assertUuid(String(req.params.assignmentId), 'assignmentId');
    const userId = req.auth!.userId;
    const orgId = req.auth!.organizationId;
    const input = parseBody(CreateSubmissionSchema, req.body);

    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      include: { course: { select: { id: true, organizationId: true } } },
    });
    if (!assignment || assignment.course.organizationId !== orgId) {
      throw Errors.notFound('Assignment not found');
    }

    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId: assignment.courseId } },
    });
    if (!enrollment || enrollment.status === EnrollmentStatus.REVOKED) {
      throw Errors.forbidden('Active enrollment required to submit assignments', 'ENROLLMENT_REQUIRED');
    }

    const existing = await prisma.assignmentSubmission.findUnique({
      where: {
        assignmentId_userId_idempotencyKey: {
          assignmentId,
          userId,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    if (existing) {
      res.json({ success: true, data: existing, meta: { requestId: req.requestId } });
      return;
    }

    const submission = await prisma.assignmentSubmission.create({
      data: {
        assignmentId,
        userId,
        idempotencyKey: input.idempotencyKey,
        textContent: input.textContent,
        attachmentKey: input.attachmentKey ?? null,
        status: SubmissionStatus.SUBMITTED,
      },
    });

    await enqueueOutboxEvent('SUBMISSION_CREATED', 'AssignmentSubmission', submission.id, {
      assignmentId,
      courseId: assignment.courseId,
      userId,
      organizationId: orgId,
    });

    res.status(201).json({ success: true, data: submission, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Explicitly block learners from modifying grades!
learningRouter.patch('/grades/:gradeId', requireAuth, requireRole(Role.ASSESSOR, Role.ADMIN), async (_req, _res, next) => {
  next(Errors.forbidden('Use authorized assessor revision endpoint /assessor/grades/:gradeId/revise'));
});

// Server-Authoritative Transactional & Idempotent Certificate Issuance
learningRouter.post('/courses/:courseId/certificate', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const courseId = assertUuid(String(req.params.courseId), 'courseId');
    const userId = req.auth!.userId;
    const orgId = req.auth!.organizationId;

    const cert = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT id, status FROM "Enrollment"
        WHERE "userId" = ${userId}::uuid AND "courseId" = ${courseId}::uuid AND "organizationId" = ${orgId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0 || locked[0].status === 'REVOKED') {
        throw Errors.forbidden('Active course enrollment required', 'ENROLLMENT_REQUIRED');
      }
      const enrollmentId = locked[0].id;

      // Return idempotently if already issued
      const existingCert = await tx.certificate.findUnique({
        where: { userId_courseId: { userId, courseId } },
      });
      if (existingCert) return existingCert;

      // Recalculate 100% lesson completion from authoritative tables
      const allLessons = await tx.lesson.findMany({
        where: { topic: { courseId } },
        select: { id: true, title: true },
      });
      const completed = await tx.lessonProgress.findMany({
        where: { enrollmentId, status: LessonProgressStatus.COMPLETED },
        select: { lessonId: true },
      });
      const completedSet = new Set(completed.map((c) => c.lessonId));
      const missingLessons = allLessons.filter((l) => !completedSet.has(l.id));
      if (missingLessons.length > 0) {
        throw Errors.forbidden(
          `Complete all ${missingLessons.length} remaining lessons before claiming a certificate`,
          'CERTIFICATE_INELIGIBLE'
        );
      }

      // Verify passing grade on published course assessments
      const assessments = await tx.assessment.findMany({
        where: { courseId, isPublished: true },
        include: { versions: { orderBy: { versionNumber: 'desc' }, take: 1 } },
      });

      const scores: number[] = [];
      for (const a of assessments) {
        const latestVer = a.versions[0];
        if (!latestVer) continue;
        const passedAttempt = await tx.assessmentAttempt.findFirst({
          where: { userId, assessmentVersionId: latestVer.id, passed: true },
          orderBy: { percentage: 'desc' },
        });
        if (!passedAttempt) {
          throw Errors.forbidden(
            `Pass assessment "${a.title}" before claiming a certificate`,
            'CERTIFICATE_INELIGIBLE'
          );
        }
        scores.push(Number(passedAttempt.percentage ?? 70));
      }

      const course = await tx.course.findUnique({ where: { id: courseId } });
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!course || !user) throw Errors.notFound('Course or user not found');

      const finalScorePercent =
        scores.length > 0
          ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100
          : 100;

      const certificateCode = `EDU-${req.auth!.organizationSlug.slice(0, 4).toUpperCase()}-2026-${crypto
        .randomBytes(3)
        .toString('hex')
        .toUpperCase()}`;
      const verificationHash = crypto
        .createHash('sha256')
        .update(`${userId}:${courseId}:${certificateCode}`)
        .digest('hex');

      const createdCert = await tx.certificate.create({
        data: {
          userId,
          courseId,
          certificateCode,
          verificationHash,
          learnerNameSnapshot: user.fullName,
          courseTitleSnapshot: course.title,
          finalScorePercent,
        },
      });

      await tx.enrollment.update({
        where: { id: enrollmentId },
        data: {
          status: EnrollmentStatus.COMPLETED,
          progressPercent: 100,
          completedAt: new Date(),
        },
      });

      return createdCert;
    });

    await recordAuditLog({
      organizationId: orgId,
      actorUserId: userId,
      action: 'CERTIFICATE_ISSUED',
      entityType: 'Certificate',
      entityId: cert.id,
      requestId: req.requestId,
      metadata: { certificateCode: cert.certificateCode, courseId },
    });

    await enqueueOutboxEvent('CERTIFICATE_ISSUED', 'Certificate', cert.id, {
      userId,
      courseId,
      certificateCode: cert.certificateCode,
      organizationId: orgId,
    });

    res.status(201).json({ success: true, data: cert, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Public Certificate Verification
learningRouter.get('/certificates/verify/:code', async (req: Request, res: Response, next) => {
  try {
    const code = String(req.params.code).trim();
    const cert = await prisma.certificate.findUnique({
      where: { certificateCode: code },
      include: { course: { select: { slug: true, category: true, difficulty: true } } },
    });
    if (!cert) {
      throw Errors.notFound('Certificate code not found', 'CERTIFICATE_NOT_FOUND');
    }

    res.json({
      success: true,
      data: {
        valid: cert.revokedAt === null,
        revoked: cert.revokedAt !== null,
        revocationReason: cert.revocationReason,
        certificateCode: cert.certificateCode,
        verificationHash: cert.verificationHash,
        learnerName: cert.learnerNameSnapshot,
        courseTitle: cert.courseTitleSnapshot,
        finalScorePercent: cert.finalScorePercent,
        issuedAt: cert.issuedAt,
        course: cert.course,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});
