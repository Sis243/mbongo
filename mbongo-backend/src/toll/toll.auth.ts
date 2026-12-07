import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { financialTransaction } from '../common/financial-transaction';
import { TollConnectors } from './toll.ports';
export const digest = (v: string) =>
  createHash('sha256').update(v).digest('hex');
export const secret = () => randomBytes(32).toString('base64url');
export const temporaryPassword = () => randomBytes(6).toString('base64url');
export type TollActor = {
  id: string;
  companyId: string;
  roles: string[];
  siteIds: string[];
  mustChangePassword: boolean;
  sessionId: string;
};
export function phone(value: string) {
  const v = value.replace(/[\s()-]/g, '');
  const n = v.startsWith('0')
    ? '+243' + v.slice(1)
    : v.startsWith('243')
      ? '+' + v
      : v;
  if (!/^\+[1-9]\d{7,14}$/.test(n))
    throw new UnauthorizedException('Numéro de téléphone invalide');
  return n;
}
@Injectable()
export class TollAuth {
  constructor(
    private readonly db: PrismaService,
    private readonly ports: TollConnectors,
  ) {}
  async throttle(key: string, max: number, windowMs = 60000) {
    const expiresAt = new Date(Date.now() + windowMs);
    await financialTransaction(this.db, async (tx) => {
      const old = await tx.tollRateBucket.findUnique({
        where: { key: digest(key) },
      });
      if (!old || old.expiresAt.getTime() < Date.now())
        await tx.tollRateBucket.upsert({
          where: { key: digest(key) },
          create: { key: digest(key), expiresAt },
          update: { count: 1, expiresAt },
        });
      else {
        if (old.count >= max)
          throw new ForbiddenException(
            'Trop de tentatives. Réessayez plus tard.',
          );
        await tx.tollRateBucket.update({
          where: { key: old.key },
          data: { count: { increment: 1 } },
        });
      }
    });
  }
  async login(number: string, password: string, ip: string) {
    this.ports.assertWorkspace();
    await this.throttle('login-ip:' + ip, 30);
    await this.throttle('login-phone:' + phone(number), 10, 15 * 60000);
    const op = await this.db.tollOperator.findUnique({
      where: { phone: phone(number) },
    });
    if (
      !op ||
      !op.active ||
      !(await bcrypt.compare(password, op.passwordHash)) ||
      (op.mustChangePassword &&
        (!op.temporaryExpiresAt ||
          op.temporaryExpiresAt.getTime() <= Date.now()))
    )
      throw new UnauthorizedException('Identifiants invalides ou accès expiré');
    const accessToken = secret();
    await financialTransaction(this.db, async (tx) => {
      const current = await tx.tollOperator.findUniqueOrThrow({
        where: { id: op.id },
      });
      if (
        !current.active ||
        current.credentialVersion !== op.credentialVersion ||
        (current.mustChangePassword &&
          (!current.temporaryExpiresAt ||
            current.temporaryExpiresAt.getTime() <= Date.now()))
      )
        throw new UnauthorizedException('Accès modifié ou temporaire expiré');
      await tx.tollSession.create({
        data: {
          tokenHash: digest(accessToken),
          operatorId: op.id,
          credentialVersion: op.credentialVersion,
          expiresAt: new Date(Date.now() + 8 * 3600000),
        },
      });
    });
    return { accessToken, mustChangePassword: op.mustChangePassword };
  }
  async resolve(token: string): Promise<TollActor> {
    this.ports.assertWorkspace();
    if (!/^[A-Za-z0-9_-]{43}$/.test(token))
      throw new UnauthorizedException('Session péage requise');
    const s = await this.db.tollSession.findUnique({
      where: { tokenHash: digest(token) },
      include: { operator: { include: { assignments: true, company: true } } },
    });
    if (
      !s ||
      s.revokedAt ||
      s.expiresAt.getTime() <= Date.now() ||
      !s.operator.active ||
      s.credentialVersion !== s.operator.credentialVersion ||
      (s.operator.mustChangePassword &&
        (!s.operator.temporaryExpiresAt ||
          s.operator.temporaryExpiresAt.getTime() <= Date.now()))
    )
      throw new UnauthorizedException('Session péage expirée ou révoquée');
    this.ports.assertWorkspace(s.operator.company.mode);
    return {
      id: s.operator.id,
      companyId: s.operator.companyId,
      roles: s.operator.roles,
      siteIds: s.operator.assignments.map((x) => x.siteId),
      mustChangePassword: s.operator.mustChangePassword,
      sessionId: s.id,
    };
  }
  async change(actor: TollActor, currentPassword: string, newPassword: string) {
    if (
      newPassword.length < 8 ||
      Buffer.byteLength(newPassword, 'utf8') > 72 ||
      newPassword === currentPassword
    )
      throw new ForbiddenException(
        'Choisissez un nouveau mot de passe de 8 à 72 caractères (72 octets maximum)',
      );
    const op = await this.db.tollOperator.findUniqueOrThrow({
      where: { id: actor.id },
    });
    if (!(await bcrypt.compare(currentPassword, op.passwordHash)))
      throw new UnauthorizedException('Mot de passe actuel incorrect');
    const hash = await bcrypt.hash(newPassword, 12),
      token = secret();
    await financialTransaction(this.db, async (tx) => {
      const fresh = await tx.tollOperator.findUniqueOrThrow({
        where: { id: op.id },
      });
      const session = await tx.tollSession.findUnique({
        where: { id: actor.sessionId },
      });
      if (
        !fresh.active ||
        fresh.credentialVersion !== op.credentialVersion ||
        !session ||
        session.operatorId !== op.id ||
        session.revokedAt ||
        session.expiresAt.getTime() <= Date.now() ||
        session.credentialVersion !== op.credentialVersion
      )
        throw new UnauthorizedException('Accès modifié ou session révoquée');
      await tx.tollOperator.update({
        where: { id: op.id },
        data: {
          passwordHash: hash,
          mustChangePassword: false,
          temporaryExpiresAt: null,
          credentialVersion: { increment: 1 },
        },
      });
      await tx.tollSession.updateMany({
        where: { operatorId: op.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.tollSession.create({
        data: {
          operatorId: op.id,
          tokenHash: digest(token),
          credentialVersion: op.credentialVersion + 1,
          expiresAt: new Date(Date.now() + 8 * 3600000),
        },
      });
      await tx.tollAudit.create({
        data: {
          companyId: op.companyId,
          actorId: op.id,
          action: 'PASSWORD_CHANGED',
          targetId: op.id,
          details: { sessionsRevoked: true },
        },
      });
    });
    return { accessToken: token, mustChangePassword: false };
  }
  async logout(actor: TollActor) {
    await this.db.tollSession.update({
      where: { id: actor.sessionId },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }
}
@Injectable()
export class TollGuard implements CanActivate {
  constructor(private readonly auth: TollAuth) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException('Session péage requise');
    req.toll = await this.auth.resolve(match[1]);
    // Only session / password endpoints can be used before the mandatory change.
    if (
      req.toll.mustChangePassword &&
      !['me', 'changePassword', 'logout'].includes(ctx.getHandler().name)
    )
      throw new ForbiddenException('Changement du mot de passe obligatoire');
    return true;
  }
}
