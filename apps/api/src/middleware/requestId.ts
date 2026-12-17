import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId: string;
      auth?: {
        userId: string;
        email: string;
        fullName: string;
        organizationId: string;
        organizationSlug: string;
        role: 'LEARNER' | 'INSTRUCTOR' | 'COURSE_AUTHOR' | 'ASSESSOR' | 'ADMIN';
        authMethod: 'bearer' | 'cookie';
      };
    }
  }
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const headerId = req.header('X-Request-Id');
  const id = headerId && /^[a-zA-Z0-9_-]{4,80}$/.test(headerId) ? headerId : crypto.randomUUID();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
