import { NextRequest } from 'next/server';

function getUpstreamBase(): string {
  const raw =
    process.env.API_INTERNAL_URL ||
    process.env.API_HOST ||
    'http://127.0.0.1:4000';
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    return raw.replace(/\/$/, '');
  }
  if (raw.includes('localhost') || raw.includes('127.0.0.1') || raw.includes(':')) {
    return `http://${raw}`;
  }
  if (!raw.includes('.')) {
    return `https://${raw}.onrender.com`;
  }
  return `https://${raw}`;
}

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  const targetUrl = new URL(`${getUpstreamBase()}/api/v1/${path.join('/')}`);
  req.nextUrl.searchParams.forEach((value, key) => {
    targetUrl.searchParams.append(key, value);
  });

  const headers = new Headers();
  const forwardHeaders = [
    'authorization',
    'content-type',
    'cookie',
    'x-csrf-token',
    'x-request-id',
  ];
  for (const h of forwardHeaders) {
    const val = req.headers.get(h);
    if (val) headers.set(h, val);
  }

  const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
  const upstream = await fetch(targetUrl.toString(), {
    method: req.method,
    headers,
    body: hasBody ? req.body : undefined,
    ...(hasBody ? ({ duplex: 'half' } as Record<string, unknown>) : {}),
  });

  const resHeaders = new Headers();
  const copyHeaders = ['content-type', 'cache-control', 'set-cookie', 'x-request-id', 'content-disposition'];
  for (const h of copyHeaders) {
    const val = upstream.headers.get(h);
    if (val) resHeaders.set(h, val);
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: resHeaders,
  });
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;

