import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
  if (process.env.TOLL_DEMO_WEB_ONLY === 'true') {
    const p = request.nextUrl.pathname;
    if (p !== '/' && !p.startsWith('/peage') && !p.startsWith('/api/') && p !== '/toll-admin' && !p.startsWith('/_next/') && !/\.[a-z0-9]+$/i.test(p)) {
      return NextResponse.redirect(new URL('/toll-admin', request.url));
    }
  }
  const response = NextResponse.next();

  if (!request.cookies.get('mbongo_csrf')) {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    const token = Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
    response.cookies.set('mbongo_csrf', token, {
      httpOnly: false, // must be readable by JS to include in headers
      sameSite: 'strict',
      path: '/',
      secure: process.env.NODE_ENV === 'production',
    });
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|mbongo_logo.png).*)'],
};
