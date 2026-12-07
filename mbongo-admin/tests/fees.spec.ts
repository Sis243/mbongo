import { expect, test } from '@playwright/test';

const rule = (id: string, title: string, percentFee: number) => ({ id, title, percentFee, fixedFee: 0, minAmount: 0, maxAmount: 1000000,
  dailyLimit: 0, monthlyLimit: 0, agentFixedCommission: 0, agentPercentCommission: 0, currency: 'CDF', isActive: true });

test('community tariffs, currency totals and saved rates use API values', async ({ page }) => {
  const fees = [rule('tontine', 'Commission tontine', 0.5), rule('money-request', 'Frais demandes', 1), rule('payment-link', 'Liens de paiement', 2)];
  const writes: unknown[] = [];
  await page.route('**/api/proxy/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/admin-auth/me')) return route.fulfill({ json: { id: 'qa', roles: ['SUPER_ADMIN'] } });
    if (path.endsWith('/backoffice/fees')) return route.fulfill({ json: {
      fees, coverage: fees.map(fee => ({ id: fee.id, operation: fee.title, applied: fee.id !== 'payment-link', agentCommission: false,
        configured: true, isActive: true, detail: 'Tarif de la réponse API.' })),
      collectedFees: [{ currency: 'CDF', _sum: { fee: 30 }, _count: 1 }, { currency: 'USD', _sum: { fee: 0.5 }, _count: 1 }],
    } });
    if (path.endsWith('/backoffice/fees/money-request') && route.request().method() === 'PATCH') {
      const body = route.request().postDataJSON(); writes.push(body);
      return route.fulfill({ json: { updated: { ...fees[1], ...body } } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/fees');
  await expect(page.getByText('30 CDF', { exact: true })).toBeVisible();
  await expect(page.getByText('0,5 USD', { exact: true })).toBeVisible();
  const form = page.getByRole('form', { name: 'Frais demandes' });
  await expect(form.getByLabel('Frais en pourcentage (%)', { exact: true })).toHaveValue('1');
  await form.getByLabel('Frais en pourcentage (%)', { exact: true }).fill('0.75');
  await form.getByRole('button', { name: 'Enregistrer le tarif' }).click();
  await expect(form.getByRole('status')).toHaveText('Tarif enregistré.');
  expect(writes).toEqual([{ fixedFee: 0, percentFee: 0.75, isActive: true }]);
  await form.getByLabel('Nouvelles opérations autorisées').uncheck();
  await form.getByRole('button', { name: 'Enregistrer le tarif' }).click();
  await expect(page.getByRole('row').filter({ hasText: 'Frais demandes' })).toContainText('Désactivé');
  await expect(page.getByRole('form', { name: 'Liens de paiement' }).getByRole('button', { name: 'Enregistrer le tarif' })).toBeDisabled();
  await page.screenshot({ path: 'test-results/community-fees.png', fullPage: true });
});

test('API failure shows no invented tariffs and a save failure is visible', async ({ page }) => {
  let unavailable = true;
  await page.route('**/api/proxy/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/admin-auth/me')) return route.fulfill({ json: { id: 'qa', roles: ['SUPER_ADMIN'] } });
    if (path.endsWith('/backoffice/fees')) return unavailable
      ? route.fulfill({ status: 503, json: { message: 'Tarification indisponible QA' } })
      : route.fulfill({ json: { fees: [rule('tontine', 'Commission tontine', 0.5)] } });
    return route.fulfill({ status: 403, json: { message: 'Permission de modification refusée' } });
  });
  await page.goto('/fees');
  await expect(page.getByRole('alert').filter({ hasText: 'Tarification indisponible QA' })).toBeVisible();
  await expect(page.getByRole('form')).toHaveCount(0);
  unavailable = false;
  await page.getByRole('button', { name: 'Réessayer', exact: true }).click();
  const form = page.getByRole('form', { name: 'Commission tontine' });
  await form.getByRole('button', { name: 'Enregistrer le tarif' }).click();
  await expect(form.getByRole('alert')).toContainText('Permission de modification refusée');
  await expect(form.getByText('Tarif enregistré.')).toHaveCount(0);
});

test('cash fees and agent commissions remain separately configurable in CDF', async ({ page }) => {
  const fee = { ...rule('withdrawal', 'Retrait espèces', 1), fixedFee: 10, agentPercentCommission: 0.5 };
  const writes: unknown[] = [];
  await page.route('**/api/proxy/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/admin-auth/me')) return route.fulfill({ json: { id: 'qa', roles: ['SUPER_ADMIN'] } });
    if (path.endsWith('/backoffice/fees')) return route.fulfill({ json: {
      fees: [fee], coverage: [{ id: fee.id, operation: fee.title, applied: true, agentCommission: true, configured: true, isActive: true, detail: 'Tarif figé lors de la création du code.' }],
    } });
    if (path.endsWith('/backoffice/fees/withdrawal')) {
      const body = route.request().postDataJSON(); writes.push(body);
      return route.fulfill({ json: { updated: { ...fee, ...body } } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/fees');
  const form = page.getByRole('form', { name: fee.title });
  await expect(form.getByLabel('Commission agent (%)', { exact: true })).toHaveValue('0.5');
  await form.getByLabel('Frais fixes (CDF)', { exact: true }).fill('15');
  await form.getByLabel('Commission fixe agent (CDF)', { exact: true }).fill('5');
  await form.getByLabel('Commission agent (%)', { exact: true }).fill('0.25');
  await form.getByRole('button', { name: 'Enregistrer le tarif' }).click();
  await expect(form.getByRole('status')).toHaveText('Tarif enregistré.');
  expect(writes).toEqual([{ fixedFee: 15, percentFee: 1, agentFixedCommission: 5, agentPercentCommission: 0.25, isActive: true }]);
  await expect(form.getByText(/comptabilisée en CDF/)).toBeVisible();
});
