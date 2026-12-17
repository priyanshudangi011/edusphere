const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const TOKEN_STORAGE_KEY = 'edusphere_access_token';
const REFRESH_STORAGE_KEY = 'edusphere_refresh_token';

export function getStoredAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredTokens(accessToken: string | null, refreshToken?: string | null) {
  if (typeof window === 'undefined') return;
  if (accessToken) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, accessToken);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
  if (refreshToken !== undefined) {
    if (refreshToken) {
      window.localStorage.setItem(REFRESH_STORAGE_KEY, refreshToken);
    } else {
      window.localStorage.removeItem(REFRESH_STORAGE_KEY);
    }
  }
}

function getCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)edusphere_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function tryRefreshToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const refreshToken = window.localStorage.getItem(REFRESH_STORAGE_KEY);
  if (!refreshToken) return null;

  const resp = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ refreshToken }),
  });
  if (!resp.ok) {
    setStoredTokens(null, null);
    return null;
  }
  const body = await resp.json();
  const nextAccess = body?.data?.accessToken as string | undefined;
  const nextRefresh = body?.data?.refreshToken as string | undefined;
  if (nextAccess) {
    setStoredTokens(nextAccess, nextRefresh ?? null);
    return nextAccess;
  }
  return null;
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
  retryOnAuth = true
): Promise<T> {
  const token = getStoredAccessToken();
  const csrf = getCsrfCookie();
  const headers = new Headers(init.headers);

  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (csrf && init.method && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(init.method.toUpperCase())) {
    headers.set('X-CSRF-Token', csrf);
  }

  const resp = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (resp.status === 401 && retryOnAuth && !path.startsWith('/auth/')) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      return apiFetch<T>(path, init, false);
    }
  }

  const payload = await resp.json().catch(() => null);
  if (!resp.ok || !payload?.success) {
    throw new ApiClientError(
      resp.status,
      payload?.error?.code ?? 'API_ERROR',
      payload?.error?.message ?? `Request failed (${resp.status})`
    );
  }

  return payload.data as T;
}

export function getApiBaseUrl(): string {
  return API_BASE;
}
