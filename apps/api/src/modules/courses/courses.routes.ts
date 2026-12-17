import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { prisma, CourseStatus, Role } from '@edusphere/database';
import {
  CreateCourseSchema,
  CreateLessonSchema,
  CreateTopicSchema,
  ReorderCurriculumSchema,
  UpdateCourseSchema,
} from '@edusphere/shared';
import { Errors } from '../../lib/errors.js';
import { assertUuid, getPagination, parseBody } from '../../lib/validate.js';
import { recordAuditLog } from '../../lib/audit.js';
import { enqueueOutboxEvent } from '../../lib/queues.js';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth.js';

export const coursesRouter = Router();

async function resolvePublicOrgId(req: Request): Promise<string> {
  if (req.auth?.organizationId) return req.auth.organizationId;
  const slug = (req.query.tenant as string | undefined) ?? 'orion-academy';
  const org = await prisma.organization.findUnique({ where: { slug } });
  if (!org) throw Errors.notFound('Organization not found');
  return org.id;
}

async function assertCourseManagePermission(courseId: string, req: Request) {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course || course.organizationId !== req.auth!.organizationId) {
    throw Errors.notFound('Course not found');
  }
  if (req.auth!.role === Role.ADMIN) return course;
  if (course.authorId === req.auth!.userId) return course;
  const assignment = await prisma.courseAssignment.findFirst({
    where: { courseId, userId: req.auth!.userId },
  });
  if (!assignment) {
    throw Errors.forbidden('You do not own or manage this course', 'COURSE_OWNERSHIP_REQUIRED');
  }
  return course;
}

// Public catalog listing (tenant-scoped; authenticated users see only their tenant's courses)
coursesRouter.get('/', optionalAuth, async (req: Request, res: Response, next) => {
  try {
    const orgId = await resolvePublicOrgId(req);
    const { page, pageSize, skip } = getPagination(req);
    const search = (req.query.search as string | undefined)?.trim();
    const category = (req.query.category as string | undefined)?.trim();
    const difficulty = (req.query.difficulty as string | undefined)?.trim();
    const includeAllStatuses =
      req.auth &&
      (req.auth.role === Role.ADMIN ||
        req.auth.role === Role.COURSE_AUTHOR ||
        req.auth.role === Role.INSTRUCTOR) &&
      req.query.scope === 'manage';

    const where: any = {
      organizationId: orgId,
      ...(includeAllStatuses ? {} : { status: CourseStatus.PUBLISHED }),
    };

    if (category && category !== 'All') {
      where.category = category;
    }
    if (difficulty && difficulty !== 'ALL') {
      where.difficulty = difficulty;
    }
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { subtitle: { contains: search, mode: 'insensitive' } },
        { category: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [courses, total] = await Promise.all([
      prisma.course.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          author: { select: { id: true, fullName: true } },
          _count: { select: { topics: true, enrollments: true } },
        },
      }),
      prisma.course.count({ where }),
    ]);

    res.json({
      success: true,
      data: courses,
      meta: { requestId: req.requestId, page, pageSize, total },
    });
  } catch (err) {
    next(err);
  }
});

