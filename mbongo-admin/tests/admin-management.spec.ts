import { expect, test, type Page } from '@playwright/test';

async function setup(page: Page, forbidden = false) {
  const roles = [{ id: 'support', name: 'SUPPORT', permissions: [{ id: 'view', name: 'VIEW_DASHBOARD' }] }];
  const admins: { id: string; phone: string; isActive: boolean; createdAt: string; roles: typeof roles }[] = [];
  const requests: Record<string, unknown>[] = [];
  await page.addInitScript(() => localStorage.setItem('mbongo_admin_token', 'fictitious-local-test'));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    if (url.pathname.endsWith('/admin-auth/me')) return route.fulfill({ json: { id: 'owner', roles: ['SUPER_ADMIN'] } });
    if (url.pathname.endsWith('/backoffice/admins') && route.request().method() === 'GET') return forbidden
      ? route.fulfill({ status: 403, json: { message: 'Permission admin insuffisante' } })
      : route.fulfill({ json: { admins, roles, permissions: [{ id: 'view', name: 'VIEW_DASHBOARD' }], summary: { admins: admins.length, activeAdmins: admins.length, roles: roles.length, permissions: 1 } } });
    if (url.pathname.endsWith('/backoffice/admins') && route.request().method() === 'POST') {
      const body = route.request().postDataJSON(); requests.push(body);
      admins.push({ id: 'new', phone: body.phone, isActive: true, roles: [...roles], createdAt: new Date().toISOString() });
      return route.fulfill({ status: 201, json: admins[0] });
    }
    return route.fulfill({ json: {} });
  });
  return { requests, roles };
}

test('both role management and administrator creation use real RBAC endpoints', async ({ page }) => {
  const { requests } = await setup(page);
  await page.goto('/role-management');
  const form = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Créer un admin', exact: true }) });
  await expect(form).toBeVisible();
  await form.getByLabel('Téléphone administrateur').fill('+243 (800) 000-001');
  await form.getByLabel('PIN administrateur').fill('483726');
  await form.getByRole('button', { name: 'Créer admin', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('Sélectionnez au moins un rôle'); expect(requests).toHaveLength(0);
  await form.getByRole('button', { name: 'Assistance client\u00e8le', exact: true }).click();
  await expect(form.getByRole('button', { name: 'Assistance client\u00e8le', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await form.getByRole('button', { name: 'Créer admin', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Administrateur créé' })).toBeVisible();
  expect(requests).toHaveLength(1); expect(requests[0]).toMatchObject({ phone: '+243800000001', roleIds: ['support'] });
  await expect(page.getByRole('row').filter({ hasText: '+243800000001' })).toBeVisible();
  await expect(form.getByLabel('PIN administrateur')).toHaveValue('');
  await page.screenshot({ path: 'test-results/admin-management-real-rbac.png', fullPage: true });
});

test('permission denial is actionable and never creates an administrator', async ({ page }) => {
  const { requests } = await setup(page, true);
  await page.goto('/admins');
  await expect(page.getByRole('alert').filter({ hasText: 'G\u00e9rer le param\u00e9trage' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Créer admin', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Créer rôle', exact: true })).toBeDisabled();
  expect(requests).toHaveLength(0);
});

test('French function templates prepare permissions without granting any access', async ({ page }) => {
  const { requests } = await setup(page);
  await page.goto('/role-management');
  const roleForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Créer un rôle', exact: true }) });
  await roleForm.getByRole('button', { name: 'Audit et contrôle', exact: true }).click();
  await expect(roleForm.getByLabel('Nom du rôle')).toHaveValue('AUDIT_CONTROLE');
  await expect(roleForm.getByLabel('Description du rôle')).toHaveValue(/Consulte les transactions/);
  await expect(roleForm.getByRole('button', { name: 'Consulter le tableau de bord', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(roleForm.getByRole('status')).toContainText('Autorisations indisponibles');
  expect(requests).toHaveLength(0);
});

test('the role creation form populates assignable roles from the API', async ({ page }) => {
  const { roles } = await setup(page);
  roles.splice(0);
  await page.route('**/api/proxy/backoffice/admin-roles', route => {
    const body = route.request().postDataJSON();
    expect(body.permissionIds).toEqual(['view']);
    roles.push({ id: 'ops', name: body.name, permissions: [{ id: 'view', name: 'VIEW_DASHBOARD' }] });
    return route.fulfill({ status: 201, json: roles[0] });
  });
  await page.goto('/role-management');
  await expect(page.getByRole('button', { name: 'Créer admin', exact: true })).toBeDisabled();
  const roleForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Créer un rôle', exact: true }) });
  await roleForm.getByLabel('Nom du rôle').fill('OPERATIONS');
  await roleForm.getByRole('button', { name: 'Consulter le tableau de bord', exact: true }).click();
  await roleForm.getByRole('button', { name: 'Créer rôle', exact: true }).click();
  const adminForm = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Créer un admin', exact: true }) });
  await expect(adminForm.getByRole('button', { name: 'Direction des op\u00e9rations', exact: true })).toBeVisible();
  await expect(adminForm.getByRole('button', { name: 'Créer admin', exact: true })).toBeEnabled();
});


test('a blocked field, a pending request and a server failure all give visible feedback', async ({ page }) => {
  const { requests } = await setup(page);
  await page.goto('/admins');
  const form = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Créer un admin', exact: true }) });
  await form.getByLabel('Téléphone administrateur').fill('+243800000001');
  await form.getByLabel('PIN administrateur').fill('123');
  await form.getByRole('button', { name: 'Assistance client\u00e8le', exact: true }).click();
  await form.getByRole('button', { name: 'Créer admin', exact: true }).click();
  await expect(form.getByRole('alert')).toContainText('Le PIN doit contenir 4 à 8 chiffres.');
  expect(requests).toHaveLength(0);
  let release = () => {};
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/proxy/backoffice/admins', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    await pending;
    return route.fulfill({ status: 503, json: { message: 'Service momentanément indisponible' } });
  });
  await form.getByLabel('PIN administrateur').fill('483726');
  await form.getByRole('button', { name: 'Créer admin', exact: true }).click();
  await expect(form.getByRole('button', { name: 'Création en cours…', exact: true })).toBeDisabled();
  release();
  await expect(form.getByRole('alert')).toContainText('Service momentanément indisponible');
  await expect(form.getByRole('button', { name: 'Créer admin', exact: true })).toBeEnabled();
});
