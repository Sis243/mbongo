const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),crypto=require('crypto');
const {chromium}=require('playwright');
const stage=path.resolve(__dirname,'../../.release/toll-20261118');
const c=JSON.parse(fs.readFileSync(path.join(stage,'ACCES_TEST_EN_LIGNE_PRIVES.json'))),origin='https://mbongo-peage-test.vercel.app';
async function main(){const browser=await chromium.launch();try{
 const session=path.join(stage,'cloud-receipt-session-private.json');const reuse=process.env.TOLL_REUSE_RECEIPT_SESSION==='true'&&fs.existsSync(session);
 const context=await browser.newContext({viewport:{width:430,height:932},locale:'fr-FR',...(reuse?{storageState:session}:{})}),page=await context.newPage();page.setDefaultTimeout(60000);
 if(!reuse){
 await page.goto(origin+'/peage');await page.getByLabel('Téléphone',{exact:true}).fill(c.operators[0].operator.phone);await page.getByLabel('Mot de passe',{exact:true}).fill(c.operators[0].temporaryPassword);await page.getByRole('button',{name:'Accéder au Péage',exact:true}).click();await page.getByRole('heading',{name:'Créer votre mot de passe'}).waitFor();await page.getByLabel('Mot de passe temporaire',{exact:true}).fill(c.operators[0].temporaryPassword);await page.getByLabel('Nouveau mot de passe',{exact:true}).fill(crypto.randomBytes(20).toString('base64url'));await page.getByRole('button',{name:'Enregistrer et continuer'}).click();await page.getByRole('heading',{name:/Bonjour/}).waitFor();
 await context.storageState({path:session});
 }else{await page.goto(origin+'/peage');await page.getByRole('heading',{name:/Bonjour/}).waitFor();}
 if(process.env.TOLL_RECEIPT_LOCAL_CSS==='true')await page.addStyleTag({content:fs.readFileSync(path.resolve(__dirname,'../app/peage/peage.css'),'utf8')});
 const history=await page.evaluate(()=>fetch('/api/peage/history').then(r=>r.json()));const a=history.data.find(x=>x.paymentStatus==='CONFIRMED'&&x.currency==='CDF');assert(a);
 await page.getByRole('button',{name:'Historique',exact:true}).click();await page.getByRole('row').filter({hasText:a.ticket}).getByRole('button',{name:'Reçu',exact:true}).click();await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Imprimer / PDF'&&!b.disabled));
 await page.locator('img.qr').evaluate(img=>img.complete&&img.naturalWidth>0?Promise.resolve():new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('QR unavailable'))}));
 const height=await page.locator('article.receipt').evaluate(e=>e.getBoundingClientRect().height);assert(height<550,'Expected approximately half-height receipt, got '+height);
 await page.locator('article.receipt').screenshot({path:path.join(stage,'cloud-receipt-compact.png')});
 for(const width of ['58','80']){await page.getByLabel('Largeur',{exact:true}).selectOption(width);await page.emulateMedia({media:'print'});await page.pdf({path:path.join(stage,'Recu_Peage_Compact_'+width+'mm.pdf'),printBackground:true,preferCSSPageSize:true});await page.emulateMedia({media:'screen'});}
 const current=await page.evaluate(id=>fetch('/api/peage/attempts/'+id).then(r=>r.json()),a.id);assert.equal(current.receiptReference,a.receiptReference);assert.equal(current.receiptUrl,a.receiptUrl);
 fs.writeFileSync(path.join(stage,'cloud-receipt-compact.json'),JSON.stringify({screenHeight:height,viewport:430,paperHeightMm:120,paperWidthsMm:[58,80],samePayment:true,sameQr:true,realPayment:false},null,2));
 console.log('PASS compact receipt '+height+'px, 58/80 × 120mm PDF, same payment and QR.');
 }finally{await browser.close();}}
main().catch(e=>{console.error(e.stack);process.exitCode=1});
