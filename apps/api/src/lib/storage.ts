import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { Errors } from './errors.js';

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.md', '.txt', '.png', '.jpg', '.jpeg', '.webp', '.mp4', '.json']);
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export function sanitizeStorageKey(rawKey: string): string {
  const normalized = rawKey.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || normalized.includes('\0')) {
    throw Errors.badRequest('Invalid storage key path', undefined, 'INVALID_STORAGE_PATH');
  }
  const resolved = path.resolve(env.LOCAL_STORAGE_DIR, normalized);
  const root = path.resolve(env.LOCAL_STORAGE_DIR);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    throw Errors.forbidden('Path traversal blocked', 'PATH_TRAVERSAL_BLOCKED');
  }
  return normalized;
}

export async function saveLocalObject(
  folder: string,
  originalName: string,
  buffer: Buffer
): Promise<{ fileKey: string; sizeBytes: number; sha256: string }> {
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw Errors.badRequest('File exceeds 25MB maximum upload size', undefined, 'FILE_TOO_LARGE');
  }
  const ext = path.extname(originalName).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw Errors.badRequest(`Unsupported file extension: ${ext}`, undefined, 'UNSUPPORTED_FILE_TYPE');
  }

  const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '');
  const id = crypto.randomUUID();
  const fileKey = sanitizeStorageKey(`${safeFolder}/${id}${ext}`);
  const absPath = path.resolve(env.LOCAL_STORAGE_DIR, fileKey);

  await fs.mkdir(path.dirname(absPath), { recursive: true });
  await fs.writeFile(absPath, buffer);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return { fileKey, sizeBytes: buffer.byteLength, sha256 };
}

export async function readLocalObject(fileKey: string): Promise<Buffer | null> {
  const safeKey = sanitizeStorageKey(fileKey);
  const absPath = path.resolve(env.LOCAL_STORAGE_DIR, safeKey);
  try {
    return await fs.readFile(absPath);
  } catch {
    return null;
  }
}
