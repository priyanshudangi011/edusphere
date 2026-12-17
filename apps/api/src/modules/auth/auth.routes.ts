import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Router, type Request, type Response } from 'express';
import { prisma, Role } from '@edusphere/database';
import { LoginSchema, RegisterSchema } from '@edusphere/shared';
import { env } from '../../config/env.js';
import { Errors } from '../../lib/errors.js';
import { parseBody } from '../../lib/validate.js';
import { recordAuditLog } from '../../lib/audit.js';
import { requireAuth } from '../../middleware/auth.js';

export const authRouter = Router();

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function signAccessToken(userId: string, orgId: string, role: Role): string {
  return jwt.sign({ sub: userId, orgId, role, type: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'],
  });
}

function setAuthCookies(res: Response, accessToken: string, refreshToken: string, csrfToken: string): void {
  const isProd = env.NODE_ENV === 'production';
  res.cookie('edusphere_access', accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 15 * 60 * 1000,
    path: '/',
  });
  res.cookie('edusphere_refresh', refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/api/v1/auth',
  });
  res.cookie('edusphere_csrf', csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearAuthCookies(res: Response): void {
  res.clearCookie('edusphere_access', { path: '/' });
  res.clearCookie('edusphere_refresh', { path: '/api/v1/auth' });
  res.clearCookie('edusphere_csrf', { path: '/' });
}

authRouter.post('/register', async (req: Request, res: Response, next) => {
  try {
    const input = parseBody(RegisterSchema, req.body);
    const email = input.email.toLowerCase().trim();

    const org = await prisma.organization.findUnique({
      where: { slug: input.tenantSlug },
    });
    if (!org || !org.isActive) {
      throw Errors.badRequest('Invalid organization tenant', undefined, 'INVALID_TENANT');
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw Errors.conflict('An account with this email already exists', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const rawRefresh = crypto.randomBytes(48).toString('hex');
    const familyId = crypto.randomUUID();
    const csrfToken = crypto.randomBytes(24).toString('hex');

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email,
          passwordHash,
          fullName: input.fullName.trim(),
        },
      });
      await tx.membership.create({
        data: {
          userId: user.id,
          organizationId: org.id,
          role: Role.LEARNER,
        },
      });
      await tx.refreshSession.create({
        data: {
          userId: user.id,
          tokenHash: hashToken(rawRefresh),
          familyId,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          userAgent: req.header('user-agent')?.slice(0, 350) ?? null,
          ipAddress: req.ip ?? null,
        },
      });
      return user;
    });

    const accessToken = signAccessToken(created.id, org.id, Role.LEARNER);
    setAuthCookies(res, accessToken, rawRefresh, csrfToken);

    await recordAuditLog({
      organizationId: org.id,
      actorUserId: created.id,
      action: 'AUTH_REGISTER',
      entityType: 'User',
      entityId: created.id,
      requestId: req.requestId,
      ipAddress: req.ip,
    });

    res.status(201).json({
      success: true,
      data: {
        accessToken,
        refreshToken: rawRefresh,
        csrfToken,
        user: {
          id: created.id,
          email: created.email,
          fullName: created.fullName,
          role: Role.LEARNER,
          organizationId: org.id,
          organizationSlug: org.slug,
        },
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', async (req: Request, res: Response, next) => {
  try {
    const input = parseBody(LoginSchema, req.body);
    const email = input.email.toLowerCase().trim();

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          where: { isActive: true },
          include: { organization: true },
        },
      },
    });

    if (!user || !user.isActive) {
      throw Errors.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const passwordMatch = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatch) {
      throw Errors.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const membership = input.tenantSlug
      ? user.memberships.find((m) => m.organization.slug === input.tenantSlug)
      : user.memberships[0];

    if (!membership || !membership.organization.isActive) {
      throw Errors.forbidden('No active organization membership found', 'NO_MEMBERSHIP');
    }

    const rawRefresh = crypto.randomBytes(48).toString('hex');
    const familyId = crypto.randomUUID();
    const csrfToken = crypto.randomBytes(24).toString('hex');

    await prisma.refreshSession.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawRefresh),
        familyId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        userAgent: req.header('user-agent')?.slice(0, 350) ?? null,
        ipAddress: req.ip ?? null,
      },
    });

    const accessToken = signAccessToken(user.id, membership.organizationId, membership.role);
    setAuthCookies(res, accessToken, rawRefresh, csrfToken);

    await recordAuditLog({
      organizationId: membership.organizationId,
      actorUserId: user.id,
      action: 'AUTH_LOGIN',
      entityType: 'User',
      entityId: user.id,
      requestId: req.requestId,
      ipAddress: req.ip,
      metadata: { role: membership.role },
    });

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken: rawRefresh,
        csrfToken,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: membership.role,
          organizationId: membership.organizationId,
          organizationSlug: membership.organization.slug,
        },
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', async (req: Request, res: Response, next) => {
  try {
    const rawRefresh =
      (req.body?.refreshToken as string | undefined) ??
      (req.cookies?.edusphere_refresh as string | undefined);

    if (!rawRefresh) {
      throw Errors.unauthorized('Missing refresh token', 'REFRESH_MISSING');
    }

    const tokenHash = hashToken(rawRefresh);
    const existing = await prisma.refreshSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            memberships: {
              where: { isActive: true },
              include: { organization: true },
            },
          },
        },
      },
    });

    if (!existing) {
      throw Errors.unauthorized('Invalid refresh token', 'REFRESH_INVALID');
    }

    // Reuse detection: if an already-revoked refresh token is presented, revoke the entire token family!
    if (existing.revokedAt) {
      await prisma.refreshSession.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'TOKEN_REUSE_DETECTED' },
      });
      const orgId = existing.user.memberships[0]?.organizationId;
      if (orgId) {
        await recordAuditLog({
          organizationId: orgId,
          actorUserId: existing.userId,
          action: 'AUTH_REFRESH_REUSE_DETECTED',
          entityType: 'RefreshSession',
          entityId: existing.id,
          requestId: req.requestId,
          ipAddress: req.ip,
        });
      }
      clearAuthCookies(res);
      throw Errors.unauthorized(
        'Refresh token reuse detected; session family revoked',
        'REFRESH_REUSE_DETECTED'
      );
    }

    if (existing.expiresAt < new Date() || !existing.user.isActive) {
      throw Errors.unauthorized('Refresh session expired', 'REFRESH_EXPIRED');
    }

    const membership = existing.user.memberships[0];
    if (!membership) {
      throw Errors.unauthorized('No active membership', 'NO_MEMBERSHIP');
    }

    const nextRawRefresh = crypto.randomBytes(48).toString('hex');
    const csrfToken = crypto.randomBytes(24).toString('hex');

    await prisma.$transaction(async (tx) => {
      const nextSession = await tx.refreshSession.create({
        data: {
          userId: existing.userId,
          tokenHash: hashToken(nextRawRefresh),
          familyId: existing.familyId,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          userAgent: req.header('user-agent')?.slice(0, 350) ?? null,
          ipAddress: req.ip ?? null,
        },
      });
      await tx.refreshSession.update({
        where: { id: existing.id },
        data: {
          revokedAt: new Date(),
          revokedReason: 'ROTATED',
          replacedBySessionId: nextSession.id,
        },
      });
    });

    const accessToken = signAccessToken(
      existing.userId,
      membership.organizationId,
      membership.role
    );
    setAuthCookies(res, accessToken, nextRawRefresh, csrfToken);

    res.json({
      success: true,
      data: {
        accessToken,
        refreshToken: nextRawRefresh,
        csrfToken,
        user: {
          id: existing.user.id,
          email: existing.user.email,
          fullName: existing.user.fullName,
          role: membership.role,
          organizationId: membership.organizationId,
          organizationSlug: membership.organization.slug,
        },
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req: Request, res: Response, next) => {
  try {
    const rawRefresh =
      (req.body?.refreshToken as string | undefined) ??
      (req.cookies?.edusphere_refresh as string | undefined);

    if (rawRefresh) {
      await prisma.refreshSession.updateMany({
        where: { tokenHash: hashToken(rawRefresh), revokedAt: null },
        data: { revokedAt: new Date(), revokedReason: 'USER_LOGOUT' },
      });
    }

    clearAuthCookies(res);
    res.json({
      success: true,
      data: { loggedOut: true },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req: Request, res: Response, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.auth!.userId },
      select: { id: true, email: true, fullName: true, bio: true, avatarUrl: true, createdAt: true },
    });
    res.json({
      success: true,
      data: {
        ...user,
        role: req.auth!.role,
        organizationId: req.auth!.organizationId,
        organizationSlug: req.auth!.organizationSlug,
      },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});
