import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { financialTransaction } from '../common/financial-transaction';
import type { AdminJwtPayload } from '../admin-auth/admin-auth.types';
import type { KycUploadedFile } from '../kyc/kyc-file.types';
import { validateKycFile } from '../kyc/validate-file';
import { sameAccountPhone } from '../common/same-account-phone';
import { exactNonNegativeAmount } from '../common/money';
import { nextCashAgentCode } from '../common/cash-agent-code';

export type BusinessRole = 'AGENT' | 'MERCHANT';
export type BusinessPolicy = { enabled: boolean; conditions: string; documents: { id: string; label: string }[] };
const documentSelect = { id: true, requirementId: true, fileName: true, mimeType: true, size: true, createdAt: true, reviewStatus: true, reviewedBy: true, reviewedAt: true, reviewReason: true };
const role = (value: string): BusinessRole => {
  if (!['AGENT', 'MERCHANT'].includes(value)) throw new BadRequestException('Type de compte invalide');
  return value as BusinessRole;
};
const key = (value: string) => `business_application_policy:${role(value)}`;
const fingerprint = (policy: BusinessPolicy) => createHash('sha256').update(JSON.stringify(policy)).digest('hex');

export function sameBusinessRequirements(current: BusinessPolicy, snapshot: BusinessPolicy) {
  if (fingerprint(current) === fingerprint(snapshot)) return true;
  // Earlier admin forms regenerated requirement IDs even when the agreement
  // was unchanged. Keep the applicant's attachment IDs and immutable snapshot.
  const labels = current.documents.map(doc => doc.label);
  return current.enabled && snapshot.enabled && current.conditions === snapshot.conditions &&
    new Set(labels).size === labels.length && labels.length === snapshot.documents.length &&
    labels.every((label, index) => label === snapshot.documents[index].label);
}

export function validateBusinessPolicy(value: BusinessPolicy): BusinessPolicy {
  if (typeof value?.enabled !== 'boolean' || typeof value.conditions !== 'string' || value.conditions.trim().length < 10 || value.conditions.length > 4000 || !Array.isArray(value.documents) || value.documents.length < 1 || value.documents.length > 8) throw new BadRequestException('Définissez les conditions et entre 1 et 8 pièces obligatoires');
  const ids = new Set<string>();
  const documents = value.documents.map(doc => {
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(doc?.id) || typeof doc.label !== 'string' || !doc.label.trim() || doc.label.length > 150 || ids.has(doc.id)) throw new BadRequestException('Liste des pièces invalide');
    ids.add(doc.id); return { id: doc.id, label: doc.label.trim() };
  });
  return { enabled: value.enabled, conditions: value.conditions.trim(), documents };
}

@Injectable()
export class BusinessApplicationsService {
  constructor(private readonly db: PrismaService) {}

  async policies() {
    const rows = await this.db.appSetting.findMany({ where: { key: { in: [key('AGENT'), key('MERCHANT')] } } });
    return ['AGENT', 'MERCHANT'].map(value => {
      const row = rows.find(item => item.key === key(value));
      if (!row) return { role: value, configured: false, enabled: false, conditions: '', documents: [] };
      try { return { role: value, configured: true, ...validateBusinessPolicy(JSON.parse(row.value ?? 'null')) }; }
      catch { return { role: value, configured: false, enabled: false, conditions: 'Conditions indisponibles. Contactez la direction.', documents: [] }; }
    });
  }

  async updatePolicy(value: string, body: BusinessPolicy, admin: AdminJwtPayload) {
    const policy = validateBusinessPolicy(body); const setting = key(value);
    await financialTransaction(this.db, async tx => {
      const previous = await tx.appSetting.findUnique({ where: { key: setting } });
      await tx.appSetting.upsert({ where: { key: setting }, create: { key: setting, value: JSON.stringify(policy) }, update: { value: JSON.stringify(policy) } });
      await tx.auditLog.create({ data: { action: 'BUSINESS_POLICY_UPDATED', entityType: 'AppSetting', entityId: setting, metadata: JSON.stringify({ adminId: admin.sub, previous: previous?.value ?? null, policy }) } });
    });
    return { role: value, ...policy };
  }

