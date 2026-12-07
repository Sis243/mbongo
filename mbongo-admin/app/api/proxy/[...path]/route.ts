import { type NextRequest, NextResponse } from 'next/server';

const BACKEND = (process.env.BACKEND_API_URL?.trim() || process.env.NEXT_PUBLIC_API_URL?.trim() || '').replace(/\/$/, '');
const SESSION_COOKIE = 'mbongo_admin_session';
const tokenResponses = new Set(['admin-auth/login', 'admin-auth/totp/confirm', 'admin-auth/totp/disable']);

type RouteContext = { params: Promise<{ path: string[] }> };

async function forward(req: NextRequest, ctx: RouteContext) {
  const { path } = await ctx.params;
  if (process.env.TOLL_DEMO_WEB_ONLY === 'true' && !/^(?:admin-auth\/(?:login|me|logout)|backoffice\/toll(?:\/.*)?)$/.test(path.join('/'))) {
    return NextResponse.json({ message: 'Fonction hors démonstration Péage' }, { status: 404 });
  }
  if (!BACKEND) return NextResponse.json({ message: 'API non configurée' }, { status: 503 });
  if (path.some(segment => !segment || /[\\/%?#]/.test(segment) || segment === '.' || segment === '..')) {
    return NextResponse.json({ message: 'Chemin invalide' }, { status: 400 });
  }
  const origin = req.headers.get('origin');
  const expectedOrigin = process.env.BACKOFFICE_WEB_ORIGIN?.trim() || process.env.TOLL_WEB_ORIGIN?.trim() || req.nextUrl.origin;
  const allowedOrigins = (process.env.BACKOFFICE_WEB_ORIGINS ?? expectedOrigin).split(',').map(value => value.trim()).filter(Boolean);
  if (!['GET', 'HEAD'].includes(req.method) && (!origin || !allowedOrigins.includes(origin))) {
    return NextResponse.json({ message: 'Origine non autorisée' }, { status: 403 });
  }
  const backendPath = '/' + path.map(encodeURIComponent).join('/');
  const search = req.nextUrl.search ?? '';
  const url = `${BACKEND}${backendPath}${search}`;

  const headers: Record<string, string> = {};
  if (process.env.TOLL_DEMO_GATEWAY_SECRET) headers['x-toll-demo-gateway'] = process.env.TOLL_DEMO_GATEWAY_SECRET;
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const ct = req.headers.get('content-type');
  if (token) headers['authorization'] = `Bearer ${token}`;
  if (ct) headers['content-type'] = ct;

  const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await req.arrayBuffer();

  let res: Response;
  try {
    res = await fetch(url, {
    method: req.method,
    headers,
    body,
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(25_000),
    });
  } catch {
    return NextResponse.json({ message: 'API temporairement indisponible' }, { status: 502, headers: { 'cache-control': 'no-store' } });
  }

  const route = path.join('/');
  let sessionToken: string | undefined;
  let data: ArrayBuffer | string;
  if (res.ok && req.method === 'POST' && tokenResponses.has(route)) {
    const json = await res.json();
    if (typeof json.access_token === 'string') sessionToken = json.access_token;
    delete json.access_token;
    data = JSON.stringify(json);
  } else {
    data = await res.arrayBuffer();
  }
  const response = new NextResponse(data, {
    status: res.status,
    headers: {
      'content-type': res.headers.get('content-type') ?? 'application/json',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      ...(res.headers.get('content-disposition') ? { 'content-disposition': res.headers.get('content-disposition')! } : {}),
    },
  });
  const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production' || req.nextUrl.protocol === 'https:', sameSite: 'strict' as const, path: '/api/proxy' };
  if (sessionToken) response.cookies.set(SESSION_COOKIE, sessionToken, { ...cookieOptions, maxAge: 86400 });
  // A late 401 from an older request must not erase a newly logged-in or
  // rotated session. Explicit logout also clears an already-expired session.
  if ((route === 'admin-auth/logout' && (res.ok || res.status === 401)) || (route === 'admin-auth/reset-pin' && res.ok) ||
      (route === 'backoffice/admin/me/change-pin' && res.ok)) {
    response.cookies.set(SESSION_COOKIE, '', { ...cookieOptions, maxAge: 0 });
  }
  return response;
}

export const GET    = (req: NextRequest, ctx: RouteContext) => forward(req, ctx);
export const POST   = (req: NextRequest, ctx: RouteContext) => forward(req, ctx);
export const PATCH  = (req: NextRequest, ctx: RouteContext) => forward(req, ctx);
export const PUT    = (req: NextRequest, ctx: RouteContext) => forward(req, ctx);
export const DELETE = (req: NextRequest, ctx: RouteContext) => forward(req, ctx);
