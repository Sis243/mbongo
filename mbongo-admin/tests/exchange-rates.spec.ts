import { expect, test } from '@playwright/test';

test('reference, customer purchase and customer sale remain separate and save together', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mbongo_admin_token', 'fictitious'));
  let writes = 0;
  const rates = { referenceRate: 2250, buyRate: 2300, sellRate: 2250 };
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    if (url.pathname.endsWith('/exchange-rates/configuration')) {
      if (route.request().method() === 'PUT') { writes++; expect(route.request().postDataJSON()).toEqual(rates); }
      return route.fulfill({ json: rates });
    }
    if (url.pathname.endsWith('/backoffice/exchange-rates')) return route.fulfill({ json: [{ id: 'CDF', from: 'USD', to: 'CDF', rate: 2250, label: '1 USD = 2250 CDF', enabled: true, updatedAt: '2026-11-16' }] });
    return route.fulfill({ json: { id: 'fixture', permissions: ['MANAGE_SETTINGS'] } });
  });
  await page.goto('/exchange-rates');
  await expect(page.getByLabel('Référence indicative')).toHaveValue('2250');
  await expect(page.getByLabel('Le client achète 1 USD')).toHaveValue('2300');
  await expect(page.getByLabel('Le client vend 1 USD')).toHaveValue('2250');
  await page.getByLabel('Le client achète 1 USD').fill('2200');
  await page.getByRole('button', { name: 'Enregistrer les trois taux' }).click();
  await expect(page.getByRole('status')).toContainText('supérieur ou égal');
  expect(writes).toBe(0);
  await page.getByLabel('Le client achète 1 USD').fill('2300');
  await page.getByRole('button', { name: 'Enregistrer les trois taux' }).click();
  await expect(page.getByRole('status')).toContainText('ont été enregistrés');
  expect(writes).toBe(1);
  await page.screenshot({ path: 'test-results/exchange-rates-separated.png', fullPage: true });
});

test('an unconfigured platform allows manual initialization without default rates', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mbongo_admin_token', 'fictitious'));
  let saved = false;
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    if (url.pathname.endsWith('/exchange-rates/configuration')) {
      if (route.request().method() === 'PUT') {
        expect(route.request().postDataJSON()).toEqual({ referenceRate: 2260, buyRate: 2400, sellRate: 2200 }); saved = true;
        return route.fulfill({ json: { referenceRate: 2260, buyRate: 2400, sellRate: 2200 } });
      }
      return route.fulfill({ body: 'null', contentType: 'application/json' });
    }
    if (url.pathname.endsWith('/backoffice/exchange-rates')) return route.fulfill({ json: [] });
    return route.fulfill({ json: { id: 'fixture', permissions: ['MANAGE_SETTINGS'] } });
  });
  await page.goto('/exchange-rates');
  await expect(page.getByLabel('Référence indicative')).toHaveValue('');
  await expect(page.getByLabel('Le client achète 1 USD')).toHaveValue('');
  await expect(page.getByLabel('Le client vend 1 USD')).toHaveValue('');
  await page.getByLabel('Référence indicative').fill('2260');
  await page.getByLabel('Le client achète 1 USD').fill('2400');
  await page.getByLabel('Le client vend 1 USD').fill('2200');
  await page.getByRole('button', { name: 'Enregistrer les trois taux' }).click();
  await expect(page.getByRole('status')).toContainText('ont été enregistrés');
  expect(saved).toBe(true);
});
