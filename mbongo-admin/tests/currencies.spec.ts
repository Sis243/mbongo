import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const fixtures = () => [
  { id: 'a', name: 'Client A', phone: '+243100000001', status: 'ACTIVE', wallet: { id: 'wa', balance: 125000, usdBalance: 42.5 } },
  { id: 'b', name: 'Client B', phone: '+243100000002', status: 'ACTIVE', wallet: { id: 'wb', balance: 0, usdBalance: 15 } },
  { id: 'c', name: 'Client C', phone: '+243100000003', status: 'ACTIVE', wallet: { id: 'wc', balance: 8000, usdBalance: 0 } },
];

async function isolate(page: Page) {
  const users = fixtures();
  await page.addInitScript(() => { localStorage.setItem('mbongo_admin_token', 'fictitious'); localStorage.setItem('mbongo_admin_theme', 'light'); });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    const path = url.pathname.replace('/api/proxy', '');
    let body: unknown = {};
    if (path === '/admin-auth/me') body = { id: 'admin-test', totpEnabled: false };
    if (path === '/backoffice/users') body = users;
    if (path === '/backoffice/agents') body = { summary: { activeAgents: 0, registeredAgents: 0 } };
    if (path === '/backoffice/dashboard') body = { summary: { totalBalanceCDF: 133000, totalBalanceUSD: 57.5, totalUsers: 3 }, merchant: { summary: { merchants: 0, terminals: 0 }, receipts: [] }, channels: [], weeklyActivity: [] };
    if (path === '/backoffice/users/a/transactions') body = [
      { id: 'cdf-tx', type: 'TRANSFER', status: 'SUCCESS', amount: 2500, currency: 'CDF', createdAt: new Date().toISOString() },
      { id: 'usd-tx', type: 'TRANSFER', status: 'SUCCESS', amount: 2.5, currency: 'USD', createdAt: new Date().toISOString() },
    ];
    return route.fulfill({ json: body });
  });
  return users;
}

test('dashboard shows separate actual CDF and USD totals in both themes', async ({ page }) => {
  await isolate(page); await page.goto('/dashboard');
  const cdf = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Avoirs utilisateurs · CDF', exact: true }) });
  const usd = page.locator('article').filter({ has: page.getByRole('heading', { name: 'Avoirs utilisateurs · USD', exact: true }) });
  await expect(cdf).toContainText(/133\s*000,00 CDF/); await expect(usd).toContainText('57,50 USD');
  await page.screenshot({ path: 'test-results/currencies-admin-dashboard-light.png', fullPage: true });
  await page.getByRole('button', { name: 'Nuit', exact: true }).click();
  await page.screenshot({ path: 'test-results/currencies-admin-dashboard-dark.png', fullPage: true });
  await page.route('**/api/proxy/backoffice/dashboard', route => route.fulfill({ json: { summary: { totalBalanceCDF: 0 } } }));
  await page.getByRole('button', { name: 'Actualiser', exact: true }).click();
  await expect(usd).toContainText('—'); await expect(usd).not.toContainText('0,00 USD');
});

