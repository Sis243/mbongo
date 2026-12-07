import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, TollAttempt } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { financialTransaction } from '../common/financial-transaction';
import { amount, decimalMinor, minor } from './toll.money';
import { digest, phone, secret, temporaryPassword, TollActor } from './toll.auth';
import { TollConnectors } from './toll.ports';
type Tx = Prisma.TransactionClient;
const AGENT = ['TOLL_AGENT'],
  SUPERVISOR = ['TOLL_SUPERVISOR'],
  CONTROL = ['TOLL_CONTROLLER'];
const ROLES = [...AGENT, ...SUPERVISOR, ...CONTROL, 'TOLL_VIEWER'];
const publicOperator = {
  id: true,
  name: true,
  phone: true,
  roles: true,
  active: true,
  companyId: true,
  mustChangePassword: true,
  temporaryExpiresAt: true,
  perPaymentLimit: true,
  assignments: { include: { site: true } },
} as const;
const now = () => new Date();
export type TollStationInput = {
  name:string;currency:string;address:string;city:string;province?:string;contact?:string;
  beneficiaryName:string;beneficiaryBankName:string;beneficiaryAccount:string;
  collectionRoute:'UNCONFIGURED'|'PLATFORM_THEN_SETTLEMENT'|'DIRECT_TO_BENEFICIARY';timezone:string;
};
function reason(v: string) {
  if (typeof v !== 'string' || v.trim().length < 10 || v.length > 1000)
    throw new BadRequestException(
      'Un motif précis de 10 à 1 000 caractères est requis',
    );
  return v.trim();
}
function currency(v: string) {
  if (!['CDF', 'USD'].includes(v))
    throw new BadRequestException('Devise CDF ou USD requise');
  return v;
}
function clean(v: string, max = 120) {
  if (
    typeof v !== 'string' ||
    !v.trim() ||
    v.length > max ||
    /[\u0000-\u001f]/.test(v)
  )
    throw new BadRequestException('Texte invalide');
  return v.trim();
}
function token(v: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(v))
    throw new NotFoundException('Reçu introuvable');
  return v;
}
function ticketDigest(t: {
  issuer: string;
  reference: string;
  siteId: string;
  amount: Prisma.Decimal;
  fee: Prisma.Decimal;
  currency: string;
  expiresAt: Date;
  cancelled: boolean;
}) {
  return digest(
    JSON.stringify({
      issuer: t.issuer,
      reference: t.reference,
      siteId: t.siteId,
      amount: t.amount.toFixed(2),
      fee: t.fee.toFixed(2),
      currency: t.currency,
      expiresAt: t.expiresAt.toISOString(),
      cancelled: t.cancelled,
    }),
  );
}

