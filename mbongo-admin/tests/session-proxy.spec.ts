import { expect, test } from '@playwright/test';
import { createServer, type Server, type ServerResponse } from 'node:http';

test('the real proxy keeps tokens HttpOnly, rotates 2FA and revokes logout', async ({ page, request }) => {
  let active = 'fixture-session-one';
  let authenticatedReads = 0;
  let backend!: Server;
  let releaseStale!: ServerResponse;
  let staleArrived!: () => void;
  const staleReady = new Promise<void>(resolve => { staleArrived = resolve; });
  await new Promise<void>(resolve => {
    backend = createServer((req, res) => {
      res.setHeader('content-type', 'application/json');
      if (req.url === '/admin-auth/login') return res.end(JSON.stringify({ access_token: active, admin: { phone: '0990000000', roles: ['SUPPORT'] } }));
      if (req.headers.authorization !== `Bearer ${active}` || !active) { res.statusCode = 401; return res.end('{"message":"Session invalide"}'); }
      if (req.url === '/backoffice/stale') { releaseStale = res; staleArrived(); return; }
      if (req.url === '/admin-auth/totp/confirm') { active = 'fixture-session-two'; return res.end(JSON.stringify({ success: true, access_token: active })); }
      if (req.url === '/admin-auth/logout') { active = ''; return res.end('{"success":true}'); }
      authenticatedReads++;
      return res.end('{"phone":"0990000000","roles":["SUPPORT"]}');
    }).listen(3999, '127.0.0.1', resolve);
  });
  try {
    await page.goto('/');
    const result = await page.evaluate(async () => {
      const res = await fetch('/api/proxy/admin-auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '0990000000', pin: 'fake-password' }) });
      return { status: res.status, json: await res.json(), cookie: document.cookie, localToken: localStorage.getItem('mbongo_admin_token') };
    });
    expect(result.status).toBe(200);
    expect(result.json.access_token).toBeUndefined();
    expect(result.cookie).not.toContain('fixture-session-one');
    expect(result.localToken).toBeNull();
    const session = (await page.context().cookies('http://127.0.0.1:3107/api/proxy')).find(c => c.name === 'mbongo_admin_session')!;
    expect(session.httpOnly).toBe(true); expect(session.sameSite).toBe('Strict'); expect(session.path).toBe('/api/proxy');
    expect(await page.evaluate(async () => (await fetch('/api/proxy/admin-auth/me')).status)).toBe(200);
    await page.evaluate(() => {
      (window as unknown as { staleSessionCheck: Promise<number> }).staleSessionCheck = fetch('/api/proxy/backoffice/stale').then(r => r.status);
    });
    await staleReady;
    const rotated = await page.evaluate(async () => (await fetch('/api/proxy/admin-auth/totp/confirm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"token":"123456"}' })).json());
    expect(rotated).toEqual({ success: true });
    releaseStale.statusCode = 401; releaseStale.end('{"message":"Ancienne session expirée"}');
    expect(await page.evaluate(() => (window as unknown as { staleSessionCheck: Promise<number> }).staleSessionCheck)).toBe(401);
    expect((await page.context().cookies('http://127.0.0.1:3107/api/proxy')).find(c => c.name === 'mbongo_admin_session')!.value).toBe('fixture-session-two');
    expect(await page.evaluate(async () => (await fetch('/api/proxy/admin-auth/logout', { method: 'POST' })).status)).toBe(200);
    expect((await page.context().cookies()).filter(c => c.name === 'mbongo_admin_session')).toEqual([]);
    expect(await page.evaluate(async () => (await fetch('/api/proxy/admin-auth/me')).status)).toBe(401);
    expect(authenticatedReads).toBeGreaterThan(0);
    // Browser-supplied bearer tokens are not an alternative to the cookie.
    expect((await request.get('/api/proxy/admin-auth/me', { headers: { authorization: 'Bearer fixture-session-two' } })).status()).toBe(401);
    expect((await request.post('/api/proxy/admin-auth/login', { data: {} })).status()).toBe(403);
  } finally { await new Promise<void>((resolve, reject) => backend.close(error => error ? reject(error) : resolve())); }
});