test('user columns, detail, history currency filter and CSV keep the three account fixtures distinct', async ({ page }) => {
  await isolate(page); await page.goto('/users');
  const row = (name: string) => page.getByRole('row').filter({ hasText: name });
  await expect(row('Client A').getByRole('cell').nth(4)).toContainText(/125\s*000,00 CDF/);
  await expect(row('Client A').getByRole('cell').nth(5)).toHaveText('42,50 USD');
  await expect(row('Client B').getByRole('cell').nth(4)).toHaveText('0,00 CDF');
  await expect(row('Client B').getByRole('cell').nth(5)).toHaveText('15,00 USD');
  await expect(row('Client C').getByRole('cell').nth(5)).toHaveText('0,00 USD');
  await page.screenshot({ path: 'test-results/currencies-admin-users-light.png', fullPage: true });
  await page.getByRole('button', { name: 'Nuit', exact: true }).click();
  await page.screenshot({ path: 'test-results/currencies-admin-users-dark.png', fullPage: true });
  await row('Client A').getByRole('button', { name: 'Fiche', exact: true }).click();
  const detail = page.getByRole('dialog', { name: 'Fiche utilisateur' });
  await expect(detail).toContainText('42,50 USD');
  await expect(detail).toContainText('2,50 USD');
  await detail.getByLabel('Devise de l’historique').selectOption('USD');
  await expect(detail).not.toContainText(/2\s*500 CDF/);
  await page.screenshot({ path: 'test-results/currencies-admin-user-detail-dark.png', fullPage: true });
  await detail.getByRole('button', { name: 'Fermer la fiche utilisateur' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter CSV', exact: true }).click();
  const file = await download; const path = await file.path();
  const csv = await readFile(path!, 'utf8');
  expect(csv).toContain('"Solde CDF";"Solde USD"');
  expect(csv).toContain('"125000";"42.5"');
  expect(csv).toContain('"0";"15"');
});

test('an uncertain USD credit retries the same key without replacing CDF, then displays both pockets', async ({ page }) => {
  const users = await isolate(page);
  const keys: string[] = [];
  await page.route('**/api/proxy/backoffice/wallets/a/credit', async route => {
    const body = route.request().postDataJSON();
    expect(body.currency).toBe('USD'); keys.push(body.idempotencyKey);
    if (keys.length === 1) { users[0].wallet.usdBalance += body.amount; return route.fulfill({ status: 503, json: { message: 'Réseau incertain' } }); }
    return route.fulfill({ json: { wallet: users[0].wallet, replayed: true } });
  });
  await page.goto('/users');
  await page.getByRole('row').filter({ hasText: 'Client A' }).getByRole('button', { name: '+ Crédit', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Créditer le wallet' });
  await modal.getByLabel('Montant du crédit').fill('10');
  await modal.getByLabel('Devise du crédit').selectOption('USD');
  await modal.getByLabel('Motif du crédit').fill('Fixture isolée');
  await modal.getByRole('button', { name: 'Créditer USD', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('Réseau incertain');
  await modal.getByRole('button', { name: 'Créditer USD', exact: true }).click();
  await expect(modal).not.toBeVisible();
  const row = page.getByRole('row').filter({ hasText: 'Client A' });
  await expect(row.getByRole('cell').nth(4)).toContainText(/125\s*000,00 CDF/);
  await expect(row.getByRole('cell').nth(5)).toHaveText('52,50 USD');
  expect(keys[0]).toBeTruthy(); expect(keys).toEqual([keys[0], keys[0]]);
});

test('missing balances and API errors are unavailable, never a fabricated zero or empty success', async ({ page }) => {
  await isolate(page);
  let fail = true;
  await page.route('**/api/proxy/backoffice/users', route => fail ? route.fulfill({ status: 503, json: { message: 'API indisponible' } }) : route.fulfill({ json: [{ id: 'unknown', name: 'Sans solde', phone: '+243100000004', wallet: { id: 'wu', balance: 8000 } }] }));
  await page.goto('/users'); await expect(page.getByRole('alert').filter({ hasText: 'API indisponible' })).toBeVisible();
  await expect(page.getByText('Aucun utilisateur à afficher.')).toHaveCount(0);
  fail = false; await page.getByRole('button', { name: 'Actualiser', exact: true }).click();
  const row = page.getByRole('row').filter({ hasText: 'Sans solde' });
  await expect(row.getByRole('cell').nth(5)).toHaveText('—');
  await expect(page.getByText('0,00 USD', { exact: true })).toHaveCount(0);
});


test('ledger and reconciliation filters and exports preserve denominations', async ({ page }) => {
  await isolate(page);
  const createdAt = new Date().toISOString();
  const ledger = [
    { id: 'cdf-entry', entryType: 'TRANSFER', direction: 'CREDIT', amount: 125000, currency: 'CDF', balanceBefore: 0, balanceAfter: 125000, createdAt, transaction: { reference: 'cdf-entry', status: 'SUCCESS' } },
    { id: 'usd-entry', entryType: 'TRANSFER', direction: 'CREDIT', amount: 42.5, currency: 'USD', balanceBefore: 0, balanceAfter: 42.5, createdAt, transaction: { reference: 'usd-entry', status: 'SUCCESS' } },
    { id: 'unknown-entry', entryType: 'EXCHANGE', direction: 'DEBIT', amount: 7, currency: null, balanceBefore: 20, balanceAfter: 13, createdAt, transaction: { reference: 'unknown-entry', status: 'SUCCESS' } },
  ];
  await page.route('**/api/proxy/backoffice/ledger?*', route => route.fulfill({ json: { data: ledger, total: 3, totalPages: 1, page: 1 } }));
  await page.goto('/money-logs');
  await expect(page.getByRole('row').filter({ hasText: 'usd-entry' })).toContainText('42,50 USD');
  await expect(page.getByRole('row').filter({ hasText: 'unknown-entry' })).toContainText('Devise inconnue');
  await page.getByLabel('Devise (page)').selectOption('USD');
  await expect(page.getByRole('row').filter({ hasText: 'cdf-entry' })).toHaveCount(0);
  let downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter la page CSV' }).click();
  let csv = await readFile((await (await downloadPromise).path())!, 'utf8');
  expect(csv).toContain('"42.5";"USD"'); expect(csv).not.toContain('cdf-entry');

  await page.route('**/api/proxy/backoffice/transactions?*', route => route.fulfill({ json: [
    { id: 'cdf-tx', type: 'TRANSFER', status: 'SUCCESS', amount: 125000, fee: 100, currency: 'CDF', createdAt },
    { id: 'usd-tx', type: 'TRANSFER', status: 'SUCCESS', amount: 42.5, fee: 0.5, currency: 'USD', createdAt },
    { id: 'pending-tx', type: 'TRANSFER', status: 'PENDING', amount: 900, fee: 9, currency: 'USD', createdAt },
  ] }));
  await page.goto('/reconciliation');
  await expect(page.getByText('Volume réglé USD').locator('..')).toContainText('42,50 USD');
  await expect(page.getByText('Volume réglé CDF').locator('..')).toContainText(/125.000,00 CDF/);
  await page.getByLabel('Devise', { exact: true }).selectOption('USD');
  downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: /Exporter CSV/ }).click();
  csv = await readFile((await (await downloadPromise).path())!, 'utf8');
  expect(csv).toContain('usd-tx'); expect(csv).toContain('pending-tx'); expect(csv).not.toContain('cdf-tx');
});


test('analytics and transfer history never label USD as CDF or sum the two units', async ({ page }) => {
  await isolate(page);
  const createdAt = new Date().toISOString();
  const rows = [
    { id: 'cdf-tx', type: 'TRANSFER', status: 'SUCCESS', amount: 125000, currency: 'CDF', createdAt },
    { id: 'usd-tx', type: 'TRANSFER', status: 'SUCCESS', amount: 42.5, currency: 'USD', createdAt },
    { id: 'pending-tx', type: 'TRANSFER', status: 'PENDING', amount: 900, currency: 'USD', createdAt },
  ];
  await page.route('**/api/proxy/backoffice/transactions*', route => route.fulfill({ json: rows }));
  await page.route('**/api/proxy/backoffice/merchant/accounts', route => route.fulfill({ json: { merchants: [] } }));
  await page.goto('/analytics');
  const volume = page.getByText('Volume (succès)', { exact: true }).locator('..').locator('..');
  await expect(volume).toContainText(/125.000,00 CDF/);
  await page.getByLabel('Devise des analyses').selectOption('USD');
  await expect(volume).toContainText('42,50 USD'); await expect(volume).not.toContainText('942,50');
  await page.goto('/transfers');
  await expect(page.getByText('Volume réglé USD', { exact: true }).locator('..')).toContainText('42,50 USD');
  await expect(page.getByText('Volume réglé CDF', { exact: true }).locator('..')).toContainText(/125.000,00 CDF/);
  await page.getByLabel('Devise des transactions').selectOption('USD');
  await expect(page.getByRole('row').filter({ hasText: '42,50 USD' })).toHaveCount(1);
  await expect(page.getByRole('row').filter({ hasText: /125.000,00 CDF/ })).toHaveCount(0);
});
