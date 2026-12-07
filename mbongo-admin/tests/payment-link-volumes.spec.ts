import { expect, test } from '@playwright/test';

test('paid payment-link volumes keep CDF and USD separate', async ({ page }) => {
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1') return route.abort();
    if (!url.pathname.startsWith('/api/proxy/')) return route.continue();
    if (url.pathname.endsWith('/admin-auth/me')) return route.fulfill({ json: { id: 'fixture', roles: ['SUPER_ADMIN'] } });
    return route.fulfill({ json: { links: [], stats: { total: 2, active: 0, paid: 2, expired: 0, volume: 0.1, volumeCurrency: 'CDF', volumes: [{ currency: 'CDF', amount: 0.1 }, { currency: 'USD', amount: 0.2 }] } } });
  });
  await page.goto('/payment-links');
  const volume = page.getByText('Volume payé', { exact: true }).locator('..');
  await expect(volume).toContainText(/0[,.]1 CDF/);
  await expect(volume).toContainText(/0[,.]2 USD/);
  await expect(volume).not.toContainText(/0[,.]3 CDF/);
});

test('an explicit beneficiary is required and settled receipts cannot be manually reopened', async ({ page }) => {
  const writes: unknown[] = [];
  const links = [
    {id:'paid',title:'Facture encaissée',amount:1000,currency:'CDF',status:'PAID',settled:true,receiptReference:'PL-QA',paymentUrl:'mbongo://mbongo.app/pay?id=paid'},
    {id:'legacy',title:'Ancien statut manuel',amount:9999,currency:'CDF',status:'PAID',settled:false},
    {id:'active',title:'Facture en attente',amount:500,currency:'CDF',status:'ACTIVE',settled:false},
  ];
  await page.route('**/api/proxy/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/admin-auth/me')) return route.fulfill({json:{id:'qa',roles:['SUPER_ADMIN']}});
    if (path.endsWith('/backoffice/payment-links') && route.request().method()==='GET') return route.fulfill({json:{links,stats:{total:3,active:1,paid:1,expired:0,volume:1000,volumes:[{currency:'CDF',amount:1000}]}}});
    if (path.endsWith('/backoffice/payment-links') && route.request().method()==='POST') {
      writes.push(route.request().postDataJSON());return route.fulfill({json:{created:true}});
    }
    return route.fulfill({status:409,json:{message:'Ce lien vient d’être encaissé.'}});
  });
  await page.goto('/payment-links');
  const paid = page.getByRole('row').filter({hasText:'Facture encaissée'});
  await expect(paid).toContainText('PL-QA');
  await expect(paid.getByRole('button',{name:'Fermer'})).toHaveCount(0);
  await expect(page.getByText('Paiement historique non vérifié')).toBeVisible();
  await page.getByRole('button',{name:'Créer un lien'}).click();
  await page.getByPlaceholder('Ex: Facture client #001').fill('Facture créée');
  await page.getByPlaceholder('25000').fill('1000');
  await expect(page.getByRole('button',{name:'Créer',exact:true})).toBeDisabled();
  await page.getByLabel('Téléphone MBONGO du bénéficiaire *',{exact:true}).fill('+243000000001');
  await page.getByRole('button',{name:'Créer',exact:true}).click();
  expect(writes).toEqual([{title:'Facture créée',amount:1000,currency:'CDF',recipientPhone:'+243000000001'}]);
  await page.getByRole('row').filter({hasText:'Facture en attente'}).getByRole('button',{name:'Fermer'}).click();
  await expect(page.getByRole('alert').filter({hasText:'Ce lien vient d’être encaissé.'})).toBeVisible();
  await page.screenshot({path:'test-results/payment-link-settlement.png',fullPage:true});
});

test('external provider configuration never claims a successful connection without a test', async ({ page }) => {
  await page.route('**/api/proxy/**', route => {
    if (new URL(route.request().url()).pathname.endsWith('/admin-auth/me')) return route.fulfill({json:{id:'qa',roles:['SUPER_ADMIN']}});
    return route.fulfill({json:{key:'payment_link_api',value:null}});
  });
  await page.goto('/payment-link-api');
  await expect(page.getByRole('status').filter({hasText:'wallet MBONGO'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Tester',exact:true})).toHaveCount(0);
  await expect(page.getByText(/Connexion réussie/)).toHaveCount(0);
  await expect(page.getByRole('status').filter({hasText:'wallet MBONGO'}).getByRole('link',{name:'Frais et commissions',exact:true})).toHaveAttribute('href','/fees');
});
