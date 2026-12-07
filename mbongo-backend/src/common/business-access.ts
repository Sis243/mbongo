import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

type BusinessDatabase = Pick<Prisma.TransactionClient, 'user' | 'merchant' | 'cashAgent' | 'businessApplication'>;

export async function requireApprovedBusinessForPhone(db: BusinessDatabase, phone: string | null | undefined, role: string) {
  const user = phone ? await db.user.findUnique({ where: { phone } }) : null;
  const approval = user?.status === 'ACTIVE' ? await db.businessApplication.findFirst({ where: { userId: user.id, role, status: 'APPROVED' }, select: { id: true } }) : null;
  if (!approval) throw new ForbiddenException('Dossier professionnel approuvé par la direction obligatoire');
}

// Role ownership currently uses the persisted phone number. Refuse ambiguous
// legacy assignments rather than choosing an arbitrary business with findFirst.
export async function requireActiveUser(db: BusinessDatabase, userId: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.status !== 'ACTIVE') {
    throw new ForbiddenException('Compte utilisateur actif obligatoire');
  }
  return user;
}

export async function requireMerchant(db: BusinessDatabase, userId: string, optional = false) {
  const user = await requireActiveUser(db, userId);
  const approval = await db.businessApplication.findFirst({ where: { userId, role: 'MERCHANT', status: 'APPROVED' }, select: { id: true } });
  if (!approval) {
    if (optional) return null;
    throw new ForbiddenException('Dossier marchand approuvé par la direction obligatoire');
  }
  const matches = await db.merchant.findMany({ where: { phone: user.phone }, take: 2 });
  if (optional && matches.length === 0) return null;
  if (matches.length !== 1 || matches[0].status !== 'ACTIVE') {
    throw new ForbiddenException('Compte marchand actif et identification unique obligatoires');
  }
  return matches[0];
}

export async function requireCashAgent(db: BusinessDatabase, userId: string) {
  const user = await requireActiveUser(db, userId);
  const approval = await db.businessApplication.findFirst({ where: { userId, role: 'AGENT', status: 'APPROVED' }, select: { id: true } });
  if (!approval) throw new ForbiddenException('Dossier agent approuvé par la direction obligatoire');
  const matches = await db.cashAgent.findMany({ where: { phone: user.phone, status: 'ACTIVE' }, take: 2 });
  if (matches.length !== 1 || matches[0].status !== 'ACTIVE') {
    throw new ForbiddenException('Compte agent actif et identification unique obligatoires');
  }
  return matches[0];
}
