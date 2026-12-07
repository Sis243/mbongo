import { expect, test, type Page } from '@playwright/test';

test('assisted draft collects required documents and agreement before submission', async ({ page }) => {
  const policy = { role: 'AGENT', enabled: true, conditions: 'Conditions de recette uniquement.', documents: [{ id: 'identity', label: 'Pièce professionnelle' }] };
  const application = { id: 'assisted-fixture', role: 'AGENT', status: 'DRAFT', businessName: 'Guichet de recette', location: 'Zone fictive', legacyApproval: false, policySnapshot: JSON.stringify(policy), user: { name: 'Client fictif', phone: '+243000000000', kycSubmissions: [{ status: 'APPROVED' }] }, documents: [] as { id: string; requirementId: string; fileName: string; size: number }[] };
  const writes: string[] = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol === 'blob:') return route.continue();
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    if (url.pathname.endsWith('/documents/identity')) {
      writes.push('upload'); application.documents = [{ id: 'doc-fixture', requirementId: 'identity', fileName: 'fixture.pdf', size: 15 }];
      return route.fulfill({ json: application.documents[0] });
    }
    if (url.pathname.endsWith('/submit')) {
      expect(route.request().postDataJSON()).toEqual({ accepted: true });
      writes.push('submit'); application.status = 'SUBMITTED'; return route.fulfill({ json: { status: 'SUBMITTED' } });
    }
    if (url.pathname.endsWith('/policies')) return route.fulfill({ json: [policy] });
    if (url.pathname.endsWith('/assisted-fixture')) return route.fulfill({ json: application });
    if (url.pathname.endsWith('/backoffice/business-applications')) return route.fulfill({ json: [application] });
    return route.fulfill({ json: { id: 'admin-fixture', permissions: ['REVIEW_BUSINESS_APPLICATIONS'], totpEnabled: false } });
  });
  await page.goto('/business-applications?application=assisted-fixture');
  await expect(page.getByRole('heading', { name: 'Compléter le dossier' })).toBeVisible();
  const submit = page.getByRole('button', { name: 'Soumettre pour validation' });
  await submit.click();
  await expect(page.getByRole('alert', { name: /du dossier/ })).toContainText('Dossier incomplet');
  await page.locator('input[type=file]').setInputFiles({ name: 'fixture.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 fixture') });
  await expect(page.getByText('Pièce jointe enregistrée.', { exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Étapes avant soumission' })).toContainText('Attestez');
  await page.getByLabel('J’atteste avoir recueilli').check();
  await expect(submit).toBeEnabled();
  await page.screenshot({ path: 'test-results/business-assisted-draft.png', fullPage: true });
  await submit.click();
  await expect(page.getByText('Dossier transmis pour vérification des pièces et décision finale.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Client fictif/ }).click();
  await page.getByRole('button', { name: 'Valider et activer', exact: true }).click();
  await expect(page.getByRole('alert', { name: /du dossier/ })).toContainText('Activation impossible');
  expect(writes).toEqual(['upload', 'submit']);
});

async function activationFixture(page: Page, role = 'AGENT') {
  const policy = { role, enabled: true, conditions: 'Conditions de recette uniquement.', documents: [{ id: 'identity', label: 'Identité professionnelle' }, { id: 'address', label: 'Adresse de l’activité' }] };
  const application = { id: 'activation-fixture', userId: 'client-fixture', role, status: 'SUBMITTED', businessName: 'Activité de recette', location: 'Zone fictive', legacyApproval: false, policySnapshot: JSON.stringify(policy), user: { id: 'client-fixture', name: 'Client fictif', phone: '+243000000000', status: 'ACTIVE', kycSubmissions: [{ status: 'APPROVED' }] }, documents: policy.documents.map(requirement => ({ id: requirement.id, requirementId: requirement.id, fileName: `${requirement.id}.png`, mimeType: 'image/png', size: 15, reviewStatus: 'PENDING', verifiedForReviewer: false })) };
  const control = { application, reviewCalls: [] as Record<string, unknown>[], documentChecks: [] as string[], policyWrites: [] as { documents: { id: string; label: string }[] }[], failReview: false, detailReads: 0 };
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol === 'blob:') return route.continue();
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    if (url.pathname.endsWith(`/policies/${role}`)) {
      const payload = route.request().postDataJSON(); control.policyWrites.push(payload);
      return route.fulfill({ json: { role, ...payload } });
    }
    if (url.pathname.endsWith('/policies')) return route.fulfill({ json: [policy] });
    if (/\/business-applications\/documents\/(identity|address)$/.test(url.pathname)) return route.fulfill({ contentType: 'application/octet-stream', body: Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082', 'hex') });
    const document = url.pathname.match(/\/documents\/(identity|address)\/review$/);
    if (document) {
      const doc = application.documents.find(item => item.id === document[1])!;
      control.documentChecks.push(doc.id);
      Object.assign(doc, { reviewStatus: 'VERIFIED', verifiedForReviewer: true });
      return route.fulfill({ json: doc });
    }
    if (url.pathname.endsWith('/activation-fixture/review')) {
      const payload = route.request().postDataJSON(); control.reviewCalls.push(payload);
      if (control.failReview) return route.fulfill({ status: 400, json: { message: 'Code agent déjà utilisé' } });
      application.status = payload.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      return route.fulfill({ json: { status: application.status } });
    }
    if (url.pathname.endsWith('/activation-fixture')) { control.detailReads++; return route.fulfill({ json: application }); }
    if (url.pathname.endsWith('/backoffice/business-applications')) return route.fulfill({ json: url.searchParams.get('status') === 'ALL' || url.searchParams.get('status') === application.status ? [application] : [] });
    return route.fulfill({ json: { id: 'admin-fixture', permissions: ['REVIEW_BUSINESS_APPLICATIONS'], totpEnabled: false } });
  });
  return control;
}

for (const role of ['AGENT', 'MERCHANT']) test(`complete ${role} activation remains visible after success and reload`, async ({ page }) => {
  const control = await activationFixture(page, role);
  await page.goto('/business-applications?application=activation-fixture');
  await page.getByLabel('Motif de la décision').fill('Documents et identité contrôlés par la direction.');
  await page.getByLabel('J’ai vérifié toutes les pièces').check();
  await page.getByRole('button', { name: 'Valider et activer', exact: true }).click();
  await expect(page.getByRole('alert', { name: /du dossier/ })).toContainText('Vérifiez la pièce'); expect(control.reviewCalls).toHaveLength(0);
  await page.getByRole('button', { name: /Visualiser.*Identit/ }).click();
  await expect(page.getByRole('dialog').getByRole('img')).toBeVisible();
  await page.getByRole('button', { name: /passer.*suivante/ }).click();
  await expect(page.getByRole('dialog')).toContainText('address.png');
  await page.getByRole('button', { name: /terminer/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Dossier prêt : vous pouvez valider et activer l’accès.', { exact: true })).toBeVisible();
  if (role === 'AGENT') {
    await page.getByLabel('Plafond dépôts / jour (CDF)', { exact: true }).fill('250000');
    await page.getByLabel('Plafond retraits / jour (CDF)', { exact: true }).fill('150000');
  }
  await page.getByRole('button', { name: 'Valider et activer', exact: true }).click();
  const heading = role === 'AGENT' ? 'Accès agent activé' : 'Accès marchand activé';
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  expect(control.reviewCalls).toHaveLength(1);
  expect(control.reviewCalls[0]).toMatchObject({ decision: 'APPROVE', documentsReviewed: true });
  if (role === 'AGENT') expect(control.reviewCalls[0]).toMatchObject({ dailyCashInLimit: 250000, dailyCashOutLimit: 150000 });
  await page.reload();
  await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  await page.screenshot({ path: `test-results/business-${role.toLowerCase()}-activated.png`, fullPage: true });
});

test('a server refusal is visible beside the action and preserves entered values', async ({ page }) => {
  const control = await activationFixture(page); control.failReview = true;
  for (const doc of control.application.documents) Object.assign(doc, { reviewStatus: 'VERIFIED', verifiedForReviewer: true });
  await page.goto('/business-applications?application=activation-fixture');
  await page.getByLabel('Motif de la décision').fill('Contrôle complet du dossier.');
  await page.getByLabel('J’ai vérifié toutes les pièces').check();
  await page.getByRole('button', { name: 'Valider et activer', exact: true }).click();
  await expect(page.getByRole('alert', { name: /du dossier/ })).toHaveText('Code agent déjà utilisé');
  await expect(page.getByRole('alert', { name: /du dossier/ })).toBeInViewport();
  await expect(page.getByLabel('Motif de la d\u00e9cision')).toHaveValue('Contr\u00f4le complet du dossier.');
  await expect(page.getByRole('heading', { name: 'Accès agent activé', exact: true })).toHaveCount(0);
  control.failReview = false;
  await page.getByRole('button', { name: 'Valider et activer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Accès agent activé', exact: true })).toBeVisible();
});

test('returning from KYC refreshes eligibility without erasing the decision', async ({ page }) => {
  const control = await activationFixture(page);
  control.application.user.kycSubmissions[0].status = 'SUBMITTED';
  for (const doc of control.application.documents) Object.assign(doc, { reviewStatus: 'VERIFIED', verifiedForReviewer: true });
  await page.goto('/business-applications?application=activation-fixture');
  await page.getByLabel('Motif de la décision').fill('Contrôle terminé, attente KYC.');
  await page.getByLabel('J’ai vérifié toutes les pièces').check();
  await page.getByRole('button', { name: 'Valider et activer', exact: true }).click();
  await expect(page.getByRole('alert', { name: /du dossier/ })).toContainText('KYC personnel'); expect(control.reviewCalls).toHaveLength(0);
  control.application.user.kycSubmissions[0].status = 'APPROVED';
  const reads = control.detailReads;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect.poll(() => control.detailReads).toBeGreaterThan(reads);
  await expect(page.getByText('Dossier prêt : vous pouvez valider et activer l’accès.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Motif de la décision')).toHaveValue('Contrôle terminé, attente KYC.');
  await page.getByRole('button', { name: 'Valider et activer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Accès agent activé', exact: true })).toBeVisible();
});

test('saving unchanged conditions preserves the identifiers of pending dossier documents', async ({ page }) => {
  const control = await activationFixture(page);
  await page.goto('/business-applications?application=activation-fixture');
  await page.getByRole('button', { name: 'Enregistrer les conditions', exact: true }).click();
  await expect(page.getByText('Conditions enregistrées. Aucun compte n’a été activé automatiquement.', { exact: true })).toBeVisible();
  expect(control.policyWrites).toHaveLength(1);
  expect(control.policyWrites[0].documents).toEqual([{ id: 'identity', label: 'Identité professionnelle' }, { id: 'address', label: 'Adresse de l’activité' }]);
});

test('opening a checkbox previews documents without downloading or silently verifying them', async ({ page }) => {
  const control = await activationFixture(page);
  let downloads = 0; page.on('download', () => downloads++);
  await page.goto('/business-applications?application=activation-fixture');
  await page.getByLabel('Visualiser et vérifier cette pièce', { exact: true }).first().click();
  await expect(page.getByRole('dialog').getByRole('img')).toBeVisible();
  expect(control.documentChecks).toHaveLength(0);
  await page.getByRole('button', { name: 'Suivante', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('address.png');
  await page.getByRole('button', { name: 'Précédente', exact: true }).click();
  await page.getByLabel('J’ai visualisé et vérifié cette pièce').check();
  await expect(page.getByLabel('J’ai visualisé et vérifié cette pièce')).toBeChecked();
  await expect.poll(() => control.documentChecks).toEqual(['identity']); expect(downloads).toBe(0);
  await page.screenshot({ path: 'test-results/business-document-viewer.png', fullPage: true });
});

test('a PDF opens inside the viewer rather than starting a download', async ({ page }) => {
  await activationFixture(page);
  const parts = ['%PDF-1.4\n', '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n', '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n', '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] >>\nendobj\n'];
  const offsets = [0]; for (let index = 1; index < parts.length; index++) offsets.push(Buffer.byteLength(parts.slice(0, index).join('')));
  const offset = Buffer.byteLength(parts.join(''));
  const pdf = parts.join('') + `xref\n0 4\n0000000000 65535 f \n${offsets.slice(1).map(value => String(value).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Root 1 0 R /Size 4 >>\nstartxref\n${offset}\n%%EOF`;
  await page.route('**/api/proxy/backoffice/business-applications/documents/identity', route => route.fulfill({ contentType: 'application/octet-stream', body: Buffer.from(pdf) }));
  let downloads = 0; page.on('download', () => downloads++);
  await page.goto('/business-applications?application=activation-fixture');
  await page.getByRole('button', { name: /Visualiser.*Identit/ }).click();
  await expect(page.getByRole('dialog').getByRole('img', { name: /PDF/ })).toBeVisible();
  await expect(page.getByLabel('J\u2019ai visualis\u00e9 et v\u00e9rifi\u00e9 cette pi\u00e8ce')).toBeEnabled();
  expect(downloads).toBe(0);
});
