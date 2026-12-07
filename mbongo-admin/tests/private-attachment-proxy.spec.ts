import { expect, test } from '@playwright/test';
import { createServer, type Server } from 'node:http';

test('private attachment crosses the actual Next proxy without binary corruption', async ({ request }) => {
  const bytes = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37, 0x0a, 0, 255, 128, 195, 40, 254]);
  let backend: Server;
  await new Promise<void>(resolve => {
    backend = createServer((req, res) => {
      if (req.url !== '/backoffice/business-applications/documents/local-fixture' || req.headers.authorization !== 'Bearer local-fixture') {
        res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"statusCode":401}'); return;
      }
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="piece.pdf"' }); res.end(bytes);
    }).listen(3999, '127.0.0.1', resolve);
  });
  try {
    const response = await request.get('/api/proxy/backoffice/business-applications/documents/local-fixture', { headers: { Cookie: 'mbongo_admin_session=local-fixture' } });
    expect(response.status()).toBe(200);
    expect(await response.body()).toEqual(bytes);
    expect(response.headers()['content-type']).toBe('application/octet-stream');
    expect(response.headers()['content-disposition']).toBe('attachment; filename="piece.pdf"');
    expect(response.headers()['cache-control']).toBe('no-store');
    expect(response.headers()['x-content-type-options']).toBe('nosniff');
    const forbidden = await request.get('/api/proxy/backoffice/business-applications/documents/local-fixture');
    expect(forbidden.status()).toBe(401);
  } finally {
    await new Promise<void>((resolve, reject) => backend!.close(error => error ? reject(error) : resolve()));
  }
});

test('multipart upload preserves every binary byte through the Next proxy', async ({ request }) => {
  const boundary = 'fixture-boundary';
  const bytes = Buffer.from([0, 255, 128, 195, 40, 254, 13, 10]);
  const body = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="piece.pdf"\r\nContent-Type: application/pdf\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]);
  let received = Buffer.alloc(0);
  const backend = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', chunk => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      received = Buffer.concat(chunks);
      if (req.headers.authorization !== 'Bearer local-fixture') { res.writeHead(401); res.end(); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"id":"fixture-document"}');
    });
  });
  await new Promise<void>(resolve => backend.listen(3999, '127.0.0.1', resolve));
  try {
    const response = await request.post('/api/proxy/backoffice/business-applications/fixture/documents/identity', { data: body, headers: { Cookie: 'mbongo_admin_session=local-fixture', Origin: 'http://127.0.0.1:3107', 'Content-Type': `multipart/form-data; boundary=${boundary}` } });
    expect(response.status()).toBe(200);
    expect(received).toEqual(body);
  } finally { await new Promise<void>((resolve, reject) => backend.close(error => error ? reject(error) : resolve())); }
});