  async mine(userId: string) {
    const applications = await this.db.businessApplication.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, include: { documents: { select: documentSelect } }, take: 50 });
    const user = await this.db.user.findUniqueOrThrow({ where: { id: userId } });
    const approved = await this.db.businessApplication.findMany({ where: { userId, status: 'APPROVED' }, select: { role: true } });
    const [agents, merchants] = await Promise.all([
      this.db.cashAgent.findMany({ where: { phone: user.phone, status: 'ACTIVE' }, take: 2 }),
      this.db.merchant.findMany({ where: { phone: user.phone }, take: 2 }),
    ]);
    return { defaultRole: 'CLIENT', applications: applications.map(app => ['APPROVED','REJECTED','CANCELLED'].includes(app.status) ? { ...app, documents: [] } : app), roles: ['CLIENT',
      ...(user.status === 'ACTIVE' && approved.some(a => a.role === 'AGENT') && agents.length === 1 && agents[0].status === 'ACTIVE' ? ['AGENT'] : []),
      ...(user.status === 'ACTIVE' && approved.some(a => a.role === 'MERCHANT') && merchants.length === 1 && merchants[0].status === 'ACTIVE' ? ['MERCHANT'] : []),
    ] };
  }

  async create(userId: string, value: string, businessName: string, location: string) {
    role(value);
    if (!businessName?.trim() || businessName.length > 120 || !location?.trim() || location.length > 200) throw new BadRequestException('Nom de l’activité et adresse obligatoires');
    const policy = (await this.policies()).find(p => p.role === value)!;
    if (!policy.configured || !policy.enabled) throw new BadRequestException('La direction doit publier les conditions avant l’ouverture des demandes');
    const snapshot = JSON.stringify(validateBusinessPolicy(policy));
    return financialTransaction(this.db, async tx => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      if (!user || user.status !== 'ACTIVE') throw new ForbiddenException('Compte actif obligatoire');
      const existing = await tx.businessApplication.findFirst({ where: { userId, role: value, status: { in: ['DRAFT', 'SUBMITTED', 'APPROVED'] } } });
      if (existing) {
        if (existing.status === 'DRAFT') return existing;
        throw new BadRequestException(existing.status === 'APPROVED' ? 'Ce statut a déjà été validé. Contactez la direction pour une réactivation.' : 'Un dossier est déjà en cours de revue');
      }
      return tx.businessApplication.create({ data: { userId, role: value, businessName: businessName.trim(), location: location.trim(), policySnapshot: snapshot } });
    });
  }

  private async owned(id: string, userId: string) {
    const app = await this.db.businessApplication.findFirst({ where: { id, userId }, include: { documents: { select: documentSelect } } });
    if (!app) throw new NotFoundException('Dossier introuvable');
    return app;
  }

  async upload(id: string, userId: string, requirementId: string, file: KycUploadedFile) {
    if (!file?.buffer?.length || file.size > 2 * 1024 * 1024) throw new BadRequestException('Pièce obligatoire, maximum 2 Mo');
    const bytes = file.buffer;
    const mimeType = bytes.subarray(0, 5).toString() === '%PDF-' ? 'application/pdf'
      : bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])) ? 'image/jpeg'
      : bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'image/png'
      : bytes.subarray(0, 4).toString() === 'RIFF' ? 'image/webp' : '';
    if (file.mimetype !== 'application/octet-stream' && file.mimetype !== mimeType) throw new BadRequestException('Type de pièce incohérent');
    validateKycFile({ ...file, mimetype: mimeType });
    return financialTransaction(this.db, async tx => {
      const app = await tx.businessApplication.findFirst({ where: { id, userId, status: 'DRAFT' } });
      if (!app) throw new BadRequestException('Ce dossier ne peut plus être modifié');
      const policy: BusinessPolicy = JSON.parse(app.policySnapshot);
      if (!policy.documents.some(doc => doc.id === requirementId)) throw new BadRequestException('Pièce non demandée dans ce dossier');
      const claim = await tx.businessApplication.updateMany({ where: { id, userId, status: 'DRAFT' }, data: { updatedAt: new Date() } });
      if (claim.count !== 1) throw new BadRequestException('Dossier déjà soumis');
      const data = { fileName: file.originalname.replace(/[\\/\x00-\x1f]/g, '_').slice(0,150), mimeType, size: file.size, content: new Uint8Array(bytes) };
      return tx.businessApplicationDocument.upsert({ where: { applicationId_requirementId: { applicationId: id, requirementId } }, create: { applicationId: id, requirementId, ...data }, update: data, select: documentSelect });
    });
  }

  async createAssisted(userId: string, value: string, name: string, location: string, admin: AdminJwtPayload) {
    const app = await this.create(userId, value, name, location);
    await this.db.auditLog.create({ data: { action: 'BUSINESS_APPLICATION_ASSISTED', entityType: 'BusinessApplication', entityId: app.id, metadata: JSON.stringify({ adminId: admin.sub, userId }) } });
    return app;
  }

  async uploadAssisted(id: string, requirementId: string, file: KycUploadedFile, admin: AdminJwtPayload) {
    const app = await this.db.businessApplication.findUniqueOrThrow({ where: { id } });
    const document = await this.upload(id, app.userId, requirementId, file);
    await this.db.auditLog.create({ data: { action: 'BUSINESS_DOCUMENT_ATTACHED_BY_ADMIN', entityType: 'BusinessApplicationDocument', entityId: document.id, metadata: JSON.stringify({ adminId: admin.sub, applicationId: id }) } });
    return document;
  }

  async submitAssisted(id: string, accepted: boolean, admin: AdminJwtPayload) {
    const app = await this.db.businessApplication.findUniqueOrThrow({ where: { id } });
    return this.submit(id, app.userId, accepted, admin.sub);
  }

  async submit(id: string, userId: string, accepted: boolean, assistedBy?: string) {
    if (accepted !== true) throw new BadRequestException('Acceptez les conditions de la direction');
    return financialTransaction(this.db, async tx => {
      const app = await tx.businessApplication.findFirst({ where: { id, userId }, include: { documents: { select: documentSelect } } });
      if (!app) throw new NotFoundException('Dossier introuvable');
      if (app.status === 'SUBMITTED') return { status: app.status };
      if (app.status !== 'DRAFT') throw new BadRequestException('Dossier non modifiable');
      const current = await tx.appSetting.findUnique({ where: { key: key(app.role) } });
      const policy = current ? validateBusinessPolicy(JSON.parse(current.value ?? 'null')) : null;
      const snapshot = validateBusinessPolicy(JSON.parse(app.policySnapshot));
      if (!policy?.enabled || !sameBusinessRequirements(policy, snapshot)) throw new BadRequestException('Les conditions ont changé. Annulez ce brouillon et ouvrez un nouveau dossier.');
      if (!snapshot.documents.every(doc => app.documents.some(file => file.requirementId === doc.id))) throw new BadRequestException('Joignez toutes les pièces obligatoires');
      const result = await tx.businessApplication.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'SUBMITTED', submittedAt: new Date() } });
      if (result.count !== 1) throw new BadRequestException('Dossier déjà soumis');
      await tx.auditLog.create({ data: { actorUserId: assistedBy ? undefined : userId, action: 'BUSINESS_APPLICATION_SUBMITTED', entityType: 'BusinessApplication', entityId: id, metadata: JSON.stringify({ role: app.role, documentIds: app.documents.map(d => d.id), policyHash: fingerprint(snapshot), currentPolicyHash: fingerprint(policy), conditionsAccepted: true, ...(assistedBy ? { assistedBy, acceptanceAttestedByAdmin: true } : {}) }) } });
      return { status: 'SUBMITTED' };
    });
  }

  async cancel(id: string, userId: string) {
    const app = await this.owned(id, userId);
    if (app.status !== 'DRAFT') throw new BadRequestException('Seul un brouillon peut être annulé');
    const result = await this.db.businessApplication.updateMany({ where: { id, userId, status: 'DRAFT' }, data: { status: 'CANCELLED' } });
    if (result.count !== 1) throw new BadRequestException('Dossier déjà soumis');
    return { status: 'CANCELLED' };
  }

  async list(status = 'SUBMITTED', reviewerId?: string) {
    if (!['SUBMITTED','ALL','APPROVED','REJECTED','DRAFT','CANCELLED'].includes(status)) throw new BadRequestException('Statut invalide');
    const rows = await this.db.businessApplication.findMany({ where: status === 'ALL' ? {} : { status }, orderBy: { createdAt: status === 'SUBMITTED' ? 'asc' : 'desc' }, take: 100, include: { user: { select: { id: true, name: true, phone: true, status: true, kycSubmissions: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true } } } }, documents: { select: documentSelect } } });
    return rows.map(app => ({ ...app, documents: app.documents.map(doc => ({ ...doc, verifiedForReviewer: doc.reviewStatus === 'VERIFIED' && doc.reviewedBy === reviewerId })) }));
  }

  async getForReview(id: string, reviewerId: string) {
    const app = await this.db.businessApplication.findUnique({ where: { id }, include: { user: { select: { id: true, name: true, phone: true, status: true, kycSubmissions: { orderBy: { createdAt: 'desc' }, take: 1, select: { status: true } } } }, documents: { select: documentSelect } } });
    if (!app) throw new NotFoundException('Dossier introuvable');
    const agents = app.role === 'AGENT' ? await this.db.cashAgent.findMany({ where: { phone: app.user.phone, status: 'ACTIVE' }, take: 2, select: { id: true, code: true } }) : [];
    return { ...app, agent: agents.length === 1 ? agents[0] : null, documents: app.documents.map(doc => ({ ...doc, verifiedForReviewer: doc.reviewStatus === 'VERIFIED' && doc.reviewedBy === reviewerId })) };
  }

  async reviewDocument(id: string, documentId: string, status: string, reason: string | undefined, admin: AdminJwtPayload) {
    if (!['VERIFIED','REJECTED'].includes(status) || (status === 'REJECTED' && (!reason?.trim() || reason.trim().length < 10 || reason.length > 500))) throw new BadRequestException('Vérification et motif précis obligatoires');
    return financialTransaction(this.db, async tx => {
      const app = await tx.businessApplication.findUnique({ where: { id } });
      if (!app || app.status !== 'SUBMITTED') throw new BadRequestException('Le dossier n’est pas en attente de vérification');
      const doc = await tx.businessApplicationDocument.findFirst({ where: { id: documentId, applicationId: id } });
      if (!doc) throw new NotFoundException('Pièce introuvable');
      await tx.businessApplication.update({ where: { id }, data: { updatedAt: new Date() } });
      const updated = await tx.businessApplicationDocument.update({ where: { id: documentId }, data: { reviewStatus: status, reviewReason: status === 'REJECTED' ? reason!.trim() : null, reviewedBy: admin.sub, reviewedAt: new Date() }, select: documentSelect });
      await tx.auditLog.create({ data: { action: 'BUSINESS_DOCUMENT_REVIEWED', entityType: 'BusinessApplicationDocument', entityId: documentId, metadata: JSON.stringify({ adminId: admin.sub, status, reason: updated.reviewReason }) } });
      return { ...updated, verifiedForReviewer: status === 'VERIFIED' };
    });
  }

  async document(documentId: string, userId?: string, adminId?: string) {
    const doc = await this.db.businessApplicationDocument.findFirst({ where: { id: documentId, ...(userId ? { application: { userId, status: { in: ['DRAFT','SUBMITTED'] } } } : {}) } });
    if (!doc) throw new NotFoundException('Pièce introuvable');
    if (adminId) await this.db.auditLog.create({ data: { action: 'BUSINESS_DOCUMENT_DOWNLOADED', entityType: 'BusinessApplicationDocument', entityId: documentId, metadata: JSON.stringify({ adminId, applicationId: doc.applicationId }) } });
    return doc;
  }

  async review(id: string, decision: string, reason: string, documentsReviewed: boolean, admin: AdminJwtPayload, settings: { agentCode?: string; dailyCashInLimit?: number; dailyCashOutLimit?: number } = {}) {
    if (!['APPROVE', 'REJECT'].includes(decision) || !reason?.trim() || reason.length > 1000) throw new BadRequestException('Décision et motif obligatoires');
    if (decision === 'APPROVE' && documentsReviewed !== true) throw new BadRequestException('Confirmez l’examen de toutes les pièces');
    return financialTransaction(this.db, async tx => {
      const app = await tx.businessApplication.findUnique({ where: { id }, include: { user: true, documents: { select: documentSelect } } });
      if (!app || app.status !== 'SUBMITTED' || app.legacyApproval) throw new BadRequestException('Aucun dossier en attente de décision');
      if (sameAccountPhone(app.user.phone, admin.phone)) throw new ForbiddenException('La validation de son propre dossier est interdite');
      if (decision === 'APPROVE') {
        if (app.user.status !== 'ACTIVE') throw new BadRequestException('Compte utilisateur non actif');
        const row = await tx.appSetting.findUnique({ where: { key: key(app.role) } });
        const policy = row ? validateBusinessPolicy(JSON.parse(row.value ?? 'null')) : null;
        const snapshot = validateBusinessPolicy(JSON.parse(app.policySnapshot));
        if (!policy?.enabled || !sameBusinessRequirements(policy, snapshot)) throw new BadRequestException('Les conditions ont changé : demandez un nouveau dossier');
        if (!app.documents.length || !snapshot.documents.every(doc => app.documents.some(file => file.requirementId === doc.id))) throw new BadRequestException('Pièces manquantes');
        if (!app.documents.every(doc => doc.reviewStatus === 'VERIFIED' && doc.reviewedBy === admin.sub)) throw new BadRequestException('Marquez chaque pièce comme vérifiée avant activation');
        const kyc = await tx.kycSubmission.findFirst({ where: { userId: app.userId }, orderBy: { createdAt: 'desc' } });
        if (kyc?.status !== 'APPROVED') throw new BadRequestException('Vérification KYC approuvée obligatoire');
        if (app.role === 'AGENT') {
          const configuration = {
            ...(settings.dailyCashInLimit !== undefined ? { dailyCashInLimit: exactNonNegativeAmount(settings.dailyCashInLimit) } : {}),
            ...(settings.dailyCashOutLimit !== undefined ? { dailyCashOutLimit: exactNonNegativeAmount(settings.dailyCashOutLimit) } : {}),
          };
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`cash-agent-phone:${app.user.phone}`}, 0))`;
          let rows = await tx.cashAgent.findMany({ where: { phone: app.user.phone, status: 'ACTIVE' }, take: 2 });
          if (rows.length > 1) throw new BadRequestException('Plusieurs fiches agent actives portent ce numéro : suspendez le doublon dans la gestion des agents');
          if (!rows.length) rows = await tx.cashAgent.findMany({ where: { phone: app.user.phone }, take: 2 });
          if (rows.length > 1) throw new BadRequestException('Plusieurs fiches agent suspendues portent ce numéro : choisissez la fiche à réactiver dans la gestion des agents');
          if (rows.length) {
            const existing = rows[0];
            const history = await tx.cashAgent.findUniqueOrThrow({ where: { id: existing.id }, include: { _count: { select: { transactions: true, commissionPayouts: true, assignedWithdrawalCodes: true } } } });
            const unused = history.commissionBalance.isZero() && history._count.transactions === 0 && history._count.commissionPayouts === 0 && history._count.assignedWithdrawalCodes === 0;
            const code = unused && !/^CDC-MBG-AGT-\d{6}$/.test(existing.code) ? await nextCashAgentCode(tx) : existing.code;
            await tx.cashAgent.update({ where: { id: existing.id }, data: { status: 'ACTIVE', code, name: app.businessName, location: app.location, ...configuration } });
            if (code !== existing.code) await tx.auditLog.create({ data: { action: 'CASH_AGENT_CODE_ASSIGNED', entityType: 'CashAgent', entityId: existing.id, metadata: JSON.stringify({ adminId: admin.sub, previousCode: existing.code, code, businessApplicationId: id }) } });
          }
          else await tx.cashAgent.create({ data: { phone: app.user.phone, name: app.businessName, location: app.location, status: 'ACTIVE', code: await nextCashAgentCode(tx), ...configuration } });
        } else {
          const rows = await tx.merchant.findMany({ where: { phone: app.user.phone }, take: 2 });
          if (rows.length > 1) throw new BadRequestException('Plusieurs fiches marchand portent ce numéro : régularisez-les');
          if (rows.length) await tx.merchant.update({ where: { id: rows[0].id }, data: { status: 'ACTIVE', name: app.businessName, location: app.location } });
          else await tx.merchant.create({ data: { phone: app.user.phone, name: app.businessName, location: app.location, status: 'ACTIVE' } });
        }
      }
      const snapshot: BusinessPolicy = JSON.parse(app.policySnapshot);
      const preciseReason = decision === 'REJECT' ? [reason.trim(), ...app.documents.filter(doc => doc.reviewStatus === 'REJECTED' && doc.reviewReason).map(doc => `${snapshot.documents.find(item => item.id === doc.requirementId)?.label ?? 'Pièce jointe'} : ${doc.reviewReason}`)].join('\n') : reason.trim();
      const changed = await tx.businessApplication.updateMany({ where: { id, status: 'SUBMITTED' }, data: { status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED', reviewedAt: new Date(), reviewedBy: admin.sub, reviewReason: preciseReason } });
      if (changed.count !== 1) throw new BadRequestException('Dossier déjà traité');
      await tx.auditLog.create({ data: { action: `BUSINESS_APPLICATION_${decision === 'APPROVE' ? 'APPROVED' : 'REJECTED'}`, entityType: 'BusinessApplication', entityId: id, metadata: JSON.stringify({ adminId: admin.sub, userId: app.userId, role: app.role, reason: reason.trim(), documentIds: app.documents.map(doc => doc.id), documentsReviewed }) } });
      await tx.userInboxItem.create({ data: { userId: app.userId, type: 'SYSTEM', title: decision === 'APPROVE' ? 'Accès professionnel validé' : 'Dossier professionnel refusé', body: preciseReason, data: JSON.stringify({ businessApplicationId: id, role: app.role, status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED' }) } });
      return { status: decision === 'APPROVE' ? 'APPROVED' : 'REJECTED' };
    });
  }
}
