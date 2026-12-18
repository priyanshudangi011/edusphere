import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const parseOrigins = (raw: string | undefined): string[] =>
  (raw ?? 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((s) => {
      const trimmed = s.trim();
      if (!trimmed) return '';
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
      if (!trimmed.includes('.')) return `https://${trimmed}.onrender.com`;
      return `https://${trimmed}`;
    })
    .filter(Boolean);

const normalizeServiceUrl = (raw: string | undefined, fallback: string): string => {
  const val = (raw ?? fallback).trim();
  if (val.startsWith('http://') || val.startsWith('https://')) return val;
  if (val.includes('localhost') || val.includes('127.0.0.1')) return `http://${val}`;
  if (!val.includes('.')) return `https://${val}.onrender.com`;
  return `https://${val}`;
};

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  API_PORT: Number(process.env.PORT ?? process.env.API_PORT ?? 4000),
  API_HOST: process.env.API_HOST ?? '0.0.0.0',
  APP_URL: process.env.APP_URL ?? 'http://localhost:3000',
  CORS_ORIGINS: parseOrigins(process.env.CORS_ORIGINS),
  DATABASE_URL:
    process.env.DATABASE_URL ??
    'postgresql://edusphere:edusphere_dev_password@localhost:5432/edusphere?schema=public',
  REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
  JWT_ACCESS_SECRET:
    process.env.JWT_ACCESS_SECRET ?? 'dev-only-access-secret-change-in-production-32chars',
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET ?? 'dev-only-refresh-secret-change-in-production-32chars',
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN ?? '7d',
  COOKIE_SECRET: process.env.COOKIE_SECRET ?? 'dev-only-cookie-secret',
  CSRF_SECRET: process.env.CSRF_SECRET ?? 'dev-only-csrf-secret',
  SERVICE_TO_SERVICE_SECRET:
    process.env.SERVICE_TO_SERVICE_SECRET ?? 'dev-only-s2s-hmac-secret-change-me',
  LEARNING_AI_URL: normalizeServiceUrl(process.env.LEARNING_AI_URL, 'http://localhost:8000'),
  LEARNING_AI_TIMEOUT_MS: Number(process.env.LEARNING_AI_TIMEOUT_MS ?? 12000),
  LOCAL_STORAGE_DIR: path.resolve(
    process.cwd(),
    process.env.LOCAL_STORAGE_DIR ?? '../../storage/local-objects'
  ),
  PAYMENT_WEBHOOK_SECRET:
    process.env.PAYMENT_WEBHOOK_SECRET ?? 'dev-only-sandbox-webhook-secret',
  AI_KILL_SWITCH: process.env.AI_KILL_SWITCH === 'true',
};
