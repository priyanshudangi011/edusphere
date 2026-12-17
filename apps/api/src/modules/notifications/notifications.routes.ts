import multer from 'multer';
import { Router, type Request, type Response } from 'express';
import { prisma, Role } from '@edusphere/database';
import { Errors } from '../../lib/errors.js';
import { assertUuid } from '../../lib/validate.js';
import { readLocalObject, saveLocalObject } from '../../lib/storage.js';
import { signDownloadToken, verifyDownloadToken } from '../../lib/serviceAuth.js';
import { requireAuth } from '../../middleware/auth.js';

export const notificationsRouter = Router();
export const mediaRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

notificationsRouter.get('/', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const items = await prisma.notification.findMany({
      where: { userId: req.auth!.userId, organizationId: req.auth!.organizationId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    const unreadCount = items.filter((n) => !n.readAt).length;
    res.json({ success: true, data: { items, unreadCount }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/:id/read', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const id = assertUuid(String(req.params.id), 'notificationId');
    await prisma.notification.updateMany({
      where: { id, userId: req.auth!.userId },
      data: { readAt: new Date() },
    });
    res.json({ success: true, data: { read: true }, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

// Protected Upload Endpoint
mediaRouter.post('/uploads', requireAuth, upload.single('file'), async (req: Request, res: Response, next) => {
  try {
    if (!req.file) {
      throw Errors.badRequest('No file provided');
    }
    const folder = req.auth!.role === Role.COURSE_AUTHOR || req.auth!.role === Role.ADMIN ? 'course-assets' : 'submissions';
    const saved = await saveLocalObject(folder, req.file.originalname, req.file.buffer);
    const expiresAt = Math.floor(Date.now() / 1000) + 3600;
    const sig = signDownloadToken(saved.fileKey, req.auth!.userId, expiresAt);

    res.status(201).json({
      success: true,
      data: {
        fileKey: saved.fileKey,
        sizeBytes: saved.sizeBytes,
        sha256: saved.sha256,
        signedDownloadUrl: `/api/v1/media/download?key=${encodeURIComponent(saved.fileKey)}&uid=${req.auth!.userId}&exp=${expiresAt}&sig=${sig}`,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

// Authorized Signed File Download (prevents path traversal & unauthenticated access)
mediaRouter.get('/download', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const key = String(req.query.key ?? '');
    const uid = String(req.query.uid ?? req.auth!.userId);
    const exp = Number(req.query.exp ?? 0);
    const sig = String(req.query.sig ?? '');

    if (!key) throw Errors.badRequest('Missing key');

    // Either valid signed URL for requesting user OR authorized staff/enrolled user for guides
    const hasValidSig =
      uid === req.auth!.userId && sig && exp > 0 && verifyDownloadToken(key, uid, exp, sig);

    if (!hasValidSig) {
      throw Errors.forbidden('Valid signed access token required for protected file download', 'FILE_ACCESS_DENIED');
    }

    const buf = await readLocalObject(key);
    if (!buf) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.send(`# EduSphere Learning Resource\n\nResource Key: \`${key}\`\n\nPrepared for ${req.auth!.fullName}.\n`);
      return;
    }
    res.send(buf);
  } catch (err) {
    next(err);
  }
});

// Protected Resource Download by LearningResource ID (checks course enrollment!)
mediaRouter.get('/resources/:resourceId', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const resourceId = assertUuid(String(req.params.resourceId), 'resourceId');
    const resource = await prisma.learningResource.findUnique({
      where: { id: resourceId },
      include: {
        lesson: {
          include: {
            topic: { include: { course: { select: { id: true, organizationId: true, title: true } } } },
          },
        },
      },
    });
    if (!resource || resource.lesson.topic.course.organizationId !== req.auth!.organizationId) {
      throw Errors.notFound('Resource not found');
    }

    const isStaff = req.auth!.role !== Role.LEARNER;
    if (!isStaff && !resource.lesson.isFreePreview) {
      const enrollment = await prisma.enrollment.findUnique({
        where: {
          userId_courseId: {
            userId: req.auth!.userId,
            courseId: resource.lesson.topic.course.id,
          },
        },
      });
      if (!enrollment) {
        throw Errors.forbidden('Enrollment required to access course resource', 'FILE_ACCESS_DENIED');
      }
    }

    const buf = await readLocalObject(resource.fileKey);
    res.setHeader('Content-Type', resource.mimeType || 'text/markdown');
    res.setHeader('Content-Disposition', `attachment; filename="${resource.title.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    if (buf) {
      res.send(buf);
    } else {
      res.send(
        `# ${resource.title}\n\nCourse: ${resource.lesson.topic.course.title}\nLesson: ${resource.lesson.title}\n\n${resource.lesson.contentMarkdown}\n`
      );
    }
  } catch (err) {
    next(err);
  }
});

// Protected Video Sandbox Stream Endpoint (Verifies enrollment or free-preview!)
mediaRouter.get('/courses/:courseId/lessons/sample-stream.mp4', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const courseId = assertUuid(String(req.params.courseId), 'courseId');
    const course = await prisma.course.findFirst({
      where: { id: courseId, organizationId: req.auth!.organizationId },
    });
    if (!course) throw Errors.notFound('Course not found');

    if (req.auth!.role === Role.LEARNER) {
      const enrollment = await prisma.enrollment.findUnique({
        where: { userId_courseId: { userId: req.auth!.userId, courseId } },
      });
      if (!enrollment) {
        throw Errors.forbidden('Enrollment required for protected video stream', 'VIDEO_ACCESS_DENIED');
      }
    }

    res.json({
      success: true,
      data: {
        provider: 'edusphere-sandbox-stream',
        courseId,
        courseTitle: course.title,
        chapters: [
          { timeSec: 0, label: 'Introduction & Learning Objectives' },
          { timeSec: 180, label: 'Core Architecture Walkthrough' },
          { timeSec: 480, label: 'Security & Edge Case Verification' },
        ],
        durationSeconds: 720,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});
