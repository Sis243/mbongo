import { expect, test } from '@playwright/test';
import { createServer, type Server, type ServerResponse } from 'node:http';

test('a stale toll response preserves the rotated HttpOnly session', async ({ page }) => {
  const request = page.request;
  let token = 'a'.repeat(43);
  let stale = false;
  let release!: ServerResponse;
  let arrived!: () => void;
  const ready = new Promise<void>(resolve => { arrived = resolve; });
  const backend: Server = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    if (req.url === '/toll/auth/login') return res.end(JSON.stringify({ accessToken: token, mustChangePassword: true }));
    if (req.headers.authorization !== 'Bearer ' + token) { res.statusCode = 401; return res.end('{}'); }
    if (req.url === '/toll/auth/password') { token = 'b'.repeat(43); return res.end(JSON.stringify({ accessToken: token, mustChangePassword: false })); }
    if (req.url === '/toll/auth/me' && stale) { release = res; stale = false; arrived(); return; }
    if (req.url === '/toll/auth/logout') { token = ''; return res.end('{}'); }
    return res.end('{"ok":true}');
  });
  await new Promise<void>(resolve => backend.listen(3999, '127.0.0.1', resolve));
  try {
    const origin = 'http://127.0.0.1:3107';
    const post = (path: string, data = {}) => request.post('/api/peage/' + path, { headers: { origin }, data });
    const first = await post('auth/login');
    expect(first.ok()).toBe(true);
    expect(await first.json()).not.toHaveProperty('accessToken');
    const cookies = await page.context().cookies();
    expect(cookies.find(c => c.name === 'mbongo_toll_session')).toMatchObject({ httpOnly: true, path: '/api/peage', sameSite: 'Strict' });
    stale = true;
    const oldResponse = request.get('/api/peage/auth/me');
    await ready;
    expect((await post('auth/password')).ok()).toBe(true);
    release.writeHead(401); release.end('{}');
    expect((await oldResponse).status()).toBe(401);
    expect((await request.get('/api/peage/auth/me')).status()).toBe(200);
    expect((await post('auth/logout')).ok()).toBe(true);
    expect((await request.get('/api/peage/auth/me')).status()).toBe(401);
  } finally {
    release?.end();
    await new Promise<void>((resolve, reject) => backend.close(error => error ? reject(error) : resolve()));
  }
});
