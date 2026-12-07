import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page, failure = false) {
  const changes: unknown[] = [];
  let authenticated = true;
  await page.context().addCookies([{ name: 'mbongo_admin_session', value: 'fictitious-staff-session', domain: '127.0.0.1', path: '/api/proxy', httpOnly: true, sameSite: 'Strict' }]);
  const origin = new URL(process.env.PIN_QA_BASE_URL ?? 'http://127.0.0.1:3107').origin;
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('pin-test-initialized')) {
      localStorage.setItem('mbongo_admin_profile', JSON.stringify({ id: 'staff', roles: ['SUPPORT'] }));
      sessionStorage.setItem('pin-test-initialized', '1');
    }
  });
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    if (url.pathname.endsWith('/admin-auth/me')) return authenticated
      ? route.fulfill({ json: { id: 'staff', roles: ['SUPPORT'], permissions: ['VIEW_DASHBOARD'] } })
      : route.fulfill({ status: 401, json: { message: 'Session révoquée' } });
    if (url.pathname.endsWith('/backoffice/admin/me/change-pin')) {
      changes.push(route.request().postDataJSON());
      if (!failure) authenticated = false;
      return failure
        ? route.fulfill({ status: 400, json: { message: 'PIN actuel incorrect' } })
        : route.fulfill({ json: { changed: true, reauthenticationRequired: true } });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto('/password');
  return changes;
}

test('a staff admin can change a four-digit initial PIN and must reconnect', async ({ page }) => {
  const changes = await setup(page);
  await page.getByLabel('Mot de passe actuel ou ancien PIN', { exact: true }).fill('1234');
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('Chosen-8');
  await page.getByLabel('Confirmer le nouveau mot de passe', { exact: true }).fill('Chosen-8');
  await page.getByRole('button', { name: 'Modifier le mot de passe', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Mot de passe modifié');
  await page.screenshot({ path: 'test-results/admin-pin-success.png', fullPage: true });
  expect(changes).toEqual([{ currentPin: '1234', newPin: 'Chosen-8' }]);
  expect(await page.evaluate(() => localStorage.getItem('mbongo_admin_token'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('mbongo_admin_profile'))).toBeNull();
  await page.getByRole('button', { name: 'Se reconnecter', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Connexion backoffice' })).toBeVisible();
});

test('password recovery accepts exactly eight characters in both fields', async ({ page }) => {
  const resets: unknown[] = [];
  await page.route('**/api/proxy/admin-auth/reset-pin', route => {
    resets.push(route.request().postDataJSON());
    return route.fulfill({ json: { success: true } });
  });
  await page.goto('/reset-pin?token=local-qa-token');
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('Chosen-8');
  await page.getByLabel('Confirmer le mot de passe', { exact: true }).fill('Chosen-8');
  await page.getByRole('button', { name: 'Enregistrer le nouveau mot de passe', exact: true }).click();
  await expect.poll(() => resets.length).toBe(1);
  expect(resets).toEqual([{ token: 'local-qa-token', newPin: 'Chosen-8' }]);
});

test('short passwords, mismatched confirmation and an unchanged PIN cannot be submitted', async ({ page }) => {
  const changes = await setup(page);
  await page.getByLabel('Mot de passe actuel ou ancien PIN', { exact: true }).fill('1234');
  for (const [next, confirmation] of [['abcdef', 'abcdef'], ['Ma phrase secrete de test!', '9876'], ['1234', '1234']]) {
    await page.getByLabel('Nouveau mot de passe', { exact: true }).fill(next);
    await page.getByLabel('Confirmer le nouveau mot de passe', { exact: true }).fill(confirmation);
    await expect(page.getByRole('button', { name: 'Modifier le mot de passe', exact: true })).toBeDisabled();
  }
  expect(changes).toHaveLength(0);
});

test('legacy login opens password migration and modern login accepts letters', async ({ page }) => {
  const origin = new URL(process.env.PIN_QA_BASE_URL ?? 'http://127.0.0.1:3107').origin;
  let modern = false;
  let authenticated = false;
  const logins: { pin: string }[] = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    if (url.pathname.endsWith('/admin-auth/login')) {
      authenticated = true;
      logins.push(route.request().postDataJSON());
      return route.fulfill({ json: { access_token: 'fictional', admin: { needsPasswordChange: !modern, roles: ['SUPPORT'] } } });
    }
    if (url.pathname.endsWith('/admin-auth/me') && !authenticated) return route.fulfill({ status: 401, json: { message: 'Session absente' } });
    return route.fulfill({ json: url.pathname.endsWith('/admin-auth/me') ? { roles: ['SUPPORT'], needsPasswordChange: !modern } : {} });
  });
  await page.goto('/');
  await page.getByText('Téléphone admin', { exact: true }).locator('..').locator('input').fill('0979710633');
  await page.getByText('Mot de passe ou ancien PIN', { exact: true }).locator('..').locator('input').fill('1234');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(page).toHaveURL(/\/password$/);
  await page.evaluate(() => localStorage.clear());
  modern = true;
  authenticated = false;
  await page.goto('/');
  await page.getByText('Téléphone admin', { exact: true }).locator('..').locator('input').fill('0979710633');
  await page.getByText('Mot de passe ou ancien PIN', { exact: true }).locator('..').locator('input').fill('Une phrase personnelle 2026!');
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  expect(logins.map(login => login.pin)).toEqual(['1234', 'Une phrase personnelle 2026!']);
});

test('a rejected current PIN keeps the session and displays the server error', async ({ page }) => {
  await setup(page, true);
  await page.getByLabel('Mot de passe actuel ou ancien PIN', { exact: true }).fill('9999');
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('Ma phrase secrete de test!');
  await page.getByLabel('Confirmer le nouveau mot de passe', { exact: true }).fill('Ma phrase secrete de test!');
  await page.getByRole('button', { name: 'Modifier le mot de passe', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'PIN actuel incorrect' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('mbongo_admin_token'))).toBeNull();
  expect((await page.context().cookies('http://127.0.0.1:3107/api/proxy')).find(cookie => cookie.name === 'mbongo_admin_session')?.value).toBe('fictitious-staff-session');
  await expect(page.getByRole('status')).toHaveCount(0);
});
