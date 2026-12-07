import { expect, test, type Page } from '@playwright/test';

const dashboard = {
  summary: { totalBalance: 124850000, totalUsers: 1248 }, weeklyActivity: [18, 32, 27, 46, 39, 61, 53, 72],
  channels: [{ id: 'channel-test', name: 'CinetPay', mode: 'sandbox', health: 'healthy', enabled: true }],
  merchant: { summary: { merchants: 42, terminals: 56 }, receipts: [
    { id: 'receipt-test-1', merchant: 'Marché de la Gombe', method: 'QR', amount: 18500, currency: 'CDF', status: 'SUCCESS', createdAt: '2026-11-05T09:00:00Z' },
    { id: 'receipt-test-2', merchant: 'Librairie du Fleuve', method: 'WALLET', amount: 12.5, currency: 'USD', status: 'PENDING', createdAt: '2026-11-05T08:00:00Z' },
  ] },
};

async function isolate(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('mbongo_admin_token', 'local-test-token');
    localStorage.setItem('mbongo_admin_theme', 'light');
    localStorage.setItem('mbongo_admin_profile', JSON.stringify({ name: 'Équipe opérations' }));
  });
  // The browser must never talk to production in these tests.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1' && url.protocol !== 'data:') return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    const path = url.pathname.replace('/api/proxy', '');
    const body = path === '/backoffice/dashboard' ? dashboard : path === '/backoffice/agents' ? { summary: { activeAgents: 18, registeredAgents: 23 } } : path === '/admin-auth/me' ? { id: 'admin-test', totpEnabled: false } : {};
    return route.fulfill({ json: body });
  });
}

test('dashboard: real response rendering, themes, responsive navigation and error recovery', async ({ page }) => {
  await isolate(page);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Suivi des opérations' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Marché de la Gombe' })).toBeVisible();
  await expect(page.getByText('+2,4%')).toHaveCount(0);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--primary').trim().toLowerCase())).toBe('#174b7e');
  await page.screenshot({ path: 'test-results/admin-dashboard-light.png', fullPage: true });
  await page.getByRole('button', { name: 'Nuit', exact: true }).click();
  await expect(page.locator('html')).toHaveClass('dark');
  await page.screenshot({ path: 'test-results/admin-dashboard-dark.png', fullPage: true });
  await page.getByRole('button', { name: 'Jour', exact: true }).click();
  await page.route('**/api/proxy/backoffice/dashboard', route => route.fulfill({ status: 503, json: { message: 'Service temporairement indisponible' } }));
  await page.getByRole('button', { name: 'Actualiser', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toContainText('Service temporairement indisponible');
  await expect(page.getByRole('cell', { name: 'Marché de la Gombe' })).toBeVisible();
  await page.unroute('**/api/proxy/backoffice/dashboard');
  await page.getByRole('button', { name: 'Actualiser', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Ouvrir le menu' }).click();
  await expect(page.getByRole('textbox', { name: 'Rechercher un module' }).last()).toBeVisible();
  await page.getByRole('textbox', { name: 'Rechercher un module' }).last().fill('KYC');
  await expect(page.getByRole('link', { name: 'KYC', exact: true }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Fermer le menu' }).last().click();
  await page.screenshot({ path: 'test-results/admin-dashboard-mobile.png', fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('login sends the authenticator code with the PIN', async ({ page }) => {
  await page.route('**/api/proxy/admin-auth/login', async route => {
    const body = route.request().postDataJSON();
    expect(body).toEqual({ phone: '0990000000', pin: '9876', totpCode: '123456' });
    return route.fulfill({ status: 401, json: { message: 'Code 2FA invalide ou expiré' } });
  });
  await page.goto('/');
  await page.getByText('Téléphone admin', { exact: true }).locator('..').getByRole('textbox').fill('0990000000');
  await page.getByText('Mot de passe ou ancien PIN', { exact: true }).locator('..').locator('input').fill('9876');
  await page.getByPlaceholder('6 chiffres, si la 2FA est activée').fill('123456');
  await page.getByRole('button', { name: /connecter/i }).click();
  await expect(page.getByText('Code 2FA invalide ou expiré', { exact: true })).toBeVisible();
});

test('2FA: backend verification is required before activation and PIN before deactivation', async ({ page }) => {
  await isolate(page);
  let confirmed = false;
  await page.route('**/api/proxy/admin-auth/totp/*', async route => {
    const action = route.request().url().split('/').at(-1);
    const body = route.request().postDataJSON();
    if (action === 'setup') return route.fulfill({ json: { secret: 'LOCALTESTSECRET', qrCodeUrl: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"/>' } });
    if (action === 'confirm' && body.token !== '123456') return route.fulfill({ status: 400, json: { message: 'Code invalide' } });
    if (action === 'confirm') confirmed = true;
    if (action === 'disable' && (body.pin !== '9876' || body.token !== '123456')) return route.fulfill({ status: 401, json: { message: 'PIN incorrect' } });
    return route.fulfill({ json: { success: true } });
  });
  await page.goto('/two-factor');
  await page.getByRole('button', { name: 'Configurer la 2FA' }).click();
  await page.getByLabel('2. Code à six chiffres').fill('000000');
  await page.getByRole('button', { name: 'Vérifier et activer' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toContainText('Code invalide');
  expect(confirmed).toBe(false);
  await page.getByLabel('2. Code à six chiffres').fill('123456');
  await page.getByRole('button', { name: 'Vérifier et activer' }).click();
  await expect(page.getByRole('status')).toContainText('activée');
  expect(confirmed).toBe(true);
  await page.getByLabel('Code de votre application pour désactiver la 2FA').fill('123456');
  await page.getByLabel('Votre mot de passe ou ancien PIN pour désactiver la 2FA').fill('0000');
  await page.getByRole('button', { name: 'Désactiver la 2FA' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toContainText('PIN incorrect');
  await page.getByLabel('Votre mot de passe ou ancien PIN pour désactiver la 2FA').fill('9876');
  await page.getByRole('button', { name: 'Désactiver la 2FA' }).click();
  await expect(page.getByRole('button', { name: 'Configurer la 2FA' })).toBeVisible();
});
