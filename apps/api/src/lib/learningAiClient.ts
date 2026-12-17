import { env } from '../config/env.js';
import { signServiceRequest } from './serviceAuth.js';
import { logger } from './logger.js';

export async function callLearningAi<T>(
  path: string,
  body: unknown,
  requestId?: string
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const jsonBody = JSON.stringify(body ?? {});
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...signServiceRequest('POST', path, jsonBody),
  };
  if (requestId) headers['X-Request-Id'] = requestId;

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.LEARNING_AI_TIMEOUT_MS);
    try {
      const resp = await fetch(`${env.LEARNING_AI_URL}${path}`, {
        method: 'POST',
        headers,
        body: jsonBody,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!resp.ok) {
        const text = await resp.text().catch(() => '');
        if (attempt === maxAttempts || resp.status < 500) {
          return { ok: false, error: `FastAPI HTTP ${resp.status}: ${text.slice(0, 200)}` };
        }
        continue;
      }
      const data = (await resp.json()) as T;
      return { ok: true, data };
    } catch (err) {
      clearTimeout(timer);
      logger.warn('FastAPI call failed', { path, attempt, error: String(err), requestId });
      if (attempt === maxAttempts) {
        return { ok: false, error: String(err) };
      }
    }
  }
  return { ok: false, error: 'FastAPI unavailable' };
}
