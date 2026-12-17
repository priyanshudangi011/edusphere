import { Router, type Request, type Response } from 'express';
import { prisma, Role } from '@edusphere/database';
import { Errors } from '../../lib/errors.js';
import { assertUuid } from '../../lib/validate.js';
import { callLearningAi } from '../../lib/learningAiClient.js';
import { enqueueOutboxEvent } from '../../lib/queues.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';

export const instructorRouter = Router();

instructorRouter.use(requireAuth, requireRole(Role.INSTRUCTOR, Role.COURSE_AUTHOR, Role.ADMIN));

// Assigned courses + cohort overview + transparent at-risk rules
instructorRouter.get('/overview', async (req: Request, res: Response, next) => {
  try {
    const orgId = req.auth!.organizationId;
    const isAdmin = req.auth!.role === Role.ADMIN;

    const courses = await prisma.course.findMany({
      where: {
        organizationId: orgId,
        ...(isAdmin
          ? {}
          : {
              OR: [
                { authorId: req.auth!.userId },
                { assignments: { some: { userId: req.auth!.userId } } },
              ],
            }),
      },
      include: {
        enrollments: {
          include: {
            user: { select: { id: true, fullName: true, email: true } },
            lessonProgress: true,
          },
        },
        announcements: { orderBy: { createdAt: 'desc' }, take: 5 },
        _count: { select: { certificates: true, topics: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const learnerIds = Array.from(
      new Set(courses.flatMap((c) => c.enrollments.map((e) => e.userId)))
    );

    const attempts = await prisma.assessmentAttempt.findMany({
      where: { userId: { in: learnerIds } },
      select: { userId: true, percentage: true, passed: true },
    });

    const cohortRows = courses.flatMap((c) =>
      c.enrollments.map((e) => {
        const daysSinceEnroll = Math.max(
          0,
          Math.floor((Date.now() - e.enrolledAt.getTime()) / (1000 * 60 * 60 * 24))
        );
        const userAttempts = attempts.filter((a) => a.userId === e.userId);
        const avgQuizScore =
          userAttempts.length > 0
            ? Math.round(
                userAttempts.reduce((acc, a) => acc + Number(a.percentage ?? 0), 0) /
                  userAttempts.length
              )
            : null;

        // Explainable rule-based at-risk indicator (never penalizes learners automatically)
        const reasons: string[] = [];
        if (daysSinceEnroll >= 7 && e.progressPercent < 25) {
          reasons.push(`Low pace: ${e.progressPercent}% progress after ${daysSinceEnroll} days`);
        }
        if (avgQuizScore !== null && avgQuizScore < 70) {
          reasons.push(`Quiz average ${avgQuizScore}% below 70% mastery threshold`);
        }
        const riskLevel = reasons.length >= 2 ? 'HIGH' : reasons.length === 1 ? 'MEDIUM' : 'ON_TRACK';

        return {
          enrollmentId: e.id,
          courseId: c.id,
          courseTitle: c.title,
          learnerId: e.user.id,
          learnerName: e.user.fullName,
          learnerEmail: e.user.email,
          progressPercent: e.progressPercent,
          status: e.status,
          daysSinceEnroll,
          avgQuizScore,
          riskLevel,
          riskReasons: reasons,
        };
      })
    );

    // Optional enrichment from Python FastAPI learning-ai analytics
    const aiAnalytics = await callLearningAi<{ summary: unknown }>(
      '/internal/analytics/cohort',
      { rows: cohortRows.slice(0, 100) },
      req.requestId
    );

    res.json({
      success: true,
      data: {
        courses: courses.map((c) => ({
          id: c.id,
          title: c.title,
          slug: c.slug,
          category: c.category,
          status: c.status,
          enrollmentCount: c.enrollments.length,
          certificateCount: c._count.certificates,
          announcements: c.announcements,
        })),
        cohortRows,
        analyticsEngine: aiAnalytics.ok ? aiAnalytics.data : { source: 'express-fallback' },
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// Post Course Announcement
instructorRouter.post('/courses/:courseId/announcements', async (req: Request, res: Response, next) => {
  try {
    const courseId = assertUuid(String(req.params.courseId), 'courseId');
    const title = String(req.body?.title ?? '').trim();
    const body = String(req.body?.body ?? '').trim();
    if (title.length < 3 || body.length < 5) {
      throw Errors.badRequest('Announcement title and body are required');
    }

    const course = await prisma.course.findFirst({
      where: { id: courseId, organizationId: req.auth!.organizationId },
    });
    if (!course) throw Errors.notFound('Course not found');

    const announcement = await prisma.announcement.create({
      data: {
        courseId,
        authorId: req.auth!.userId,
        title,
        body,
      },
    });

    await enqueueOutboxEvent('COURSE_ANNOUNCEMENT', 'Announcement', announcement.id, {
      courseId,
      organizationId: req.auth!.organizationId,
      title,
    });

    res.status(201).json({ success: true, data: announcement, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Send Intervention Feedback to Learner
instructorRouter.post('/interventions', async (req: Request, res: Response, next) => {
  try {
    const targetUserId = assertUuid(String(req.body?.targetUserId ?? ''), 'targetUserId');
    const courseId = assertUuid(String(req.body?.courseId ?? ''), 'courseId');
    const message = String(req.body?.message ?? '').trim();
    if (message.length < 5) {
      throw Errors.badRequest('Intervention message must be at least 5 characters');
    }

    const enrollment = await prisma.enrollment.findFirst({
      where: {
        userId: targetUserId,
        courseId,
        organizationId: req.auth!.organizationId,
      },
    });
    if (!enrollment) throw Errors.notFound('Enrollment not found');

    const feedback = await prisma.feedback.create({
      data: {
        authorId: req.auth!.userId,
        targetUserId,
        courseId,
        enrollmentId: enrollment.id,
        category: 'INTERVENTION',
        message,
      },
    });

    await prisma.notification.create({
      data: {
        userId: targetUserId,
        organizationId: req.auth!.organizationId,
        type: 'INSTRUCTOR_INTERVENTION',
        title: 'Instructor Check-in & Support Note',
        body: message,
      },
    });

    res.status(201).json({ success: true, data: feedback, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});
