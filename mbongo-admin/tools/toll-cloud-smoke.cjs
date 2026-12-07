/* Tests the public test deployment against its isolated fictitious database. */
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),crypto=require('crypto');
const {chromium}=require('playwright');
const stage=path.resolve(__dirname,'../../.release/toll-20261118');
const credentials=JSON.parse(fs.readFileSync(path.join(stage,'ACCES_TEST_EN_LIGNE_PRIVES.json')));
const origin='https://mbongo-peage-test.vercel.app';
let adminCookie='';
async function request(route,body,token){const r=await fetch(origin+'/api/proxy'+route,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',origin,...(adminCookie?{cookie:adminCookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});const session=r.headers.getSetCookie().find(value=>value.startsWith('mbongo_admin_session='));if(session)adminCookie=session.split(';')[0];const d=await r.json();if(!r.ok)throw Error('Test request '+route+' failed '+r.status+' '+JSON.stringify(d));return d;}
async function main(){
 assert.equal((await fetch('https://mbongo-peage-test-api.vercel.app').then(r=>r.json())).mode,'TOLL_DEMO_ONLINE');
 assert.equal((await fetch('https://mbongo-peage-test-api.vercel.app/toll/history')).status,404);
 assert.equal((await fetch(origin+'/api/proxy/wallet')).status,404);
 await request('/admin-auth/login',{phone:credentials.admins[0].phone,pin:credentials.admins[0].pin});
 const adminToken=undefined;assert(adminCookie,'Missing administrative session cookie');
 const batch=await request('/backoffice/toll/sites/'+credentials.companies[0].site.id+'/demo-ticket-batch',{},adminToken);
 const op=credentials.operators[0],temp=await request('/backoffice/toll/operators/'+op.operator.id+'/reset-password',{},adminToken);
 const browser=await chromium.launch();const errors=[];
 try{
 const context=await browser.newContext({viewport:{width:430,height:932},locale:'fr-FR'}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(60000);
 await page.goto(origin+'/peage');await page.getByLabel('Téléphone',{exact:true}).fill(op.operator.phone);await page.getByLabel('Mot de passe',{exact:true}).fill(temp.temporaryPassword);await page.getByRole('button',{name:'Accéder au Péage',exact:true}).click();await page.getByRole('heading',{name:'Créer votre mot de passe'}).waitFor();
 await page.getByLabel('Mot de passe temporaire',{exact:true}).fill(temp.temporaryPassword);await page.getByLabel('Nouveau mot de passe',{exact:true}).fill(crypto.randomBytes(20).toString('base64url'));await page.getByRole('button',{name:'Enregistrer et continuer'}).click();await page.getByRole('heading',{name:/Bonjour/}).waitFor();
 const open=page.getByRole('button',{name:'Ouvrir le service',exact:true});if(await open.isVisible())await open.click();await page.getByRole('button',{name:'Scanner un ticket',exact:true}).waitFor();await page.getByRole('button',{name:'Scanner un ticket',exact:true}).click();
 await page.getByLabel('Référence ou scanner du terminal',{exact:true}).fill(batch.references[0]);await page.getByRole('button',{name:'Vérifier le ticket',exact:true}).click();await page.getByRole('heading',{name:'Ticket vérifié',exact:true}).waitFor();await page.getByLabel('Je confirme la remise des espèces dans le scénario fictif.').check();await page.getByRole('button',{name:/^Confirmer 5/}).click();await page.getByText('Paiement confirmé en démonstration.',{exact:true}).waitFor();
 const history=await page.evaluate(()=>fetch('/api/peage/history').then(r=>r.json()));const a=history.data.find(x=>x.ticket===batch.references[0]);assert.equal(a.paymentStatus,'CONFIRMED');assert.equal(a.settlementStatus,'PENDING');assert.equal(a.passageStatus,'AVAILABLE');
 await page.getByRole('button',{name:'Voir le reçu',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Imprimer / PDF'&&!b.disabled));await page.locator('img.qr').evaluate(img=>img.complete&&img.naturalWidth>0?Promise.resolve():new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('QR unavailable'))}));await page.screenshot({path:path.join(stage,'cloud-receipt.png'),fullPage:true});
 const publicPage=await context.newPage();await publicPage.goto(a.receiptUrl);await publicPage.getByRole('heading',{name:'Reçu confirmé'}).waitFor();assert.equal((await publicPage.locator('body').innerText()).includes(op.operator.phone),false);
 const ac=await browser.newContext({viewport:{width:1280,height:900},locale:'fr-FR'}),ap=await ac.newPage();ap.setDefaultTimeout(60000);ap.on('pageerror',e=>errors.push(e.message));
 await ap.goto(origin+'/');await ap.getByLabel('Téléphone admin',{exact:true}).fill(credentials.admins[0].phone);await ap.getByLabel('Mot de passe ou ancien PIN',{exact:true}).fill(credentials.admins[0].pin);await ap.getByRole('button',{name:'Se connecter',exact:true}).click();await ap.getByRole('heading',{name:'Administration du Péage'}).waitFor();await ap.getByRole('heading',{name:'Routes Démo CDF',exact:true}).waitFor();await ap.getByRole('region',{name:'Aperçu du Péage',exact:true}).waitFor();await ap.getByText('CDF · aperçu financier fictif',{exact:true}).waitFor();await ap.getByText('USD · aperçu financier fictif',{exact:true}).waitFor();
 for(const tab of ['Agents','Terminaux','Opérations','Caisse','Incidents','Audit']){await ap.getByRole('button',{name:tab,exact:true}).click();if(tab==='Opérations')await ap.getByText(batch.references[0],{exact:true}).waitFor();await ap.screenshot({path:path.join(stage,'cloud-admin-'+tab.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()+'.png'),fullPage:true});}
 assert.deepEqual(errors,[]);
 const overview=await request('/backoffice/toll',undefined,adminToken);assert(overview.attempts.some(x=>x.id===a.id));
 fs.writeFileSync(path.join(stage,'cloud-smoke.json'),JSON.stringify({publicUrl:origin,adminLogin:true,allAdminTabs:true,staffPasswordChange:true,cashPayment:'FICTITIOUS',paymentStatus:a.paymentStatus,settlementStatus:a.settlementStatus,passageStatus:a.passageStatus,publicReceipt:true,backofficeShowsPayment:true,directApiBlocked:true,legacyWalletRouteBlocked:true,consoleErrors:errors,realBanking:false},null,2));
 console.log('PASS online staff flow, receipt, actual administrator login, all seven admin sections and back-office payment overview.');
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
