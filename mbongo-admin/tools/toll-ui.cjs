/* Real browser → Next BFF → Nest → isolated PostgreSQL. Never calls a real provider. */
const { chromium }=require('playwright');
const fs=require('fs');const path=require('path');const assert=require('node:assert/strict');const crypto=require('crypto');
const root=path.resolve(__dirname,'../..'),stage=path.join(root,'.release/toll-20261118'),docs=path.join(root,'docs/peage');
const origin='http://127.0.0.1:3118',api='http://127.0.0.1:3338';
const credentials=JSON.parse(fs.readFileSync(path.join(stage,'ACCES_DEMO_PRIVES.json'),'utf8'));
for(const dir of ['captures/originales','exports','verification'])fs.mkdirSync(path.join(docs,dir),{recursive:true});
const catalog=[],errors=[];
async function request(route,body,token){const r=await fetch(api+route,{method:body===undefined?'GET':'POST',headers:{'content-type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw new Error('Local fixture request failed '+route+' '+r.status);return d;}
async function screenshot(page,id,title,role){const file='captures/originales/'+id+'.png';await page.screenshot({path:path.join(docs,file),fullPage:true,animations:'disabled',style:'nextjs-portal{display:none!important}'});catalog.push({id,title,role,file,viewport:page.viewportSize(),mode:'Real local application; fictitious PostgreSQL records; no real payment',route:page.url().replace(/\/(verifier|payeur)\/[^/]+/,'/$1/[jeton]')});}
async function main(){
 assert.equal((await request('/')).mode,'TOLL_DEMO');
 const adminToken=(await request('/admin-auth/login',{phone:credentials.admins[0].phone,pin:credentials.admins[0].pin})).access_token;
 const batch=await request('/backoffice/toll/sites/'+credentials.companies[0].site.id+'/demo-ticket-batch',{},adminToken);const refs=batch.references;
 const browser=await chromium.launch({headless:true});
 async function context(viewport){const c=await browser.newContext({viewport,deviceScaleFactor:2,locale:'fr-FR',timezoneId:'Africa/Kinshasa'});await c.route('**/*',route=>{const u=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(u.hostname)?route.continue():route.abort();});return c;}
 const ctx=await context({width:430,height:932}),page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));
 const passwords=new Map();
 async function login(opIndex){
  const op=credentials.operators[opIndex];const r=await request('/backoffice/toll/operators/'+op.operator.id+'/reset-password',{},adminToken);
  await page.goto(origin+'/peage');await page.getByLabel('Téléphone',{exact:true}).fill(op.operator.phone);await page.getByLabel('Mot de passe',{exact:true}).fill(r.temporaryPassword);
  await page.getByRole('button',{name:'Accéder au Péage',exact:true}).click();await page.getByRole('heading',{name:'Créer votre mot de passe'}).waitFor();
  const password=crypto.randomBytes(20).toString('base64url');passwords.set(opIndex,password);
  await page.getByLabel('Mot de passe temporaire',{exact:true}).fill(r.temporaryPassword);await page.getByLabel('Nouveau mot de passe',{exact:true}).fill(password);await page.getByRole('button',{name:'Enregistrer et continuer'}).click();await page.getByRole('heading',{name:/Bonjour/}).waitFor();
 }
 try{
  await page.goto(origin+'/peage');await page.getByRole('heading',{name:'Votre poste d’encaissement'}).waitFor();await screenshot(page,'PEAGE-01','Connexion dédiée Péage','Visiteur');
  await login(0);
  const open=page.getByRole('button',{name:'Ouvrir le service',exact:true});if(await open.isVisible())await open.click();await page.getByRole('button',{name:'Scanner un ticket',exact:true}).waitFor();
  await screenshot(page,'PEAGE-02','Accueil et service de caisse','TOLL_AGENT');
  await page.getByRole('button',{name:'Scanner un ticket',exact:true}).click();
  await page.getByRole('button',{name:'Scanner un ticket',exact:true}).click();await page.getByRole('button',{name:'Fermer la caméra'}).waitFor();await page.getByRole('button',{name:'Fermer la caméra'}).click();
  const scan=page.getByLabel('Référence ou scanner du terminal',{exact:true});await scan.fill('INCONNU');await page.getByRole('button',{name:'Vérifier le ticket',exact:true}).click();await page.getByRole('alert').filter({hasText:/Ticket inconnu/}).waitFor();
  async function lookup(reference){await scan.fill(reference);await page.getByRole('button',{name:'Vérifier le ticket',exact:true}).click();await page.getByRole('heading',{name:'Ticket vérifié',exact:true}).waitFor();}
  await lookup(refs[0]);const confirm=page.getByRole('button',{name:/^Confirmer 5/});assert.equal(await confirm.isEnabled(),false);await screenshot(page,'PEAGE-03','Récapitulatif vérifié avant encaissement','TOLL_AGENT');
  await page.getByLabel('Je confirme la remise des espèces dans le scénario fictif.').check();await confirm.click();await page.getByText('Paiement confirmé en démonstration.',{exact:true}).waitFor();await screenshot(page,'PEAGE-04','Encaissement confirmé, règlement en attente','TOLL_AGENT');
  const agentHistory=await page.evaluate(async()=>fetch('/api/peage/history').then(r=>r.json()));const first=agentHistory.data.find(a=>a.ticket===refs[0]);assert(first);assert.equal(first.settlementStatus,'PENDING');
  await page.getByRole('button',{name:'Voir le reçu',exact:true}).click();await page.getByRole('button',{name:'Imprimer / PDF',exact:true}).waitFor();await page.getByRole('button',{name:'Imprimer / PDF',exact:true}).click();await page.getByText('Impression navigateur/PDF.',{exact:false}).waitFor();
  await screenshot(page,'PEAGE-05','Reçu et QR vérifiable','TOLL_AGENT');
  await page.emulateMedia({media:'print'});await page.pdf({path:path.join(docs,'exports/Recu_Peage_DEMO_80mm.pdf'),width:'80mm',height:'250mm',printBackground:true});await page.emulateMedia({media:'screen'});
  await page.getByLabel('Largeur',{exact:true}).selectOption('58');await page.getByRole('button',{name:'Imprimer / PDF',exact:true}).click();await page.getByText('DUPLICATA',{exact:true}).waitFor();
  await page.emulateMedia({media:'print'});await page.pdf({path:path.join(docs,'exports/Recu_Peage_DEMO_58mm.pdf'),width:'58mm',height:'250mm',printBackground:true});await page.emulateMedia({media:'screen'});
  await page.getByRole('button',{name:'← Retour',exact:true}).click();await page.getByRole('button',{name:'Ticket suivant',exact:true}).click();
  await lookup(refs[1]);await page.getByLabel('Mode d’encaissement',{exact:true}).selectOption('DEMO_DIGITAL');await page.getByRole('button',{name:/^Confirmer 5/}).click();await page.getByRole('link',{name:'ouvrir l’instrument fictif de paiement'}).waitFor();
  const payerPromise=ctx.waitForEvent('page');await page.getByRole('link',{name:'ouvrir l’instrument fictif de paiement'}).click();const payer=await payerPromise;await payer.getByRole('button',{name:'Autoriser le paiement fictif'}).click();await payer.getByText('Autorisation fictive confirmée',{exact:true}).waitFor();await screenshot(payer,'PEAGE-06','Confirmation du payeur fictif, distincte de l’agent','Payeur de démonstration');await payer.close();
  await page.getByRole('button',{name:'Vérifier le statut',exact:true}).click();await page.getByText('Paiement confirmé en démonstration.',{exact:true}).waitFor();
  const afterDigital=await page.evaluate(async()=>fetch('/api/peage/history').then(r=>r.json()));const digital=afterDigital.data.find(a=>a.ticket===refs[1]);assert(digital.receiptUrl);
  await page.getByRole('button',{name:'Ticket suivant',exact:true}).click();await lookup(refs[2]);await page.getByLabel('Je confirme la remise des espèces dans le scénario fictif.').check();
  let postCount=0;await page.route('**/api/peage/attempts',async route=>{postCount++;await route.fetch();await route.abort('failed');});await page.getByRole('button',{name:/^Confirmer 5/}).click();await page.getByText('Paiement confirmé en démonstration.',{exact:true}).waitFor();await page.unroute('**/api/peage/attempts');assert.equal(postCount,1);
  await screenshot(page,'PEAGE-07','Reprise après réponse réseau perdue, sans second paiement','TOLL_AGENT');
  const beforeClose=await page.evaluate(async()=>fetch('/api/peage/history').then(r=>r.json()));const cashMinor=beforeClose.data.filter(a=>a.shiftId===first.shiftId&&a.paymentStatus==='CONFIRMED'&&a.method!=='DEMO_DIGITAL').reduce((sum,a)=>{const [whole,fraction='00']=a.total.split('.');return sum+BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));},0n);const counted=(cashMinor/100n).toString()+'.'+(cashMinor%100n).toString().padStart(2,'0');
  await page.getByRole('button',{name:'Caisse',exact:true}).click();await page.getByLabel('Espèces déclarées (CDF)',{exact:true}).fill(counted);await page.getByRole('button',{name:'Soumettre au superviseur'}).click();await page.getByText('Caisse soumise au contrôle.',{exact:false}).waitFor();await screenshot(page,'PEAGE-08','Déclaration et remise de caisse','TOLL_AGENT');
  await page.getByRole('button',{name:'Déconnexion',exact:true}).click();await login(2);await page.getByRole('button',{name:'Caisse',exact:true}).click();await page.getByRole('button',{name:'Contrôler la remise',exact:true}).last().click();
  await page.getByLabel('Espèces effectivement remises (CDF)',{exact:true}).fill(counted);await page.getByLabel('Constat et motif du contrôle',{exact:true}).fill('Comptage fictif conforme et dépôt de démonstration rapproché');await page.getByLabel('Simuler la confirmation du dépôt bancaire').check();await page.getByRole('button',{name:'Valider la clôture'}).click();await page.getByRole('heading',{name:'Contrôler et clôturer'}).waitFor({state:'hidden'});await screenshot(page,'PEAGE-09','Clôture contrôlée et écarts conservés','TOLL_SUPERVISOR');
  await page.getByRole('button',{name:'Historique',exact:true}).click();
  for(const reference of refs.slice(0,3)){const row=page.getByRole('row').filter({hasText:reference});await row.getByRole('button',{name:'Régler · démo',exact:true}).click();await row.getByRole('button',{name:'Régler · démo',exact:true}).waitFor({state:'hidden'});}
  await page.setViewportSize({width:1280,height:800});await screenshot(page,'PEAGE-10','Supervision des règlements distincts des paiements','TOLL_SUPERVISOR');await page.setViewportSize({width:430,height:932});
  await page.getByRole('button',{name:'Déconnexion',exact:true}).click();await login(3);await page.getByRole('button',{name:'Contrôle',exact:true}).click();await page.getByLabel('Jeton ou URL du reçu',{exact:true}).fill(first.receiptUrl);await page.getByRole('button',{name:'Contrôler et consommer le passage',exact:true}).click();await page.getByText('Contrôle enregistré ; aucune barrière matérielle commandée.',{exact:true}).waitFor();await screenshot(page,'PEAGE-11','Contrôle de passage authentifié à usage unique','TOLL_CONTROLLER');
  await page.getByLabel('Jeton ou URL du reçu',{exact:true}).fill(first.receiptUrl);await page.getByRole('button',{name:'Contrôler et consommer le passage',exact:true}).click();await page.getByRole('alert').filter({hasText:/déjà consommé/}).waitFor();
  const publicContext=await context({width:430,height:932}),publicPage=await publicContext.newPage();await publicPage.goto(first.receiptUrl);await publicPage.getByRole('heading',{name:'Reçu confirmé'}).waitFor();await publicPage.getByText('Consommé',{exact:true}).waitFor();await screenshot(publicPage,'PEAGE-12','Vérification publique du statut actuel','Visiteur sans compte');
  assert.equal(await publicPage.locator('body').innerText().then(t=>t.includes(credentials.operators[0].operator.phone)),false);
  await publicContext.setOffline(true);await publicPage.getByText('Hors ligne : le statut actuel ne peut pas être confirmé.',{exact:true}).waitFor();assert.equal(await publicPage.getByRole('heading',{name:'Reçu confirmé'}).count(),0);await publicContext.setOffline(false);
  await page.getByRole('button',{name:'Déconnexion',exact:true}).click();await login(2);await page.getByRole('button',{name:'Historique',exact:true}).click();const digitalRow=page.getByRole('row').filter({hasText:refs[1]});page.once('dialog',dialog=>dialog.accept('Remboursement de démonstration demandé et autorisé'));await digitalRow.getByRole('button',{name:'Rembourser · démo',exact:true}).click();await digitalRow.getByText('Remboursé',{exact:true}).waitFor();
  await publicPage.goto(digital.receiptUrl);await publicPage.getByRole('heading',{name:'Reçu remboursé'}).waitFor();await screenshot(publicPage,'PEAGE-13','Reçu remboursé : statut public mis à jour','Visiteur sans compte');
  const adminContext=await context({width:1280,height:900});await adminContext.addCookies([{name:'mbongo_admin_session',value:adminToken,domain:'127.0.0.1',path:'/api/proxy',httpOnly:true,sameSite:'Strict'}]);const adminPage=await adminContext.newPage();adminPage.on('pageerror',e=>errors.push(e.message));await adminPage.goto(origin+'/toll-admin');await adminPage.getByRole('heading',{name:'Administration du Péage'}).waitFor();await adminPage.getByRole('heading',{name:'Routes Démo CDF',exact:true}).waitFor();await screenshot(adminPage,'PEAGE-14','Entreprises et rattachements à vérifier','Administrateur CADECO fictif');
  await adminPage.getByRole('button',{name:'Agents',exact:true}).click();await screenshot(adminPage,'PEAGE-15','Habilitations dédiées et mots de passe individuels','Administrateur CADECO fictif');
  await adminPage.getByRole('button',{name:'Opérations',exact:true}).click();await screenshot(adminPage,'PEAGE-16','Back-office : suivi des opérations Péage','Administrateur CADECO fictif');
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(docs,'verification/captures.json'),JSON.stringify(catalog,null,2)+'\n');
  fs.writeFileSync(path.join(stage,'browser-tests.json'),JSON.stringify({mode:'ISOLATED_LOCAL_DEMO',actualBrowserToDatabase:true,scenarios:['dedicated login and mandatory password change','open shift and authoritative ticket lookup','camera fallback','unknown ticket rejected','cash confirmed separately from bank settlement','receipt and 58/80mm PDF','payer authorization separate from operator','lost successful response recovered without another payment','cash declaration and dual-person close','funded simulated bank settlement','unique authenticated passage','public privacy and offline uncertainty','refund reflected in public verification','backoffice company and operator supervision'],captures:catalog.length,jsErrors:errors,hardwareTested:false,realPayments:false},null,2)+'\n');
  console.log('PASS real browser → BFF → API → PostgreSQL; '+catalog.length+' captures, PDF receipts 58/80mm.');
 }catch(e){await page.screenshot({path:path.join(stage,'ui-failure.png'),fullPage:true});throw e;}finally{await browser.close();}
}
main().catch(e=>{console.error(e.stack);process.exitCode=1;});
