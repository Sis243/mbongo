import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { ValidationPipe, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import request = require('supertest');
import { PrismaService } from '../src/prisma/prisma.service';
import { BusinessApplicationsService } from '../src/business-applications/business-applications.service';
import { BusinessApplicationsController, BusinessApplicationsAdminController } from '../src/business-applications/business-applications.controller';
import { BackofficeController } from '../src/backoffice/backoffice.controller';
import { BackofficeService } from '../src/backoffice/backoffice.service';
import { KycService } from '../src/kyc/kyc.service';
import { KycController } from '../src/kyc/kyc.controller';
import { InboxService } from '../src/inbox/inbox.service';
import { FaqService } from '../src/faq/faq.service';
import { SupportService } from '../src/support/support.service';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { AdminJwtGuard } from '../src/admin-auth/guards/admin-jwt.guard';
import { AdminPermissionGuard } from '../src/admin-auth/guards/admin-permission.guard';
import { requireCashAgent, requireMerchant } from '../src/common/business-access';

const reviewer = { sid: 'qa-reviewer-session', sub: 'direction-a', phone: '+243999999999', roles: [], permissions: ['REVIEW_BUSINESS_APPLICATIONS','REVIEW_KYC','MANAGE_SETTINGS'], type: 'admin' as const };
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000b49444154789c636000020000050001a5f645400000000049454e44ae426082','hex');
const sample = () => ({ fieldname: 'file', originalname: 'fixture.png', buffer: png, mimetype: 'application/octet-stream', size: png.length });

async function main() {
  const raw = process.env.QA_DATABASE_URL;
  if (!raw) throw new Error('QA_DATABASE_URL required');
  const url = new URL(raw);
  if (url.hostname !== '127.0.0.1' || url.port !== '54331' || !/^\/mbongo_business_qa(?:_\d+)?$/.test(url.pathname)) throw new Error('Only isolated local business QA database is allowed');
  for (const key of ['DATABASE_URL','MBONGO_URL','DATABASE_URL_UNPOOLED','MBONGO_URL_UNPOOLED']) process.env[key] = raw;
  delete process.env.FIREBASE_SERVICE_ACCOUNT;
  delete process.env.ADMIN_REVIEW_EMAIL;
  const db = new PrismaService(); await db.$connect();
  try {
    if (process.argv.includes('--seed-legacy')) {
      assert.equal(await db.user.count(), 0, 'Requires empty QA database; never deletes existing users');
      for (const [id, phone] of [['legacy-agent','+243000000001'],['legacy-merchant','+243000000002'],['ambiguous','+243000000003']]) await db.user.create({ data: { id, phone, name: id, pinHash: 'fictitious-not-a-login', wallet: { create: {} } } });
      for (const [code, phone] of [['LEGACY','+243000000001'],['AMB1','+243000000003'],['AMB2','+243000000003'],['ORPHAN','+243000000004']]) await db.cashAgent.create({ data: { code, phone, name: code, status: 'ACTIVE' } });
      await db.merchant.create({ data: { name: 'Legacy merchant', phone: '+243000000002', status: 'ACTIVE' } });
      console.log('PASS seeded fictitious legacy fixtures before migration'); return;
    }
    assert.equal(await db.businessApplication.count({ where: { legacyApproval: true } }), 2);
    await requireCashAgent(db, 'legacy-agent'); await requireMerchant(db, 'legacy-merchant');
    await assert.rejects(requireCashAgent(db, 'ambiguous'));
    console.log('PASS real migration: preserves only unambiguous existing administration activations');

    const business = new BusinessApplicationsService(db);
    const deliveries: string[] = [];
    const fcm = { send: async (body: { body: string }) => { deliveries.push(body.body); return { sent: 1, failed: 0 }; } };
    const email = { sendKycStatusEmail: async (_email: string, _name: string, _status: string, reason?: string) => { if (reason) deliveries.push(reason); } };
    const sms = { send: async (_phone: string, body: string) => { deliveries.push(body); } };
    const inbox = new InboxService(db);
    const backoffice = new BackofficeService(db, {} as never, fcm as never, inbox, email as never, sms as never);
    const kyc = new KycService(db, fcm as never, inbox, undefined as never, undefined as never);
    await db.user.create({ data: { id: 'new-client', phone: '+243000000004', name: 'New client', email: 'fixture@example.invalid', pinHash: 'fictitious', fcmToken: 'fixture-token-never-sent', wallet: { create: {} } } });
    await db.user.create({ data: { id: 'other-client', phone: '+243000000005', name: 'Other client', pinHash: 'fictitious', wallet: { create: {} } } });
    assert.deepEqual((await business.mine('new-client')).roles, ['CLIENT']);
    await assert.rejects(requireCashAgent(db, 'new-client'));
    await assert.rejects(requireMerchant(db, 'new-client'));
    await assert.rejects(business.create('new-client','AGENT','Activité','Adresse'), /publier/);
    console.log('PASS new registration never inherits a preexisting agent record with the same phone');

    const module = await Test.createTestingModule({ controllers: [BusinessApplicationsController,BusinessApplicationsAdminController,BackofficeController,KycController], providers: [
      Reflector, AdminPermissionGuard, { provide: BusinessApplicationsService, useValue: business }, { provide: BackofficeService, useValue: backoffice }, { provide: KycService, useValue: kyc },
      { provide: FaqService, useValue: {} }, { provide: SupportService, useValue: {} },
    ] })
      .overrideGuard(JwtAuthGuard).useValue({ canActivate(context: any) { const req = context.switchToHttp().getRequest(); if (!req.headers['x-qa-user']) throw new UnauthorizedException(); req.user = { userId: req.headers['x-qa-user'] }; return true; } })
      .overrideGuard(AdminJwtGuard).useValue({ canActivate(context: any) { const req = context.switchToHttp().getRequest(); if (!req.headers['x-qa-admin']) throw new UnauthorizedException(); req.admin = { ...reviewer, sub: req.headers['x-qa-admin'], permissions: String(req.headers['x-qa-permissions'] ?? '').split(',') }; return true; } }).compile();
    const app = module.createNestApplication(); app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })); await app.init();
    const http = request(app.getHttpServer());
    const asUser = { 'x-qa-user': 'new-client' };
    const asAdmin = { 'x-qa-admin': reviewer.sub, 'x-qa-permissions': reviewer.permissions.join(',') };
    try {
      await http.get('/business-applications/me').expect(401);
      await http.get('/backoffice/business-applications').set('x-qa-admin','limited').expect(403);
      await http.post('/backoffice/business-applications/anything/review').set(asUser).send({ decision:'APPROVE', reason:'forged', documentsReviewed:true }).expect(401);
      await http.post('/business-applications').set(asUser).send({ role:'AGENT', businessName:'Activité', location:'Adresse', status:'APPROVED' }).expect(400);
      const policy = { enabled: true, conditions: 'Conditions fictives de la direction pour le test uniquement.', documents: [{ id:'identity', label:'Pièce fictive exigée' }] };
      await business.updatePolicy('AGENT',policy,reviewer);
      const draft = await business.create('new-client','AGENT','Activité fictive','Adresse fictive');
      await assert.rejects(business.submit(draft.id,'new-client',true), /pièces/);
      await assert.rejects(business.upload(draft.id,'other-client','identity',sample()));
      await assert.rejects(business.upload(draft.id,'new-client','identity',{...sample(), buffer: Buffer.from('<html>not a document</html>'), size: 27, mimetype:'image/png'}));
      const upload = await http.post(`/business-applications/${draft.id}/documents/identity`).set(asUser).attach('file',png,{filename:'fixture.png',contentType:'image/png'}).expect(201);
      const documentId = upload.body.id as string; assert.ok(documentId); assert.equal(upload.body.content,undefined);
      await http.get(`/business-applications/documents/${documentId}`).set('x-qa-user','other-client').expect(404);
      await http.get(`/backoffice/business-applications/documents/${documentId}`).set('x-qa-admin','limited').expect(403);
      await http.get(`/backoffice/business-applications/documents/${documentId}`).set(asAdmin).expect('Content-Type',/application\/octet-stream/).expect(200);
      await business.submit(draft.id,'new-client',true);
      assert.deepEqual((await business.mine('new-client')).roles,['CLIENT']);
      await assert.rejects(business.upload(draft.id,'new-client','identity',sample()),/modifié/);
      await assert.rejects(business.review(draft.id,'APPROVE','Dossier vérifié',true,reviewer),/chaque pièce/);
      await http.patch(`/backoffice/business-applications/${draft.id}/documents/${documentId}/review`).set(asAdmin).send({status:'VERIFIED'}).expect(200);
      await assert.rejects(business.review(draft.id,'APPROVE','Dossier vérifié',true,reviewer),/KYC/);
      await assert.rejects(business.review(draft.id,'APPROVE','Dossier vérifié',true,{...reviewer,phone:'+243000000004'}),/propre/);
      console.log('PASS HTTP authorization, upload magic checks, private attachments, immutable submitted documents and no automatic role grant');

      await http.post('/kyc/me/submit').set(asUser).send({documentType:'Passeport',frontUrl:'https://example.invalid/file.png'}).expect(400);
      const first = await kyc.submitUpload('new-client','Carte nationale',{front:sample(),back:sample(),selfie:sample()});
      const selfie = first.documents.find(doc => doc.side === 'SELFIE')!;
      assert.equal((first.documents[0] as any).fileUrl,undefined);
      await http.get(`/backoffice/kyc/${first.id}/documents/${selfie.id}`).set(asAdmin).expect(200);
      assert.equal((await db.kycDocument.findUniqueOrThrow({where:{id:selfie.id}})).reviewStatus,'PENDING');
      await http.patch(`/backoffice/kyc/${first.id}/review`).set(asAdmin).send({status:'APPROVED',userType:'AGENT'}).expect(400);
      await http.patch(`/backoffice/kyc/${first.id}/review`).set(asAdmin).send({status:'APPROVED'}).expect(400);
      const cause = 'Le nom et le numéro sur la feuille du selfie sont illisibles. Reprenez une photo nette.';
      await http.patch(`/backoffice/kyc/${first.id}/documents/${selfie.id}/review`).set(asAdmin).send({status:'REJECTED',reason:cause}).expect(200);
      await http.patch(`/backoffice/kyc/${first.id}/review`).set(asAdmin).send({status:'REJECTED',rejectionReason:cause,rejectedDocumentIds:[selfie.id]}).expect(200);
      const rejected = await db.kycSubmission.findUniqueOrThrow({where:{id:first.id}});
      assert.equal(rejected.rejectionReason,`Selfie : ${cause}`);
      const notification = await db.userInboxItem.findFirstOrThrow({where:{userId:'new-client',type:'KYC_REJECTED'}});
      assert.equal(notification.body,`Selfie : ${cause}`); assert.ok(deliveries.filter(text=>text.includes(cause)).length>=3);
      assert.equal((await kyc.getLatestForUser('new-client'))!.rejectionReason,`Selfie : ${cause}`);
      assert.deepEqual((await business.mine('new-client')).roles,['CLIENT']);
      console.log('PASS KYC: opening a file never verifies it; explicit per-piece rejection reaches saved customer status, inbox, and mocked push/email/SMS');

      const second = await kyc.submitUpload('new-client','Carte nationale',{front:sample(),back:sample(),selfie:sample()});
      for (const doc of second.documents) await http.patch(`/backoffice/kyc/${second.id}/documents/${doc.id}/review`).set(asAdmin).send({status:'VERIFIED'}).expect(200);
      const checked = await http.get('/backoffice/kyc').set(asAdmin).expect(200);
      assert.ok(checked.body.find((row:any)=>row.id===second.id).documents.every((doc:any)=>doc.verifiedForReviewer));
      await assert.rejects(backoffice.reviewKycSubmission(second.id,{status:'APPROVED'},{...reviewer,sub:'another-reviewer'}),/chaque pièce/);
      await http.patch(`/backoffice/kyc/${second.id}/review`).set(asAdmin).send({status:'APPROVED',userType:'CLIENT'}).expect(200);
      assert.deepEqual((await business.mine('new-client')).roles,['CLIENT']);
      const reviews = await Promise.allSettled([business.review(draft.id,'APPROVE','Toutes les pièces sont vérifiées.',true,reviewer),business.review(draft.id,'APPROVE','Toutes les pièces sont vérifiées.',true,reviewer)]);
      assert.equal(reviews.filter(result=>result.status==='fulfilled').length,1);
      assert.equal((await business.mine('new-client')).defaultRole,'CLIENT');
      assert.deepEqual((await business.mine('new-client')).roles,['CLIENT','AGENT']); await requireCashAgent(db,'new-client');
      assert.equal(await db.auditLog.count({where:{action:'BUSINESS_APPLICATION_APPROVED',entityId:draft.id}}),1);
      assert.equal(await db.cashAgent.count({where:{phone:'+243000000004'}}),1);
      await db.cashAgent.updateMany({where:{phone:'+243000000004'},data:{status:'SUSPENDED'}});
      await assert.rejects(requireCashAgent(db,'new-client'));
      console.log('PASS manual checks persist per reviewer; KYC alone remains CLIENT; one direction approval grants AGENT; suspension still blocks operations');

      await business.updatePolicy('MERCHANT',policy,reviewer);
      const merchant = await business.create('other-client','MERCHANT','Commerce fictif','Adresse fictive');
      await business.upload(merchant.id,'other-client','identity',sample()); await business.submit(merchant.id,'other-client',true);
      await business.updatePolicy('MERCHANT',{...policy,conditions:'Nouvelles conditions fictives de la direction.'},reviewer);
      await assert.rejects(business.review(merchant.id,'APPROVE','Contrôle complet.',true,reviewer),/conditions ont changé/);
      await business.review(merchant.id,'REJECT','Conditions modifiées : transmettez un nouveau dossier.',false,reviewer);
      assert.deepEqual((await business.mine('other-client')).roles,['CLIENT']);
      assert.equal(String((await db.wallet.aggregate({_sum:{balance:true,usdBalance:true}}))._sum.balance),String(0));
      assert.equal(String((await db.wallet.aggregate({_sum:{balance:true,usdBalance:true}}))._sum.usdBalance),String(0));
      console.log('PASS changed direction conditions block pending approvals; precise rejection preserves client-only access; wallets unchanged');
    } finally { await app.close(); }
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error); process.exitCode=1; });
