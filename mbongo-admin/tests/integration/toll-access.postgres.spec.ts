import { expect, test } from '@playwright/test';

test('administrator creates an operator; initial password, session reset and password reset use the real local API', async ({ page, browser }) => {
  const origin = 'http://127.0.0.1:3107';
  // Do not intercept API responses: both Next proxies and Nest guards use PostgreSQL.
  const login = await page.request.post('/api/proxy/admin-auth/login', {
    headers: { origin }, data: { phone: '+243000000080', pin: 'QaPass-8' },
  });
  expect(login.status()).toBe(201);
  expect(await login.json()).not.toHaveProperty('access_token');
  await page.goto('/toll-admin');
  await page.getByRole('button', { name: 'Utilisateurs', exact: true }).click();
  const form = page.locator('form').filter({ has: page.getByRole('heading', { name: 'Créer une habilitation Péage', exact: true }) });
  const select = form.getByLabel('Péage d’affectation');
  await select.selectOption({ label: 'Péage QA local · CDF' });
  await form.getByLabel('Nom', { exact: true }).fill('Opérateur navigateur QA');
  await form.getByLabel('Téléphone de connexion').fill('+243000000092');
  await form.getByLabel('Agent Péage', { exact: true }).uncheck();
  await form.getByLabel('Consultation des recettes du péage', { exact: true }).check();
  await form.getByRole('checkbox', { name: 'Poste principal', exact: true }).check();
  const createdResponse = page.waitForResponse(r => r.url().endsWith('/api/proxy/backoffice/toll/operators') && r.request().method() === 'POST');
  await form.getByRole('button', { name: 'Créer l’accès individuel' }).click();
  const created = await (await createdResponse).json();
  expect(created.temporaryPassword).toHaveLength(8);
  await expect(page.getByText(created.temporaryPassword, { exact: true })).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: 'Opérateur navigateur QA' });
  await expect(row).toContainText('Mot de passe à changer');
  const operatorContext = await browser.newContext();
  const operator = await operatorContext.newPage();
  try {
    await operator.goto(origin + '/peage');
    await operator.getByLabel('Téléphone', { exact: true }).fill('+243000000092');
    await operator.getByLabel('Mot de passe', { exact: true }).fill(created.temporaryPassword);
    await operator.getByRole('button', { name: 'Accéder au Péage' }).click();
    await expect(operator.getByRole('heading', { name: 'Créer votre mot de passe' })).toBeVisible();
    await operator.getByLabel('Mot de passe temporaire').fill(created.temporaryPassword);
    await operator.getByLabel('Nouveau mot de passe', { exact: true }).fill('Chosen-8');
    await operator.getByRole('button', { name: 'Enregistrer et continuer' }).click();
    await expect(operator.getByText(/Votre compte Péage est actif/)).toBeVisible();
    const cookies = await operatorContext.cookies();
    expect(cookies.find(c => c.name === 'mbongo_toll_session')).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/api/peage' });
    expect(await operator.evaluate(() => localStorage.getItem('mbongo_toll_session'))).toBeNull();
    await row.getByRole('button', { name: 'Réinitialiser les sessions', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('Sessions réinitialisées');
    await operator.reload();
    await expect(operator.getByRole('button', { name: 'Accéder au Péage' })).toBeVisible();
    await operator.getByLabel('Téléphone', { exact: true }).fill('+243000000092');
    await operator.getByLabel('Mot de passe', { exact: true }).fill('Chosen-8');
    await operator.getByRole('button', { name: 'Accéder au Péage' }).click();
    await expect(operator.getByText(/Votre compte Péage est actif/)).toBeVisible();
    const resetResponse = page.waitForResponse(r => r.url().endsWith('/reset-password') && r.request().method() === 'POST');
    await row.getByRole('button', { name: 'Réinitialiser le mot de passe et les sessions' }).click();
    const reset = await (await resetResponse).json();
    expect(reset.temporaryPassword).toHaveLength(8);
    await operator.reload();
    await expect(operator.getByRole('button', { name: 'Accéder au Péage' })).toBeVisible();
    await operator.getByLabel('Téléphone', { exact: true }).fill('+243000000092');
    await operator.getByLabel('Mot de passe', { exact: true }).fill(reset.temporaryPassword);
    await operator.getByRole('button', { name: 'Accéder au Péage' }).click();
    await expect(operator.getByRole('heading', { name: 'Créer votre mot de passe' })).toBeVisible();
    await page.screenshot({ path: 'test-results/toll-admin-postgres.png', fullPage: true });
    await operator.screenshot({ path: 'test-results/toll-password-postgres.png', fullPage: true });
  } finally {
    await operatorContext.close();
  }
});
