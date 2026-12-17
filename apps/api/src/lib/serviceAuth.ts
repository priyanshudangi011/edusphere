import crypto from 'node:crypto';
import { env } from '../config/env.js';

export function signServiceRequest(method: string, path: string, body = ''): Record<string, string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const payload = `${timestamp}:${method.toUpperCase()}:${path}:${body}`;
  const signature = crypto
    .createHmac('sha256', env.SERVICE_TO_SERVICE_SECRET)
    .update(payload)
    .digest('hex');

  return {
    'X-Service-Timestamp': timestamp,
    'X-Service-Signature': signature,
  };
}

export function signDownloadToken(fileKey: string, userId: string, expiresAtEpochSec: number): string {
  const payload = `${fileKey}:${userId}:${expiresAtEpochSec}`;
  return crypto
    .createHmac('sha256', env.SERVICE_TO_SERVICE_SECRET)
    .update(payload)
    .digest('hex');
}

export function verifyDownloadToken(
  fileKey: string,
  userId: string,
  expiresAtEpochSec: number,
  signature: string
): boolean {
  if (Date.now() / 1000 > expiresAtEpochSec) return false;
  const expected = signDownloadToken(fileKey, userId, expiresAtEpochSec);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const sigBuf = Buffer.from(signature, 'utf8');
  if (expectedBuf.length !== sigBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, sigBuf);
}