@Injectable()
export class TollService {
  constructor(
    private readonly db: PrismaService,
    private readonly ports: TollConnectors,
  ) {}
  private audit(
    tx: Tx,
    actorId: string,
    companyId: string | null,
    action: string,
    targetId: string,
    details: Prisma.InputJsonValue = {},
  ) {
    return tx.tollAudit.create({
      data: { actorId, companyId, action, targetId, details },
    });
  }
  private async scope(
    tx: Tx,
    actor: TollActor,
    roles: string[],
    siteId?: string,
    operation = true,
  ) {
    const session = await tx.tollSession.findUnique({
      where: { id: actor.sessionId },
      include: { operator: { include: { assignments: true, company: true } } },
    });
    const op = session?.operator;
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= now() ||
      !op?.active ||
      op.mustChangePassword ||
      session.credentialVersion !== op.credentialVersion ||
      op.id !== actor.id
    )
      throw new UnauthorizedException('Session péage révoquée');
    if (!op.roles.some((r) => roles.includes(r)))
      throw new ForbiddenException('Habilitation péage insuffisante');
    this.ports.assertWorkspace(op.company.mode);
    if (operation) this.ports.assertDemo(op.company.mode);
    if (op.company.status === 'SUSPENDED' || (operation && op.company.status !== 'ACTIVE'))
      throw new ForbiddenException('Entreprise suspendue ou non activée');
    if (siteId && !op.assignments.some((a) => a.siteId === siteId))
      throw new ForbiddenException('Site hors de votre périmètre');
    if (siteId) {
      const site = await tx.tollSite.findFirst({
        where: { id: siteId, companyId: op.companyId, active: true },
      });
      if (!site) throw new ForbiddenException('Site indisponible');
    }
    return op;
  }
  private async shift(tx: Tx, actor: TollActor, id: string, open = true) {
    const s = await tx.tollShift.findUnique({
      where: { id },
      include: { site: { include: { company: true } } },
    });
    if (!s || s.operatorId !== actor.id)
      throw new NotFoundException('Service introuvable');
    const op = await this.scope(tx, actor, AGENT, s.siteId);
    if (open && s.status !== 'OPEN')
      throw new ConflictException('Service de caisse fermé aux opérations');
    return { s, op };
  }
  private async attempt(tx: Tx, actor: TollActor, id: string) {
    const a = await tx.tollAttempt.findUnique({
      where: { id },
      include: { ticket: true, shift: true },
    });
    if (!a || a.ticket.companyId !== actor.companyId)
      throw new NotFoundException('Opération introuvable');
    const op = await this.scope(tx, actor, ROLES, a.ticket.siteId, false);
    if (
      a.operatorId !== actor.id &&
      !op.roles.some((r) =>
        ['TOLL_SUPERVISOR', 'TOLL_CONTROLLER', 'TOLL_VIEWER'].includes(r),
      )
    )
      throw new ForbiddenException('Opération hors de votre périmètre');
    return a;
  }
  private view(a: TollAttempt) {
    const snapshot = a.snapshot as Record<string, unknown>;
    const dateLabel = new Intl.DateTimeFormat('fr-CD', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone:
        typeof snapshot.timezone === 'string'
          ? snapshot.timezone
          : 'Africa/Kinshasa',
    }).format(a.confirmedAt ?? a.createdAt);
    return {
      id: a.id,
      ticketId: a.ticketId,
      shiftId: a.shiftId,
      method: a.method,
      mode: a.mode,
      amount: a.amount.toFixed(2),
      fee: a.fee.toFixed(2),
      total: a.total.toFixed(2),
      currency: a.currency,
      paymentStatus: a.paymentStatus,
      settlementStatus: a.settlementStatus,
      passageStatus: a.passageStatus,
      receiptReference: a.receiptReference,
      receiptUrl: a.receiptToken
        ? `${this.ports.receiptOrigin()}/peage/verifier/${a.receiptToken}`
        : null,
      confirmedAt: a.confirmedAt,
      dateLabel,
      createdAt: a.createdAt,
      refundedAt: a.refundedAt,
      company: snapshot.company,
      site: snapshot.site,
      ticket: snapshot.reference,
      category: snapshot.category,
      timezone: snapshot.timezone,
      agentReference: snapshot.agentReference,
      policyVersion: a.policyVersion,
    };
  }
  async me(actor: TollActor) {
    const op = await this.db.tollOperator.findUniqueOrThrow({
      where: { id: actor.id },
      select: publicOperator,
    });
    const company = await this.db.tollCompany.findUniqueOrThrow({
      where: { id: actor.companyId },
      select: {
        id: true,
        name: true,
        currency: true,
        mode: true,
        cashPolicy: true,
        status: true,
        bankStatus: true,
        registryKind:true,address:true,city:true,province:true,beneficiaryName:true,
      },
    });
    return {
      operator: op,
      company,
      capabilities: {
        workspaceMode: this.ports.isPlatform() ? 'PLATFORM' : 'DEMO',
        operationsEnabled: !this.ports.isPlatform(),
        camera: 'browser-or-native',
        scanner: 'keyboard-wedge',
        printer: 'BROWSER_PDF_DEMO',
        cardAcquiring: false,
        walletDebit: false,
        banking: false,
      },
    };
  }
  async openShift(
    actor: TollActor,
    siteId: string,
    openingAmount: string,
    terminalId?: string,
  ) {
    minor(openingAmount);
    return financialTransaction(this.db, async (tx) => {
      await this.scope(tx, actor, AGENT, siteId);
      if (
        await tx.tollShift.findUnique({ where: { activeOperatorId: actor.id } })
      )
        throw new ConflictException('Vous avez déjà un service non clôturé');
      if (
        terminalId &&
        !(await tx.tollTerminal.findFirst({
          where: { id: terminalId, siteId, active: true },
        }))
      )
        throw new ForbiddenException('Terminal non affecté au site');
      const s = await tx.tollShift.create({
        data: {
          operatorId: actor.id,
          activeOperatorId: actor.id,
          siteId,
          terminalId,
          openingAmount,
        },
      });
      await this.audit(tx, actor.id, actor.companyId, 'SHIFT_OPENED', s.id, {
        openingAmount,
        siteId,
      });
      return s;
    });
  }
  async shifts(actor: TollActor) {
    return financialTransaction(this.db, async (tx) => {
      const op = await this.scope(tx, actor, ROLES, undefined, false);
      const supervisory = op.roles.some((r) =>
        ['TOLL_SUPERVISOR', 'TOLL_VIEWER'].includes(r),
      );
      const shifts = await tx.tollShift.findMany({
        where: {
          ...(supervisory
            ? { siteId: { in: op.assignments.map((a) => a.siteId) } }
            : { operatorId: actor.id }),
          site: { companyId: op.companyId },
        },
        include: { site: true },
        orderBy: { openedAt: 'desc' },
        take: 100,
      });
      return { data: shifts };
    });
  }
  private parseScan(scan: string) {
    if (typeof scan !== 'string' || scan.length > 512)
      throw new BadRequestException('Code du ticket invalide');
    let issuer = 'DEMO-ISSUER',
      reference = scan.trim();
    if (reference.startsWith('{')) {
      let obj: unknown;
      try {
        obj = JSON.parse(reference);
      } catch {
        throw new BadRequestException('Code illisible');
      }
      if (!obj || typeof obj !== 'object' || Array.isArray(obj))
        throw new BadRequestException('Ticket invalide');
      const x = obj as Record<string, unknown>;
      if (Object.keys(x).some((k) => !['issuer', 'reference'].includes(k)))
        throw new BadRequestException(
          'Le scan doit contenir uniquement les références, jamais un montant',
        );
      issuer = String(x.issuer ?? '');
      reference = String(x.reference ?? '');
    }
    if (
      !/^[A-Za-z0-9_-]{1,80}$/.test(issuer) ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(reference)
    )
      throw new BadRequestException(
        'Référence non autorisée. Aucune URL n’est ouverte à partir du scan.',
      );
    return { issuer, reference };
  }
  async lookup(actor: TollActor, shiftId: string, scan: string) {
    const refs = this.parseScan(scan);
    return financialTransaction(this.db, async (tx) => {
      const { s } = await this.shift(tx, actor, shiftId);
      const t = await tx.tollTicket.findFirst({
        where: { companyId: actor.companyId, siteId: s.siteId, ...refs },
        include: { company: true, site: true, attempt: true },
      });
      if (!t)
        throw new NotFoundException(
          'Ticket inconnu dans votre entreprise et votre site',
        );
      if (t.cancelled) throw new ConflictException('Ticket annulé');
      if (t.expiresAt <= now()) throw new ConflictException('Ticket expiré');
      if (t.attempt)
        throw new ConflictException(
          'Ticket déjà traité ou en vérification. Consulter l’historique, sans réencaisser.',
        );
      const total = amount(decimalMinor(t.amount) + decimalMinor(t.fee));
      return {
        id: t.id,
        issuer: t.issuer,
        reference: t.reference,
        company: t.company.name,
        site: t.site.name,
        category: t.category,
        plate: t.plate,
        amount: t.amount.toFixed(2),
        fee: t.fee.toFixed(2),
        total,
        currency: t.currency,
        expiresAt: t.expiresAt,
        digest: ticketDigest(t),
        status: 'VALID',
        mode: t.company.mode,
        methods:
          t.company.cashPolicy === 'DEFERRED'
            ? ['CASH', 'DEMO_DIGITAL']
            : t.company.cashPolicy === 'PREFUNDED'
              ? ['PREFUNDED', 'DEMO_DIGITAL']
              : ['DEMO_DIGITAL'],
      };
    });
  }
  private async confirmed(tx: Tx, a: TollAttempt) {
    if (a.paymentStatus === 'CONFIRMED' || a.paymentStatus === 'REFUNDED')
      return a;
    const updated = await tx.tollAttempt.update({
      where: { id: a.id },
      data: {
        paymentStatus: 'CONFIRMED',
        passageStatus: 'AVAILABLE',
        confirmedAt: now(),
        receiptToken: secret(),
        receiptReference: 'MBG-P-' + a.id.toUpperCase(),
      },
    });
    await tx.tollOutbox.upsert({
      where: { attemptId_kind: { attemptId: a.id, kind: 'PAID' } },
      create: {
        attemptId: a.id,
        kind: 'PAID',
        payload: {
          eventId: a.id + ':PAID',
          ticketId: a.ticketId,
          total: a.total.toFixed(2),
          currency: a.currency,
        },
      },
      update: {},
    });
    await this.audit(tx, a.operatorId, null, 'PAYMENT_CONFIRMED', a.id, {
      method: a.method,
      total: a.total.toFixed(2),
      currency: a.currency,
      bankCreditConfirmed: false,
    });
    return updated;
  }
  async pay(
    actor: TollActor,
    input: {
      shiftId: string;
      ticketId: string;
      digest: string;
      method: string;
      idempotencyKey: string;
      cashReceived?: boolean;
    },
  ) {
    const key = clean(input.idempotencyKey, 120);
    if (key.length < 8)
      throw new BadRequestException('Clé d’idempotence requise');
    if (!['CASH', 'PREFUNDED', 'DEMO_DIGITAL'].includes(input.method))
      throw new BadRequestException(
        'Moyen non connecté. Aucun wallet client ne peut être débité par l’agent.',
      );
    try {
      return await financialTransaction(
        this.db,
        async (tx) => {
          await this.scope(tx, actor, AGENT);
          const old = await tx.tollAttempt.findUnique({
            where: {
              operatorId_idempotencyKey: {
                operatorId: actor.id,
                idempotencyKey: key,
              },
            },
          });
          if (old) {
            if (
              old.ticketId !== input.ticketId ||
              old.method !== input.method ||
              old.shiftId !== input.shiftId
            )
              throw new ConflictException(
                'Clé déjà utilisée pour une autre opération',
              );
            return this.view(old);
          }
          const { s, op } = await this.shift(tx, actor, input.shiftId);
          const ticket = await tx.tollTicket.findUnique({
            where: { id: input.ticketId },
            include: { company: true, site: true, attempt: true },
          });
          if (
            !ticket ||
            ticket.companyId !== op.companyId ||
            ticket.siteId !== s.siteId
          )
            throw new NotFoundException('Ticket introuvable');
          if (ticket.attempt)
            throw new ConflictException(
              'Ticket déjà traité : aucun second encaissement autorisé',
            );
          if (
            ticket.cancelled ||
            ticket.expiresAt <= now() ||
            ticket.source !== 'DEMO_REGISTER'
          )
            throw new ConflictException(
              'Ticket non valide ou source non connectée',
            );
          if (ticketDigest(ticket) !== input.digest)
            throw new ConflictException(
              'Le ticket a changé. Vérifiez de nouveau ses données.',
            );
          const co = ticket.company;
          this.ports.assertDemo(co.mode);
          if (
            co.bankStatus !== 'DEMO_VERIFIED' ||
            !co.bankReference ||
            !co.policyApprovedAt ||
            co.policyVersion < 1
          )
            throw new ForbiddenException(
              'Rattachement bancaire et politique de démonstration à valider',
            );
          if (ticket.currency !== co.currency)
            throw new ConflictException('Devise du ticket incompatible');
          const totalMinor =
              decimalMinor(ticket.amount) + decimalMinor(ticket.fee),
            total = amount(totalMinor);
          if (totalMinor <= 0n || totalMinor > decimalMinor(op.perPaymentLimit))
            throw new ForbiddenException('Plafond individuel dépassé');
          if (
            (input.method === 'CASH' && co.cashPolicy !== 'DEFERRED') ||
            (input.method === 'PREFUNDED' && co.cashPolicy !== 'PREFUNDED')
          )
            throw new ForbiddenException('Politique d’espèces non autorisée');
          if (input.method !== 'DEMO_DIGITAL' && input.cashReceived !== true)
            throw new BadRequestException(
              'Confirmez la réception effective des espèces dans le scénario de test',
            );
          let fundingReference: string | undefined;
          if (input.method === 'PREFUNDED') {
            const fund = await tx.tollFunding.findUnique({
              where: { companyId: co.id },
            });
            if (
              !fund ||
              fund.mode !== 'DEMO' ||
              fund.currency !== ticket.currency ||
              decimalMinor(fund.available) < totalMinor
            )
              throw new ConflictException(
                'Solde préfinancé insuffisant ou non autorisé',
              );
            await tx.tollFunding.update({
              where: { id: fund.id },
              data: {
                available: amount(decimalMinor(fund.available) - totalMinor),
              },
            });
            fundingReference = fund.ownerReference;
          }
          let a = await tx.tollAttempt.create({
            data: {
              ticketId: ticket.id,
              operatorId: actor.id,
              shiftId: s.id,
              idempotencyKey: key,
              method: input.method,
              mode: 'DEMO',
              amount: ticket.amount,
              fee: ticket.fee,
              total,
              currency: ticket.currency,
              policyVersion: co.policyVersion,
              beneficiaryReference: co.bankReference,
              fundingReference,
              paymentStatus:
                input.method === 'DEMO_DIGITAL' ? 'UNKNOWN' : 'PROCESSING',
              snapshot: {
                company: co.name,
                site: ticket.site.name,
                reference: ticket.reference,
                category: ticket.category,
                timezone: ticket.site.timezone,
                agentReference: op.id.slice(0, 8),
              },
            },
          });
          if (input.method === 'DEMO_DIGITAL') {
            const approval = secret();
            await tx.tollProviderConfirmation.create({
              data: {
                attemptId: a.id,
                approvalTokenHash: digest(approval),
                status: 'AWAITING_PAYER',
                reference: 'DEMO-PROVIDER-' + a.id,
                amount: total,
                currency: a.currency,
                evidence: 'DEMO_ONLY_NO_REAL_FUNDS',
                expiresAt: new Date(Date.now() + 15 * 60000),
              },
            });
            await this.audit(tx, actor.id, co.id, 'DEMO_PAYER_REQUESTED', a.id);
            return {
              ...this.view(a),
              demoPayerUrl: `${this.ports.receiptOrigin()}/peage/payeur/${approval}`,
            };
          }
          await tx.tollPosting.create({
            data: {
              attemptId: a.id,
              kind:
                input.method === 'CASH' ? 'CASH_RECEIVED' : 'PREFUND_CONSUMED',
              reference: 'DEMO-SOURCE-' + a.id,
              amount: total,
              currency: a.currency,
              sourceReference: fundingReference ?? s.id,
              mode: 'DEMO',
            },
          });
          a = await this.confirmed(tx, a);
          return this.view(a);
        },
        true,
      );
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ConflictException(
          'Ticket déjà pris en charge. Consultez les opérations existantes.',
        );
      throw e;
    }
  }
  async byKey(actor: TollActor, key: string) {
    return financialTransaction(this.db, async (tx) => {
      await this.scope(tx, actor, AGENT);
      const a = await tx.tollAttempt.findUnique({
        where: {
          operatorId_idempotencyKey: {
            operatorId: actor.id,
            idempotencyKey: key,
          },
        },
      });
      if (!a)
        throw new NotFoundException(
          'Aucune opération retrouvée pour cette demande',
        );
      return this.view(a);
    });
  }
  async poll(actor: TollActor, id: string) {
    return financialTransaction(this.db, async (tx) => {
      let a = await this.attempt(tx, actor, id);
      if (a.paymentStatus === 'UNKNOWN') {
        this.ports.assertDemo(a.mode);
        const provider = await tx.tollProviderConfirmation.findUnique({
          where: { attemptId: a.id },
        });
        if (
          provider?.status === 'AWAITING_PAYER' &&
          provider.expiresAt <= now()
        ) {
          await tx.tollProviderConfirmation.update({
            where: { id: provider.id },
            data: { status: 'DECLINED' },
          });
          a = {
            ...a,
            ...(await tx.tollAttempt.update({
              where: { id: a.id },
              data: { paymentStatus: 'DECLINED' },
            })),
          };
        }
        if (provider?.status === 'CONFIRMED') {
          await tx.tollPosting.upsert({
            where: {
              attemptId_kind: { attemptId: a.id, kind: 'PROVIDER_CONFIRMED' },
            },
            create: {
              attemptId: a.id,
              kind: 'PROVIDER_CONFIRMED',
              reference: provider.reference,
              amount: a.total,
              currency: a.currency,
              sourceReference: provider.reference,
              mode: 'DEMO',
            },
            update: {},
          });
          a = {
            ...a,
            ...(await tx.tollAttempt.update({
              where: { id: a.id },
              data: {
                providerReference: provider.reference,
                fundingReference: provider.reference,
              },
            })),
          };
          a = { ...a, ...(await this.confirmed(tx, a)) };
        } else if (provider?.status === 'DECLINED')
          a = {
            ...a,
            ...(await tx.tollAttempt.update({
              where: { id: a.id },
              data: { paymentStatus: 'DECLINED' },
            })),
          };
      }
      const events = await tx.tollOutbox.findMany({
        where: { attemptId: a.id },
        select: { kind: true, status: true, attempts: true, lastError: true },
      });
      return { ...this.view(a), synchronisation: events };
    });
  }
  async approveDemoPayment(approval: string, decision: 'CONFIRM' | 'DECLINE') {
    this.ports.assertDemo();
    token(approval);
    return financialTransaction(this.db, async (tx) => {
      const p = await tx.tollProviderConfirmation.findUnique({
        where: { approvalTokenHash: digest(approval) },
        include: {
          attempt: { include: { ticket: { include: { company: true } } } },
        },
      });
      if (!p || p.expiresAt <= now())
        throw new NotFoundException('Demande de test inconnue ou expirée');
      this.ports.assertDemo(p.attempt.ticket.company.mode);
      const status = decision === 'CONFIRM' ? 'CONFIRMED' : 'DECLINED';
      if (p.status !== 'AWAITING_PAYER' && p.status !== status)
        throw new ConflictException('Demande de test déjà traitée');
      if (p.status === 'AWAITING_PAYER')
        await tx.tollProviderConfirmation.update({
          where: { id: p.id },
          data: { status, approvedAt: now() },
        });
      return {
        mode: 'DEMO',
        status,
        message:
          'Instrument fictif uniquement. Aucun wallet ou compte bancaire réel débité.',
      };
    });
  }
  async publicDemoPayment(approval: string) {
    this.ports.assertDemo();
    token(approval);
    const p = await this.db.tollProviderConfirmation.findUnique({
      where: { approvalTokenHash: digest(approval) },
      include: {
        attempt: { include: { ticket: { include: { company: true } } } },
      },
    });
    if (!p || p.expiresAt <= now())
      throw new NotFoundException('Demande de test inconnue ou expirée');
    return {
      mode: 'DEMO',
      company: p.attempt.ticket.company.name,
      total: p.amount.toFixed(2),
      currency: p.currency,
      status: p.status,
      notice:
        'Instrument fictif. Aucun wallet ni compte bancaire réel ne sera débité.',
    };
  }
  async publicReceipt(receiptToken: string) {
    this.ports.assertDemo();
    token(receiptToken);
    const a = await this.db.tollAttempt.findUnique({ where: { receiptToken } });
    if (!a) throw new NotFoundException('Reçu introuvable');
    const v = this.view(a);
    // Deliberately omit agent, account, payer, IDs and complete financial history.
    return {
      mode: v.mode,
      valid: v.paymentStatus === 'CONFIRMED',
      company: v.company,
      site: v.site,
      reference: v.receiptReference,
      ticket: v.ticket,
      total: v.total,
      currency: v.currency,
      date: v.confirmedAt,
      timezone: v.timezone,
      paymentStatus: v.paymentStatus,
      settlementStatus: v.settlementStatus,
      passageStatus: v.passageStatus,
      notice:
        'DÉMONSTRATION. Le paiement et le crédit bancaire sont deux états distincts. Cette consultation ne consomme aucun droit de passage.',
    };
  }
  async consume(actor: TollActor, receiptToken: string) {
    token(receiptToken);
    return financialTransaction(this.db, async (tx) => {
      const a = await tx.tollAttempt.findUnique({
        where: { receiptToken },
        include: { ticket: true },
      });
      if (!a || a.ticket.companyId !== actor.companyId)
        throw new NotFoundException('Reçu introuvable');
      await this.scope(tx, actor, CONTROL, a.ticket.siteId);
      if (a.paymentStatus !== 'CONFIRMED' || a.passageStatus !== 'AVAILABLE')
        throw new ConflictException('Passage indisponible ou déjà consommé');
      const claim = await tx.tollAttempt.updateMany({
        where: {
          id: a.id,
          paymentStatus: 'CONFIRMED',
          passageStatus: 'AVAILABLE',
        },
        data: {
          passageStatus: 'CONSUMED',
          consumedAt: now(),
          consumedBy: actor.id,
        },
      });
      if (claim.count !== 1)
        throw new ConflictException('Passage déjà consommé');
      await this.audit(tx, actor.id, actor.companyId, 'PASSAGE_CONSUMED', a.id);
      return {
        status: 'CONSUMED',
        barrierConnected: false,
        message: 'Contrôle enregistré ; aucune barrière matérielle commandée.',
      };
    });
  }
  async history(actor: TollActor, shiftId?: string) {
    return financialTransaction(this.db, async (tx) => {
      const op = await this.scope(tx, actor, ROLES, undefined, false);
      const supervisory = op.roles.some((r) =>
        ['TOLL_SUPERVISOR', 'TOLL_VIEWER'].includes(r),
      );
      const list = await tx.tollAttempt.findMany({
        where: {
          ...(shiftId ? { shiftId } : {}),
          ...(!supervisory ? { operatorId: op.id } : {}),
          ticket: {
            companyId: op.companyId,
            siteId: { in: op.assignments.map((x) => x.siteId) },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 200,
      });
      return { data: list.map((a) => this.view(a)), totals: this.totals(list) };
    });
  }
  private totals(list: TollAttempt[]) {
    const totals: Record<
      string,
      { collected: bigint; settled: bigint; cash: bigint; count: number }
    > = {};
    for (const a of list) {
      if (a.paymentStatus !== 'CONFIRMED') continue;
      const t = (totals[a.currency] ??= {
        collected: 0n,
        settled: 0n,
        cash: 0n,
        count: 0,
      });
      t.collected += decimalMinor(a.total);
      t.count++;
      if (a.method !== 'DEMO_DIGITAL') t.cash += decimalMinor(a.total);
      if (a.settlementStatus === 'CONFIRMED')
        t.settled += decimalMinor(a.total);
    }
    return Object.entries(totals).map(([currency, t]) => ({
      currency,
      collected: amount(t.collected),
      settled: amount(t.settled),
      cash: amount(t.cash),
      count: t.count,
    }));
  }
  async submitShift(actor: TollActor, id: string, declared: string) {
    const n = minor(declared);
    return financialTransaction(this.db, async (tx) => {
      const { s } = await this.shift(tx, actor, id);
      const list = await tx.tollAttempt.findMany({ where: { shiftId: id } });
      if (
        list.some((a) =>
          ['UNKNOWN', 'PROCESSING', 'CREATED'].includes(a.paymentStatus),
        )
      )
        throw new ConflictException(
          'Des paiements sont encore en vérification',
        );
      const expected =
        decimalMinor(s.openingAmount) +
        list
          .filter(
            (a) =>
              a.paymentStatus === 'CONFIRMED' && a.method !== 'DEMO_DIGITAL',
          )
          .reduce((sum, a) => sum + decimalMinor(a.total), 0n);
      const updated = await tx.tollShift.update({
        where: { id },
        data: {
          status: 'SUBMITTED',
          declaredCash: amount(n),
          expectedCash: amount(expected),
          cashVariance: amount(n - expected),
          submittedAt: now(),
        },
      });
      await this.audit(tx, actor.id, actor.companyId, 'SHIFT_SUBMITTED', id, {
        expected: amount(expected),
        declared,
        variance: amount(n - expected),
      });
      return updated;
    });
  }
  async reviewShift(
    actor: TollActor,
    id: string,
    input: { remittedCash: string; reason: string; depositReference?: string },
  ) {
    const remitted = minor(input.remittedCash);
    reason(input.reason);
    return financialTransaction(this.db, async (tx) => {
      const s = await tx.tollShift.findUnique({
        where: { id },
        include: { site: true },
      });
      if (!s || s.site.companyId !== actor.companyId)
        throw new NotFoundException('Service introuvable');
      await this.scope(tx, actor, SUPERVISOR, s.siteId);
      if (s.operatorId === actor.id)
        throw new ForbiddenException(
          'Votre service doit être contrôlé par une autre personne',
        );
      if (
        s.status !== 'SUBMITTED' ||
        s.declaredCash === null ||
        s.expectedCash === null
      )
        throw new ConflictException('Service non soumis');
      if (remitted > decimalMinor(s.declaredCash))
        throw new BadRequestException(
          'La remise ne peut pas dépasser les espèces déclarées',
        );
      let depositConfirmedAt: Date | undefined;
      if (input.depositReference) {
        if (input.depositReference !== `DEMO-DEPOSIT-${s.id}`)
          throw new BadRequestException(
            'Référence de dépôt fictif non reconnue',
          );
        // Only the demonstration bank adapter acknowledges this reference.
        this.ports.assertDemo();
        depositConfirmedAt = now();
      }
      const closed = await tx.tollShift.update({
        where: { id },
        data: {
          status: 'CLOSED',
          activeOperatorId: null,
          remittedCash: amount(remitted),
          depositReference: input.depositReference,
          depositConfirmedAt,
          reviewReason: input.reason,
          reviewedBy: actor.id,
          closedAt: now(),
        },
      });
      await this.audit(tx, actor.id, actor.companyId, 'SHIFT_REVIEWED', id, {
        remittedCash: amount(remitted),
        declaredCash: s.declaredCash.toFixed(2),
        variance: s.cashVariance?.toFixed(2) ?? '0.00',
        reason: input.reason,
        depositDemonstration: !!depositConfirmedAt,
      });
      return closed;
    });
  }
  async settle(actor: TollActor, id: string) {
    return financialTransaction(this.db, async (tx) => {
      const a = await this.attempt(tx, actor, id);
      await this.scope(tx, actor, SUPERVISOR, a.ticket.siteId);
      if (a.paymentStatus !== 'CONFIRMED')
        throw new ConflictException('Paiement non confirmé');
      if (a.settlementStatus === 'CONFIRMED') return this.view(a);
      this.ports.assertDemo(a.mode);
      const co = await tx.tollCompany.findUniqueOrThrow({
        where: { id: a.ticket.companyId },
      });
      if (
        co.bankStatus !== 'DEMO_VERIFIED' ||
        co.bankReference !== a.beneficiaryReference
      )
        throw new ConflictException(
          'Compte bénéficiaire modifié : règlement à examiner',
        );
      let source = a.fundingReference;
      if (a.method === 'CASH') {
        const s = await tx.tollShift.findUniqueOrThrow({
          where: { id: a.shiftId },
        });
        if (
          !s.depositConfirmedAt ||
          !s.depositReference ||
          s.remittedCash === null
        )
          throw new ConflictException('Dépôt des espèces non confirmé');
        const cash = await tx.tollAttempt.findMany({
          where: { shiftId: s.id, method: 'CASH', paymentStatus: 'CONFIRMED' },
        });
        const required = cash.reduce(
          (sum, p) => sum + decimalMinor(p.total),
          0n,
        );
        if (decimalMinor(s.remittedCash) < required)
          throw new ConflictException(
            'Espèces remises insuffisantes : écart à résoudre, aucun crédit sans contrepartie',
          );
        source = s.depositReference;
      }
      if (!source)
        throw new ConflictException('Financement identifié manquant');
      const bankReference = 'DEMO-BANK-' + a.id;
      await tx.tollPosting.create({
        data: {
          attemptId: a.id,
          kind: 'BANK_CREDIT',
          reference: bankReference,
          amount: a.total,
          currency: a.currency,
          sourceReference: source,
          mode: 'DEMO',
        },
      });
      const result = await tx.tollAttempt.update({
        where: { id: a.id },
        data: {
          settlementStatus: 'CONFIRMED',
          bankReference,
          fundingReference: source,
        },
      });
      await this.audit(tx, actor.id, co.id, 'DEMO_BANK_SETTLED', a.id, {
        sourceReference: source,
        amount: a.total.toFixed(2),
        currency: a.currency,
        beneficiaryReference: a.beneficiaryReference,
      });
      return this.view(result);
    });
  }
  async refund(
    actor: TollActor,
    id: string,
    why: string,
    cashReturned = false,
  ) {
    reason(why);
    return financialTransaction(this.db, async (tx) => {
      const a = await this.attempt(tx, actor, id);
      await this.scope(tx, actor, SUPERVISOR, a.ticket.siteId);
      if (a.paymentStatus === 'REFUNDED') return this.view(a);
      if (a.paymentStatus !== 'CONFIRMED' || a.passageStatus === 'CONSUMED')
        throw new ConflictException(
          'Paiement non remboursable dans ce parcours de démonstration',
        );
      if (a.method !== 'DEMO_DIGITAL' && !cashReturned)
        throw new BadRequestException(
          'Confirmez la restitution des espèces dans le scénario de test',
        );
      if (a.method !== 'DEMO_DIGITAL' && a.shift.status !== 'OPEN')
        throw new ConflictException(
          'Remboursement après remise de caisse : procédure bancaire distincte non connectée',
        );
      if (a.method === 'PREFUNDED') {
        const fund = await tx.tollFunding.findUniqueOrThrow({
          where: { companyId: actor.companyId },
        });
        await tx.tollFunding.update({
          where: { id: fund.id },
          data: {
            available: amount(
              decimalMinor(fund.available) + decimalMinor(a.total),
            ),
          },
        });
      }
      await tx.tollPosting.create({
        data: {
          attemptId: a.id,
          kind: 'REFUND',
          reference: 'DEMO-REFUND-' + a.id,
          amount: '-' + a.total.toFixed(2),
          currency: a.currency,
          sourceReference:
            a.providerReference ?? a.fundingReference ?? a.shiftId,
          mode: 'DEMO',
        },
      });
      if (a.settlementStatus === 'CONFIRMED')
        await tx.tollPosting.create({
          data: {
            attemptId: a.id,
            kind: 'BANK_REVERSAL',
            reference: 'DEMO-BANK-REVERSAL-' + a.id,
            amount: '-' + a.total.toFixed(2),
            currency: a.currency,
            sourceReference: a.bankReference!,
            mode: 'DEMO',
          },
        });
      const result = await tx.tollAttempt.update({
        where: { id: a.id },
        data: {
          paymentStatus: 'REFUNDED',
          settlementStatus:
            a.settlementStatus === 'CONFIRMED' ? 'REVERSED' : 'PENDING',
          passageStatus: 'REVOKED',
          refundedAt: now(),
          refundReason: why,
        },
      });
      await tx.tollOutbox.updateMany({
        where: { attemptId: a.id, kind: 'PAID', status: 'PENDING' },
        data: { status: 'SUPERSEDED' },
      });
      await tx.tollOutbox.upsert({
        where: { attemptId_kind: { attemptId: a.id, kind: 'REFUNDED' } },
        create: {
          attemptId: a.id,
          kind: 'REFUNDED',
          payload: { eventId: a.id + ':REFUNDED' },
        },
        update: {},
      });
      await this.audit(tx, actor.id, actor.companyId, 'DEMO_REFUNDED', a.id, {
        reason: why,
      });
      return this.view(result);
    });
  }
  async printed(actor: TollActor, id: string, outcome: string) {
    if (!['PRINTED', 'FAILED', 'UNKNOWN'].includes(outcome))
      throw new BadRequestException('Résultat d’impression invalide');
    return financialTransaction(this.db, async (tx) => {
      const a = await this.attempt(tx, actor, id);
      if (!a.receiptToken) throw new ConflictException('Aucun reçu confirmé');
      const previous = await tx.tollPrintEvent.count({
        where: { attemptId: id },
      });
      await tx.tollPrintEvent.create({
        data: {
          attemptId: id,
          operatorId: actor.id,
          outcome,
          duplicate: previous > 0,
        },
      });
      await this.audit(tx, actor.id, actor.companyId, 'RECEIPT_PRINT', id, {
        outcome,
        duplicate: previous > 0,
      });
      return {
        receipt: this.view(a),
        duplicate: previous > 0,
        outcome,
        paymentUnchanged: true,
      };
    });
  }
  async synchronise(actor: TollActor) {
    return financialTransaction(this.db, async (tx) => {
      const op = await this.scope(tx, actor, SUPERVISOR);
      const events = await tx.tollOutbox.findMany({
        where: {
          status: 'PENDING',
          nextAttemptAt: { lte: now() },
          attempt: {
            ticket: {
              companyId: op.companyId,
              siteId: { in: op.assignments.map((a) => a.siteId) },
            },
          },
        },
        include: { attempt: { include: { ticket: true } } },
        orderBy: { nextAttemptAt: 'asc' },
        take: 30,
      });
      const results: { id: string; status: string }[] = [];
      for (const e of events) {
        if (e.kind === 'PAID' && e.attempt.paymentStatus !== 'CONFIRMED') {
          await tx.tollOutbox.update({
            where: { id: e.id },
            data: { status: 'SUPERSEDED' },
          });
          continue;
        }
        const fail =
          e.attempt.ticket.reference.includes('SYNCFAIL') && e.attempts === 0;
        await tx.tollOutbox.update({
          where: { id: e.id },
          data: {
            attempts: { increment: 1 },
            status: fail ? 'PENDING' : 'DELIVERED',
            lastError: fail
              ? 'Échec de notification simulé ; paiement conservé'
              : null,
            nextAttemptAt: new Date(Date.now() + (fail ? 1000 : 0)),
            deliveredAt: fail ? null : now(),
          },
        });
        results.push({ id: e.id, status: fail ? 'PENDING' : 'DELIVERED' });
      }
      return { mode: 'DEMO', data: results, externalNotificationSent: false };
    });
  }
  async adminOverview() {
    const companies = await this.db.tollCompany.findMany({
      include: { sites: { include: { terminals: true } }, funding: true },
      orderBy: { createdAt: 'desc' },
    });
    const operators = await this.db.tollOperator.findMany({
      select: publicOperator,
      orderBy: { createdAt: 'desc' },
    });
    const shifts = await this.db.tollShift.findMany({
      orderBy: { openedAt: 'desc' },
      take: 100,
      include: { site: true },
    });
    const attempts = await this.db.tollAttempt.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const incidents = await this.db.tollOutbox.findMany({
      where: { status: 'PENDING' },
      select: {
        id: true,
        attemptId: true,
        kind: true,
        status: true,
        attempts: true,
        lastError: true,
        nextAttemptAt: true,
      },
      take: 100,
    });
    const audit = await this.db.tollAudit.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return {
      companies,
      operators,
      shifts,
      attempts: attempts.map((a) => this.view(a)),
      incidents,
      totals: this.totals(attempts),
      audit,
      liveConnected: false,
      workspaceMode: this.ports.isPlatform() ? 'PLATFORM' : 'DEMO',
    };
  }
  async createCompany(
    adminId: string,
    input: {
      name: string;
      currency: string;
      contact?: string;
      customerReference?: string;
    },
  ) {
    if(this.ports.isPlatform())throw new BadRequestException('Enregistrez un péage avec son adresse et son compte bénéficiaire');
    return financialTransaction(this.db, async (tx) => {
      const co = await tx.tollCompany.create({
        data: {
          name: clean(input.name),
          currency: currency(input.currency),
          contact: input.contact ? clean(input.contact) : null,
          customerReference: input.customerReference
            ? clean(input.customerReference)
            : null,
        },
      });
      await this.audit(tx, adminId, co.id, 'COMPANY_CREATED', co.id);
      return co;
    });
  }
  async registerStation(adminId:string,input:TollStationInput) {
    new Intl.DateTimeFormat('fr-CD',{timeZone:input.timezone}).format();
    return financialTransaction(this.db,async tx=>{
      const station=await tx.tollCompany.create({data:{
        registryKind:'TOLL_STATION',name:clean(input.name),currency:currency(input.currency),
        address:clean(input.address,300),city:clean(input.city),province:input.province?clean(input.province):null,
        contact:input.contact?clean(input.contact):null,beneficiaryName:clean(input.beneficiaryName),
        beneficiaryBankName:clean(input.beneficiaryBankName),pendingBankReference:clean(input.beneficiaryAccount),
        bankRequestedBy:adminId,bankStatus:'TO_VERIFY',collectionRoute:input.collectionRoute,
        sites:{create:{name:'Poste principal',timezone:input.timezone}},
      },include:{sites:{include:{terminals:true}},funding:true}});
      await this.audit(tx,adminId,station.id,'TOLL_STATION_REGISTERED',station.id,{collectionRoute:input.collectionRoute,bankVerificationRequired:true});
      return station;
    });
  }
  async updateStation(adminId:string,id:string,input:TollStationInput) {
    new Intl.DateTimeFormat('fr-CD',{timeZone:input.timezone}).format();
    return financialTransaction(this.db,async tx=>{
      const old=await tx.tollCompany.findUniqueOrThrow({where:{id}});
      if(old.registryKind!=='TOLL_STATION')throw new BadRequestException('Ce dossier ne correspond pas à un péage enregistré');
      if(old.currency!==input.currency)throw new ConflictException('La devise du péage ne peut pas être modifiée après enregistrement');
      const station=await tx.tollCompany.update({where:{id},data:{
        name:clean(input.name),address:clean(input.address,300),city:clean(input.city),province:input.province?clean(input.province):null,
        contact:input.contact?clean(input.contact):null,beneficiaryName:clean(input.beneficiaryName),
        beneficiaryBankName:clean(input.beneficiaryBankName),pendingBankReference:clean(input.beneficiaryAccount),
        bankRequestedBy:adminId,bankStatus:'TO_VERIFY',bankVerifiedBy:null,bankVerifiedAt:null,
        collectionRoute:input.collectionRoute,status:'DRAFT',policyVersion:{increment:1},
      },include:{sites:{include:{terminals:true}},funding:true}});
      await tx.tollSite.updateMany({where:{companyId:id,name:'Poste principal'},data:{timezone:input.timezone}});
      await this.audit(tx,adminId,id,'TOLL_STATION_UPDATED',id,{bankVerificationRequired:true,collectionRoute:input.collectionRoute});
      return station;
    });
  }
  async createSite(
    adminId: string,
    companyId: string,
    input: { name: string; timezone: string },
  ) {
    try {
      new Intl.DateTimeFormat('fr', { timeZone: input.timezone }).format();
    } catch {
      throw new BadRequestException('Fuseau horaire invalide');
    }
    return financialTransaction(this.db, async (tx) => {
      const s = await tx.tollSite.create({
        data: { companyId, name: clean(input.name), timezone: input.timezone },
      });
      await this.audit(tx, adminId, companyId, 'SITE_CREATED', s.id);
      return s;
    });
  }
  async requestBank(adminId: string, id: string, reference: string) {
    return financialTransaction(this.db, async (tx) => {
      const co = await tx.tollCompany.update({
        where: { id },
        data: {
          pendingBankReference: clean(reference),
          bankRequestedBy: adminId,
          bankStatus: 'TO_VERIFY',
          status: 'DRAFT',
        },
      });
      await this.audit(tx, adminId, id, 'BANK_CHANGE_REQUESTED', id);
      return co;
    });
  }
  async verifyBank(adminId: string, id: string) {
    this.ports.assertDemo();
    return financialTransaction(this.db, async (tx) => {
      const co = await tx.tollCompany.findUniqueOrThrow({ where: { id } });
      if (co.bankRequestedBy === adminId)
        throw new ForbiddenException(
          'La validation bancaire exige un autre administrateur',
        );
      const proof =
        co.pendingBankReference &&
        this.ports.verifyDemoAccount(
          co.pendingBankReference,
          co.name,
          co.currency,
        );
      if (!proof)
        throw new ConflictException(
          'Compte, titulaire ou devise non concordants dans le registre bancaire fictif',
        );
      const updated = await tx.tollCompany.update({
        where: { id },
        data: {
          bankReference: co.pendingBankReference,
          pendingBankReference: null,
          bankStatus: 'DEMO_VERIFIED',
          bankHolder: proof.holder,
          bankVerifiedBy: adminId,
          bankVerifiedAt: now(),
        },
      });
      await this.audit(tx, adminId, id, 'DEMO_BANK_VERIFIED', id, {
        mode: 'DEMO',
      });
      return updated;
    });
  }
  async activateDemo(adminId: string, id: string, policy: string) {
    this.ports.assertDemo();
    if (!['DEFERRED', 'PREFUNDED'].includes(policy))
      throw new BadRequestException('Politique de démonstration invalide');
    return financialTransaction(this.db, async (tx) => {
      const co = await tx.tollCompany.findUniqueOrThrow({ where: { id } });
      if (co.bankStatus !== 'DEMO_VERIFIED')
        throw new ForbiddenException(
          'Vérifiez d’abord le rattachement de test',
        );
      if (
        policy === 'PREFUNDED' &&
        !(await tx.tollFunding.findUnique({ where: { companyId: id } }))
      )
        throw new ConflictException(
          'Préfinancement fictif à préparer dans les fixtures locales',
        );
      const updated = await tx.tollCompany.update({
        where: { id },
        data: {
          status: 'ACTIVE',
          mode: 'DEMO',
          cashPolicy: policy,
          policyVersion: { increment: 1 },
          policyApprovedBy: adminId,
          policyApprovedAt: now(),
        },
      });
      await this.audit(tx, adminId, id, 'DEMO_POLICY_ACTIVATED', id, {
        policy,
        feesCreditedToCompany: true,
      });
      return updated;
    });
  }
  async createOperator(
    adminId: string,
    input: {
      companyId: string;
      name: string;
      phone: string;
      roles: string[];
      siteIds: string[];
      perPaymentLimit: string;
    },
  ) {
    minor(input.perPaymentLimit, false);
    if (!input.roles.length || input.roles.some((r) => !ROLES.includes(r)))
      throw new BadRequestException('Rôles péage invalides');
    const temp = temporaryPassword(),
      hash = await bcrypt.hash(temp, 12),
      expiresAt = new Date(Date.now() + 24 * 3600000);
    return financialTransaction(this.db, async (tx) => {
      const sites = await tx.tollSite.findMany({
        where: {
          id: { in: input.siteIds },
          companyId: input.companyId,
          active: true,
        },
      });
      if (!sites.length || sites.length !== new Set(input.siteIds).size)
        throw new ForbiddenException(
          'Sites non autorisés pour cette entreprise',
        );
      const op = await tx.tollOperator.create({
        data: {
          companyId: input.companyId,
          name: clean(input.name),
          phone: phone(input.phone),
          roles: [...new Set(input.roles)],
          passwordHash: hash,
          temporaryExpiresAt: expiresAt,
          perPaymentLimit: input.perPaymentLimit,
          assignments: { create: sites.map((s) => ({ siteId: s.id })) },
        },
        select: publicOperator,
      });
      await this.audit(
        tx,
        adminId,
        input.companyId,
        'OPERATOR_CREATED',
        op.id,
        { roles: input.roles, siteIds: input.siteIds },
      );
      return {
        operator: op,
        temporaryPassword: temp,
        expiresAt,
        notice:
          'À communiquer individuellement par un canal autorisé. Ce mot de passe ne pourra pas être relu.',
      };
    });
  }
  async suspendOperator(adminId: string, id: string, active: boolean) {
    return financialTransaction(this.db, async (tx) => {
      const op = await tx.tollOperator.update({
        where: { id },
        data: { active, credentialVersion: { increment: 1 } },
        select: publicOperator,
      });
      await tx.tollSession.updateMany({
        where: { operatorId: id, revokedAt: null },
        data: { revokedAt: now() },
      });
      await this.audit(
        tx,
        adminId,
        op.companyId,
        active ? 'OPERATOR_REACTIVATED' : 'OPERATOR_SUSPENDED',
        id,
      );
      return op;
    });
  }
  async updateOperatorAccess(
    adminId: string,
    id: string,
    input: { roles: string[]; siteIds: string[]; perPaymentLimit: string },
  ) {
    minor(input.perPaymentLimit, false);
    if (!input.roles.length || input.roles.some((r) => !ROLES.includes(r)))
      throw new BadRequestException('Habilitations invalides');
    return financialTransaction(this.db, async (tx) => {
      const op = await tx.tollOperator.findUniqueOrThrow({ where: { id } });
      const sites = await tx.tollSite.findMany({
        where: {
          id: { in: input.siteIds },
          companyId: op.companyId,
          active: true,
        },
      });
      if (!sites.length || sites.length !== new Set(input.siteIds).size)
        throw new ForbiddenException('Sites hors de l’entreprise');
      await tx.tollAssignment.deleteMany({ where: { operatorId: id } });
      await tx.tollAssignment.createMany({
        data: sites.map((s) => ({ operatorId: id, siteId: s.id })),
      });
      const changed = await tx.tollOperator.update({
        where: { id },
        data: {
          roles: [...new Set(input.roles)],
          perPaymentLimit: input.perPaymentLimit,
          credentialVersion: { increment: 1 },
        },
        select: publicOperator,
      });
      await tx.tollSession.updateMany({
        where: { operatorId: id, revokedAt: null },
        data: { revokedAt: now() },
      });
      await this.audit(
        tx,
        adminId,
        op.companyId,
        'OPERATOR_ACCESS_CHANGED',
        id,
        {
          roles: input.roles,
          siteIds: input.siteIds,
          perPaymentLimit: input.perPaymentLimit,
        },
      );
      return changed;
    });
  }
  async companyActive(adminId: string, id: string, active: boolean) {
    return financialTransaction(this.db, async (tx) => {
      const co = await tx.tollCompany.findUniqueOrThrow({ where: { id } });
      if (
        active &&
        (co.bankStatus !== 'DEMO_VERIFIED' ||
          !co.policyApprovedAt ||
          co.mode !== 'DEMO')
      )
        throw new ForbiddenException(
          'Configuration et rattachement à vérifier',
        );
      const updated = await tx.tollCompany.update({
        where: { id },
        data: { status: active ? 'ACTIVE' : 'SUSPENDED' },
      });
      await tx.tollSession.updateMany({
        where: { operator: { companyId: id }, revokedAt: null },
        data: { revokedAt: now() },
      });
      await this.audit(
        tx,
        adminId,
        id,
        active ? 'COMPANY_REACTIVATED' : 'COMPANY_SUSPENDED',
        id,
      );
      return updated;
    });
  }
  async revokeOperatorSessions(adminId: string, id: string) {
    return financialTransaction(this.db, async (tx) => {
      const op = await tx.tollOperator.update({
        where: { id },
        data: { credentialVersion: { increment: 1 } },
      });
      await tx.tollSession.updateMany({
        where: { operatorId: id, revokedAt: null },
        data: { revokedAt: now() },
      });
      await this.audit(tx, adminId, op.companyId, 'OPERATOR_SESSIONS_REVOKED', id);
      return { ok: true };
    });
  }
  async resetOperator(adminId: string, id: string) {
    const temp = temporaryPassword(),
      hash = await bcrypt.hash(temp, 12),
      expiresAt = new Date(Date.now() + 24 * 3600000);
    return financialTransaction(this.db, async (tx) => {
      const op = await tx.tollOperator.update({
        where: { id },
        data: {
          passwordHash: hash,
          mustChangePassword: true,
          temporaryExpiresAt: expiresAt,
          credentialVersion: { increment: 1 },
        },
      });
      await tx.tollSession.updateMany({
        where: { operatorId: id, revokedAt: null },
        data: { revokedAt: now() },
      });
      await this.audit(
        tx,
        adminId,
        op.companyId,
        'OPERATOR_PASSWORD_RESET',
        id,
      );
      return { temporaryPassword: temp, expiresAt };
    });
  }
  async addTerminal(
    adminId: string,
    siteId: string,
    input: { label: string; reference: string },
  ) {
    return financialTransaction(this.db, async (tx) => {
      const site = await tx.tollSite.findUniqueOrThrow({
        where: { id: siteId },
      });
      const term = await tx.tollTerminal.create({
        data: {
          siteId,
          label: clean(input.label),
          reference: clean(input.reference),
          capabilities: ['KEYBOARD_SCANNER', 'BROWSER_PRINT_DEMO'],
        },
      });
      await this.audit(
        tx,
        adminId,
        site.companyId,
        'TERMINAL_REGISTERED',
        term.id,
      );
      return term;
    });
  }
  async demoTickets(adminId: string, siteId: string, batch = false) {
    this.ports.assertDemo();
    return financialTransaction(this.db, async (tx) => {
      const site = await tx.tollSite.findUniqueOrThrow({
        where: { id: siteId },
        include: { company: true },
      });
      const base = site.company.currency === 'USD' ? '2.50' : '5000.00';
      const created: string[] = [];
      const prefix = batch ? 'DEMO-UI-' + secret().slice(0, 8) : 'DEMO';
      for (const ref of [
        '001',
        '002',
        '003',
        'SYNCFAIL',
        'EXPIRED',
        'CANCELLED',
      ].map((suffix) => prefix + '-' + suffix)) {
        const sourceDigest = digest(
          JSON.stringify({
            issuer: 'DEMO-ISSUER',
            reference: ref,
            amount: base,
            fee: '0.00',
            siteId,
            currency: site.company.currency,
          }),
        );
        const t = await tx.tollTicket.upsert({
          where: {
            companyId_issuer_reference: {
              companyId: site.companyId,
              issuer: 'DEMO-ISSUER',
              reference: ref,
            },
          },
          create: {
            companyId: site.companyId,
            siteId,
            issuer: 'DEMO-ISSUER',
            reference: ref,
            amount: base,
            fee: '0.00',
            currency: site.company.currency,
            category: 'Véhicule fictif',
            expiresAt: new Date(
              Date.now() + (ref.includes('EXPIRED') ? -3600000 : 7 * 86400000),
            ),
            cancelled: ref.includes('CANCELLED'),
            source: 'DEMO_REGISTER',
            sourceDigest,
          },
          update: {},
        });
        created.push(t.reference);
      }
      await this.audit(
        tx,
        adminId,
        site.companyId,
        'DEMO_TICKETS_CREATED',
        siteId,
      );
      return { mode: 'DEMO', references: created };
    });
  }
}