// Categories summary
coursesRouter.get('/categories', optionalAuth, async (req: Request, res: Response, next) => {
  try {
    const orgId = await resolvePublicOrgId(req);
    const grouped = await prisma.course.groupBy({
      by: ['category'],
      where: { organizationId: orgId, status: CourseStatus.PUBLISHED },
      _count: { _all: true },
    });
    res.json({
      success: true,
      data: grouped.map((g) => ({ category: g.category, count: g._count._all })),
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// Course detail by ID or slug (never leaks assessment answer keys)
coursesRouter.get('/:idOrSlug', optionalAuth, async (req: Request, res: Response, next) => {
  try {
    const orgId = await resolvePublicOrgId(req);
    const key = String(req.params.idOrSlug);
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key);

    const course = await prisma.course.findFirst({
      where: {
        organizationId: orgId,
        ...(isUuid ? { id: key } : { slug: key }),
      },
      include: {
        author: { select: { id: true, fullName: true, bio: true } },
        assignments: {
          include: { user: { select: { id: true, fullName: true, email: true } } },
        },
        topics: {
          orderBy: { sortOrder: 'asc' },
          include: {
            lessons: {
              orderBy: { sortOrder: 'asc' },
              select: {
                id: true,
                title: true,
                lessonType: true,
                summary: true,
                durationMinutes: true,
                isFreePreview: true,
                sortOrder: true,
                prerequisites: { select: { prerequisiteLessonId: true } },
                resources: { select: { id: true, title: true, mimeType: true, sizeBytes: true } },
              },
            },
          },
        },
        assessments: {
          where: { isPublished: true },
          select: {
            id: true,
            title: true,
            description: true,
            lessonId: true,
            currentVersion: true,
            versions: {
              orderBy: { versionNumber: 'desc' },
              take: 1,
              select: {
                id: true,
                versionNumber: true,
                timeLimitMinutes: true,
                maxAttempts: true,
                passingScorePct: true,
              },
            },
          },
        },
        courseAssignments: {
          select: {
            id: true,
            title: true,
            instructions: true,
            maxPoints: true,
            dueAt: true,
            lessonId: true,
            rubric: {
              include: { criteria: { orderBy: { sortOrder: 'asc' } } },
            },
          },
        },
        announcements: {
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { author: { select: { fullName: true } } },
        },
        versions: {
          orderBy: { versionNumber: 'desc' },
          take: 10,
          select: { id: true, versionNumber: true, status: true, changeSummary: true, publishedAt: true, createdAt: true },
        },
      },
    });

    if (!course) {
      throw Errors.notFound('Course not found');
    }

    if (
      course.status !== CourseStatus.PUBLISHED &&
      (!req.auth ||
        (req.auth.role !== Role.ADMIN &&
          req.auth.role !== Role.COURSE_AUTHOR &&
          req.auth.role !== Role.INSTRUCTOR))
    ) {
      throw Errors.notFound('Course not found');
    }

    let enrollment = null;
    if (req.auth) {
      enrollment = await prisma.enrollment.findUnique({
        where: { userId_courseId: { userId: req.auth.userId, courseId: course.id } },
        include: { lessonProgress: true },
      });
    }

    res.json({
      success: true,
      data: { ...course, enrollment },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// Create Course (COURSE_AUTHOR or ADMIN)
coursesRouter.post(
  '/',
  requireAuth,
  requireRole(Role.COURSE_AUTHOR, Role.ADMIN),
  async (req: Request, res: Response, next) => {
    try {
      const input = parseBody(CreateCourseSchema, req.body);
      const course = await prisma.$transaction(async (tx) => {
        const created = await tx.course.create({
          data: {
            organizationId: req.auth!.organizationId,
            authorId: req.auth!.userId,
            slug: input.slug,
            title: input.title,
            subtitle: input.subtitle,
            description: input.description,
            category: input.category,
            difficulty: input.difficulty,
            estimatedMinutes: input.estimatedMinutes,
            priceCents: input.priceCents,
            currency: input.currency,
            thumbnailUrl: input.thumbnailUrl ?? `/api/v1/assets/course-cover/${input.slug}.svg`,
            prerequisitesText: input.prerequisitesText ?? null,
            status: CourseStatus.DRAFT,
            currentVersion: 1,
          },
        });
        await tx.courseAssignment.create({
          data: { courseId: created.id, userId: req.auth!.userId, role: req.auth!.role },
        });
        await tx.courseVersion.create({
          data: {
            courseId: created.id,
            versionNumber: 1,
            status: CourseStatus.DRAFT,
            changeSummary: 'Initial draft created',
            createdById: req.auth!.userId,
            snapshotJson: { title: created.title, category: created.category },
          },
        });
        return created;
      });

      await recordAuditLog({
        organizationId: req.auth!.organizationId,
        actorUserId: req.auth!.userId,
        action: 'COURSE_CREATED',
        entityType: 'Course',
        entityId: course.id,
        requestId: req.requestId,
      });

      res.status(201).json({
        success: true,
        data: course,
        meta: { requestId: req.requestId },
      });
    } catch (err) {
      next(err);
    }
  }
);

// Update Course
coursesRouter.patch(
  '/:courseId',
  requireAuth,
  requireRole(Role.COURSE_AUTHOR, Role.ADMIN),
  async (req: Request, res: Response, next) => {
    try {
      const courseId = assertUuid(String(req.params.courseId), 'courseId');
      await assertCourseManagePermission(courseId, req);
      const input = parseBody(UpdateCourseSchema, req.body);

      const updated = await prisma.course.update({
        where: { id: courseId },
        data: input,
      });

      res.json({
        success: true,
        data: updated,
        meta: { requestId: req.requestId },
      });
    } catch (err) {
      next(err);
    }
  }
);

// Add Topic
coursesRouter.post(
  '/:courseId/topics',
  requireAuth,
  requireRole(Role.COURSE_AUTHOR, Role.ADMIN),
  async (req: Request, res: Response, next) => {
    try {
      const courseId = assertUuid(String(req.params.courseId), 'courseId');
      await assertCourseManagePermission(courseId, req);
      const input = parseBody(CreateTopicSchema, req.body);
      const count = await prisma.topic.count({ where: { courseId } });

      const topic = await prisma.topic.create({
        data: {
          courseId,
          title: input.title,
          description: input.description ?? null,
          sortOrder: input.sortOrder ?? count + 1,
        },
      });

      res.status(201).json({ success: true, data: topic, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

// Add Lesson
coursesRouter.post(
  '/:courseId/topics/:topicId/lessons',
  requireAuth,
  requireRole(Role.COURSE_AUTHOR, Role.ADMIN),
  async (req: Request, res: Response, next) => {
    try {
      const courseId = assertUuid(String(req.params.courseId), 'courseId');
      const topicId = assertUuid(String(req.params.topicId), 'topicId');
      await assertCourseManagePermission(courseId, req);
      const topic = await prisma.topic.findFirst({ where: { id: topicId, courseId } });
      if (!topic) throw Errors.notFound('Topic not found in this course');

      const input = parseBody(CreateLessonSchema, req.body);
      const count = await prisma.lesson.count({ where: { topicId } });

      const lesson = await prisma.$transaction(async (tx) => {
        const created = await tx.lesson.create({
          data: {
            topicId,
            title: input.title,
            lessonType: input.lessonType,
            summary: input.summary ?? null,
            contentMarkdown: input.contentMarkdown,
            videoUrl: input.videoUrl ?? null,
            durationMinutes: input.durationMinutes,
            isFreePreview: input.isFreePreview,
            sortOrder: input.sortOrder ?? count + 1,
          },
        });

        if (input.prerequisiteLessonIds && input.prerequisiteLessonIds.length > 0) {
          for (const prereqId of input.prerequisiteLessonIds) {
            if (prereqId === created.id) continue;
            await tx.lessonPrerequisite.create({
              data: { lessonId: created.id, prerequisiteLessonId: prereqId },
            });
          }
        }
        return created;
      });

      res.status(201).json({ success: true, data: lesson, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

// Reorder Curriculum
coursesRouter.post(
  '/:courseId/reorder',
  requireAuth,
  requireRole(Role.COURSE_AUTHOR, Role.ADMIN),
  async (req: Request, res: Response, next) => {
    try {
      const courseId = assertUuid(String(req.params.courseId), 'courseId');
      await assertCourseManagePermission(courseId, req);
      const input = parseBody(ReorderCurriculumSchema, req.body);

      await prisma.$transaction(async (tx) => {
        if (input.topicIds) {
          for (let i = 0; i < input.topicIds.length; i++) {
            await tx.topic.updateMany({
              where: { id: input.topicIds[i], courseId },
              data: { sortOrder: i + 1 },
            });
          }
        }
        if (input.lessonsByTopic) {
          for (const group of input.lessonsByTopic) {
            for (let i = 0; i < group.lessonIds.length; i++) {
              await tx.lesson.updateMany({
                where: { id: group.lessonIds[i], topic: { courseId } },
                data: { topicId: group.topicId, sortOrder: i + 1 },
              });
            }
          }
        }
      });

      res.json({ success: true, data: { reordered: true }, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

// Create Quiz + AssessmentVersion
coursesRouter.post(
  '/:courseId/assessments',
  requireAuth,
  requireRole(Role.COURSE_AUTHOR, Role.ADMIN),
  async (req: Request, res: Response, next) => {
    try {
      const courseId = assertUuid(String(req.params.courseId), 'courseId');
      await assertCourseManagePermission(courseId, req);
      const { title, description, timeLimitMinutes = 25, maxAttempts = 3, passingScorePct = 70, questions = [] } = req.body;
      if (!title || !Array.isArray(questions) || questions.length === 0) {
        throw Errors.badRequest('Assessment title and at least one question are required');
      }

      const assessment = await prisma.$transaction(async (tx) => {
        const created = await tx.assessment.create({
          data: { courseId, title, description: description ?? null, currentVersion: 1, isPublished: true },
        });
        const version = await tx.assessmentVersion.create({
          data: {
            assessmentId: created.id,
            versionNumber: 1,
            timeLimitMinutes,
            maxAttempts,
            passingScorePct,
            isImmutable: true,
            snapshotJson: { title, questionCount: questions.length },
          },
        });
        for (let i = 0; i < questions.length; i++) {
          const q = questions[i];
          await tx.question.create({
            data: {
              assessmentVersionId: version.id,
              questionType: q.questionType ?? 'MCQ_SINGLE',
              prompt: q.prompt,
              explanation: q.explanation ?? null,
              points: q.points ?? 10,
              sortOrder: i + 1,
              options: {
                create: (q.options ?? []).map((o: any, oIdx: number) => ({
                  label: o.label,
                  isCorrect: Boolean(o.isCorrect),
                  sortOrder: oIdx + 1,
                })),
              },
            },
          });
        }
        return created;
      });

      res.status(201).json({ success: true, data: assessment, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

// Course workflow state transition (DRAFT -> REVIEW -> PUBLISHED -> ARCHIVED) + Versioning
coursesRouter.post(
  '/:courseId/transition',
  requireAuth,
  requireRole(Role.COURSE_AUTHOR, Role.ADMIN),
  async (req: Request, res: Response, next) => {
    try {
      const courseId = assertUuid(String(req.params.courseId), 'courseId');
      const existing = await assertCourseManagePermission(courseId, req);
      const targetStatus = req.body?.status as CourseStatus;
      const changeSummary = String(req.body?.changeSummary ?? `Transitioned to ${targetStatus}`);

      if (!['DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED'].includes(targetStatus)) {
        throw Errors.badRequest('Invalid course status transition');
      }

      const nextVersion = existing.currentVersion + 1;

      const updated = await prisma.$transaction(async (tx) => {
        const topics = await tx.topic.findMany({
          where: { courseId },
          include: { lessons: { orderBy: { sortOrder: 'asc' } } },
          orderBy: { sortOrder: 'asc' },
        });
        const course = await tx.course.update({
          where: { id: courseId },
          data: {
            status: targetStatus,
            currentVersion: nextVersion,
            publishedAt: targetStatus === CourseStatus.PUBLISHED ? new Date() : existing.publishedAt,
          },
        });
        await tx.courseVersion.create({
          data: {
            courseId,
            versionNumber: nextVersion,
            status: targetStatus,
            changeSummary,
            createdById: req.auth!.userId,
            publishedAt: targetStatus === CourseStatus.PUBLISHED ? new Date() : null,
            snapshotJson: {
              title: course.title,
              status: targetStatus,
              topicCount: topics.length,
              lessonCount: topics.reduce((sum, t) => sum + t.lessons.length, 0),
            },
          },
        });
        return course;
      });

      await recordAuditLog({
        organizationId: req.auth!.organizationId,
        actorUserId: req.auth!.userId,
        action: `COURSE_STATUS_${targetStatus}`,
        entityType: 'Course',
        entityId: courseId,
        requestId: req.requestId,
        metadata: { version: nextVersion },
      });

      if (targetStatus === CourseStatus.PUBLISHED) {
        await enqueueOutboxEvent('AI_REINDEX_COURSE', 'Course', courseId, {
          courseId,
          organizationId: req.auth!.organizationId,
          version: nextVersion,
        });
      }

      res.json({ success: true, data: updated, meta: { requestId: req.requestId } });
    } catch (err) {
      next(err);
    }
  }
);

// Deterministic original SVG course thumbnail endpoint
coursesRouter.get('/assets/cover/:slug.svg', async (req: Request, res: Response) => {
  const slug = String(req.params.slug).replace(/[^a-z0-9-]/gi, '');
  const hash = crypto.createHash('md5').update(slug).digest();
  const palettes = [
    ['#4F46E5', '#0D9488'],
    ['#0F172A', '#6366F1'],
    ['#1E293B', '#F59E0B'],
    ['#312E81', '#14B8A6'],
    ['#0F766E', '#4F46E5'],
  ];
  const [c1, c2] = palettes[hash[0] % palettes.length];
  const label = slug
    .split('-')
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  res.setHeader('Content-Type', 'image/svg+xml');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.send(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="640" height="360" fill="url(#g)" rx="16"/>
  <circle cx="540" cy="70" r="95" fill="#ffffff" fill-opacity="0.1"/>
  <circle cx="90" cy="300" r="110" fill="#ffffff" fill-opacity="0.08"/>
  <rect x="36" y="36" width="124" height="32" rx="16" fill="#ffffff" fill-opacity="0.18"/>
  <text x="98" y="57" text-anchor="middle" font-family="Inter,system-ui,sans-serif" font-size="13" font-weight="700" fill="#ffffff">EDUSPHERE</text>
  <text x="36" y="210" font-family="Inter,system-ui,sans-serif" font-size="28" font-weight="700" fill="#ffffff">${label}</text>
  <text x="36" y="248" font-family="Inter,system-ui,sans-serif" font-size="15" fill="#E2E8F0">Interactive Curriculum &amp; Verified Certification</text>
</svg>`);
});
