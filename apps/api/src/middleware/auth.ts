import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { prisma, Role } from '@edusphere/database';
import { env } from '../config/env.js';
import { Errors } from '../lib/errors.js';

export interface AccessTokenPayload {
  sub: string;
  orgId: string;
  role: Role;
  type: 'access';
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function verifyCsrfIfCookieAuth(req: Request): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) return;
  const headerCsrf = req.header('X-CSRF-Token');
  const cookieCsrf = req.cookies?.edusphere_csrf as string | undefined;
  if (!headerCsrf || !cookieCsrf) {
    throw Errors.forbidden('Missing CSRF token for cookie-authenticated mutation', 'CSRF_INVALID');
  }
  const a = Buffer.from(headerCsrf, 'utf8');
  const b = Buffer.from(cookieCsrf, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw Errors.forbidden('Invalid CSRF token', 'CSRF_INVALID');
  }
}

async function resolveAuthContext(req: Request): Promise<Request['auth'] | null> {
  const authHeader = req.header('Authorization');
  let token: string | undefined;
  let authMethod: 'bearer' | 'cookie' = 'bearer';

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  } else if (req.cookies?.edusphere_access) {
    token = String(req.cookies.edusphere_access);
    authMethod = 'cookie';
  }

  if (!token) return null;

  let decoded: AccessTokenPayload;
  try {
    decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
  } catch {
    throw Errors.unauthorized('Access token invalid or expired', 'TOKEN_INVALID');
  }

  if (decoded.type !== 'access') {
    throw Errors.unauthorized('Invalid token type', 'TOKEN_INVALID');
  }

  if (authMethod === 'cookie') {
    verifyCsrfIfCookieAuth(req);
  }

  const membership = await prisma.membership.findUnique({
    where: {
      userId_organizationId: {
        userId: decoded.sub,
        organizationId: decoded.orgId,
      },
    },
    include: {
      user: { select: { id: true, email: true, fullName: true, isActive: true } },
      organization: { select: { id: true, slug: true, isActive: true } },
    },
  });

  if (!membership || !membership.isActive || !membership.user.isActive || !membership.organization.isActive) {
    throw Errors.unauthorized('Account or organization membership is inactive', 'MEMBERSHIP_INACTIVE');
  }

  return {
    userId: membership.user.id,
    email: membership.user.email,
    fullName: membership.user.fullName,
    organizationId: membership.organization.id,
    organizationSlug: membership.organization.slug,
    role: membership.role,
    authMethod,
  };
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const ctx = await resolveAuthContext(req);
    if (ctx) req.auth = ctx;
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const ctx = await resolveAuthContext(req);
    if (!ctx) {
      return next(Errors.unauthorized('Authentication required'));
    }
    req.auth = ctx;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      return next(Errors.unauthorized('Authentication required'));
    }
    if (!allowedRoles.includes(req.auth.role)) {
      return next(
        Errors.forbidden(
          `Role ${req.auth.role} is not authorized for this action`,
          'INSUFFICIENT_ROLE'
        )
      );
    }
    next();
  };
}
