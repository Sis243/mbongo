import { expect, test, type Page } from '@playwright/test';

async function fixture(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('mbongo_admin_token', 'fixture');
    localStorage.setItem('theme', 'light');
  });
  const documents = ['FRONT', 'SELFIE'].map(side => ({ id: side, side, fileUrl: '[base64:protected]', fileMimeType: 'image/png', reviewStatus: 'PENDING', reviewReason: '', verifiedForReviewer: false }));
  const submission = { id: 'kyc-fixture', userId: 'client-fixture', status: 'SUBMITTED', documentType: 'PASSPORT', documents, user: { id: 'client-fixture', name: 'Client de démonstration', phone: '+243000000000' } };
  const writes: Record<string, unknown>[] = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol === 'data:') return route.continue();
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    const match = url.pathname.match(/\/documents\/(FRONT|SELFIE)(\/review)?$/);
    if (match) {
      const doc = documents.find(item => item.id === match[1])!;
      if (route.request().method() === 'PATCH') {
        const body = route.request().postDataJSON();
        writes.push(body);
        Object.assign(doc, { reviewStatus: body.status, reviewReason: body.reason ?? '', verifiedForReviewer: body.status === 'VERIFIED' });
        return route.fulfill({ json: doc });
      }
      return route.fulfill({ json: { ...doc, fileUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgaGAAAAEEAIFw9selAAAAAElFTkSuQmCC' } });
    }
    if (url.pathname.endsWith('/kyc-fixture/review')) {
      const body = route.request().postDataJSON();
      writes.push(body);
      submission.status = body.status;
      return route.fulfill({ json: submission });
    }
    if (url.pathname.endsWith('/backoffice/kyc')) return route.fulfill({ json: [submission] });
    return route.fulfill({ json: { id: 'admin-fixture', name: 'Direction', permissions: ['REVIEW_KYC'], totpEnabled: false } });
  });
  await page.goto('/kyc');
  return { documents, writes };
}

test('opening never verifies; explicit green checks persist and approval remains client only', async ({ page }) => {
  const { writes } = await fixture(page);
  await expect(page.getByRole('button', { name: 'Approuver', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Recto', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Pièce KYC Recto' })).toBeVisible();
  await page.getByRole('button', { name: 'Fermer', exact: true }).click();
  expect(writes).toHaveLength(0);
  await expect(page.getByRole('button', { name: 'Approuver', exact: true })).toBeDisabled();
  for (const side of ['Recto', 'Selfie']) {
    await page.getByRole('button', { name: side, exact: true }).click();
    await page.getByRole('button', { name: 'Marquer cette pièce vérifiée', exact: true }).click();
    await expect(page.getByText('✓ Pièce vérifiée', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: `${side} Vérifié`, exact: true })).toBeVisible();
  }
  await page.screenshot({ path: 'test-results/kyc-green-checks.png', fullPage: true });
  await page.getByRole('button', { name: 'Approuver', exact: true }).click();
  await expect(page.getByRole('combobox')).toHaveCount(0);
  await page.getByRole('button', { name: "Confirmer l'approbation" }).click();
  await expect(page.getByText('KYC approuvé.', { exact: true })).toBeVisible();
  expect(writes.at(-1)).toEqual({ status: 'APPROVED', userType: 'CLIENT' });
});

test('a professional dossier opens the matching client KYC and offers a safe return', async ({ page }) => {
  await fixture(page);
  const returnTo = '/business-applications?application=fixture-application';
  await page.goto(`/kyc?userId=client-fixture&returnTo=${encodeURIComponent(returnTo)}`);
  await expect(page.getByText('Client de démonstration', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Retour au dossier professionnel' })).toHaveAttribute('href', returnTo);
  await page.goto('/kyc?userId=client-fixture&returnTo=https%3A%2F%2Fexample.invalid');
  await expect(page.getByRole('link', { name: 'Retour au dossier professionnel' })).toHaveCount(0);
});

test('selfie correction selects the affected piece and carries its exact reason', async ({ page }) => {
  const { writes } = await fixture(page);
  const reason = 'Le nom et le numéro sur la feuille du selfie sont illisibles.';
  await page.getByRole('button', { name: 'Selfie', exact: true }).click();
  await page.getByLabel('Correction demandée pour cette pièce').fill(reason);
  await page.getByRole('button', { name: 'Marquer cette pièce à corriger' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'enregistré' })).toBeVisible();
  await page.getByRole('button', { name: 'Fermer', exact: true }).click();
  await page.getByRole('button', { name: 'Rejeter', exact: true }).click();
  await expect(page.getByRole('checkbox', { name: /Selfie/ })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Recto', exact: true })).not.toBeChecked();
  await expect(page.getByLabel('Motif de rejet')).toHaveValue(reason);
  await page.screenshot({ path: 'test-results/kyc-precise-rejection.png', fullPage: true });
  await page.getByRole('button', { name: 'Confirmer le rejet' }).click();
  await expect(page.getByText('KYC rejeté.', { exact: true })).toBeVisible();
  expect(writes.at(-1)).toEqual({ status: 'REJECTED', rejectionReason: reason, rejectedDocumentIds: ['SELFIE'] });
});
