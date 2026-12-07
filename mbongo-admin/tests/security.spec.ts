import { test, expect } from '@playwright/test';

test('refuses cross-origin writes before reaching the backend', async ({ request }) => {
  const response = await request.post('/api/proxy/admin-auth/login', {
    headers: { origin: 'https://untrusted.example.test' }, data: { phone: '+243000000000', pin: '0000' },
  });
  expect(response.status()).toBe(403);
  expect(await response.json()).toEqual({ message: 'Origine non autorisée' });
});

test('refuses encoded path separators before forwarding credentials', async ({ request }) => {
  const response = await request.get('/api/proxy/backoffice%2Fusers', { headers: { authorization: 'Bearer fictitious' } });
  expect(response.status()).toBe(400);
});

test('serves anti-framing and MIME headers', async ({ request }) => {
  const response = await request.get('/');
  expect(response.headers()['x-frame-options']).toBe('DENY');
  expect(response.headers()['x-content-type-options']).toBe('nosniff');
  expect(response.headers()['referrer-policy']).toBe('no-referrer');
});
