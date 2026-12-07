import { credentialVersion } from './credential-version';
import { BadRequestException, Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hashAdminPassword, verifyAdminPassword, validAdminPassword, isModernAdminPassword } from './admin-password';
import * as speakeasy from 'speakeasy';
import * as qrcode from 'qrcode';
import { PrismaService } from '../prisma/prisma.service';
import { BrevoEmailService } from '../common/brevo-email.service';

interface AdminLoginMetadata {
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Optional() private readonly brevo?: BrevoEmailService,
  ) {}

  async login(phone: string, pin: string, metadata: AdminLoginMetadata = {}, totpCode?: string) {
    const cleanPhone = phone.trim();

    const admin = await this.prisma.adminUser.findUnique({
      where: { phone: cleanPhone },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: {
                  include: {
                    permission: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!admin) {
      await this.auditLogin({
        action: 'ADMIN_LOGIN_FAILED',
        phone: cleanPhone,
        reason: 'admin_not_found',
        metadata,
      });
      throw new UnauthorizedException('Identifiants admin incorrects');
    }

    if (!admin.isActive || !admin.pinHash) {
      await this.auditLogin({
        action: 'ADMIN_LOGIN_FAILED',
        adminId: admin.id,
        phone: admin.phone,
        reason: !admin.isActive ? 'admin_inactive' : 'pin_not_initialized',
        metadata,
      });
      throw new UnauthorizedException('Compte admin inactif ou non initialise');
    }

    const pinMatches = await verifyAdminPassword(pin, admin.pinHash);

    if (!pinMatches) {
      await this.auditLogin({
        action: 'ADMIN_LOGIN_FAILED',
        adminId: admin.id,
        phone: admin.phone,
        reason: 'invalid_pin',
        metadata,
      });
      throw new UnauthorizedException('Identifiants admin incorrects');
    }

    // If 2FA is enabled, require a valid TOTP code
    if (admin.totpEnabled) {
      if (!admin.totpSecret) throw new UnauthorizedException('Configuration 2FA invalide. Contactez un administrateur.');
      if (!totpCode) {
        throw new UnauthorizedException('Code 2FA requis');
      }
      const valid = speakeasy.totp.verify({
        secret: admin.totpSecret,
        encoding: 'base32',
        token: totpCode,
        window: 1,
      });
      if (!valid) {
        await this.auditLogin({
          action: 'ADMIN_LOGIN_FAILED',
          adminId: admin.id,
          phone: admin.phone,
          reason: 'invalid_totp',
          metadata,
        });
        throw new UnauthorizedException('Code 2FA invalide ou expiré');
      }
    }

    const roles = admin.roles.map((adminRole) => adminRole.role.name);
    const permissions = [
      ...new Set(
        admin.roles.flatMap((adminRole) =>
          adminRole.role.permissions.map((rolePermission) => rolePermission.permission.name),
        ),
      ),
    ];

    const payload = {
      sub: admin.id,
      phone: admin.phone,
      roles,
      permissions,
      type: 'admin',
      credentialVersion: credentialVersion(admin),
      sid: (await this.createSession(admin.id)).id,
    };

    await this.auditLogin({
      action: 'ADMIN_LOGIN_SUCCEEDED',
      adminId: admin.id,
      phone: admin.phone,
      reason: 'success',
      metadata,
    });

    return {
      access_token: this.jwtService.sign(payload),
      admin: {
        id: admin.id,
        phone: admin.phone,
        email: admin.email,
        roles,
        permissions,
        totpEnabled: admin.totpEnabled,
        needsPasswordChange: !isModernAdminPassword(admin.pinHash),
      },
    };
  }

  async setupTotp(adminId: string): Promise<{ secret: string; qrCodeUrl: string; otpauthUrl: string }> {
    const admin = await this.prisma.adminUser.findUnique({ where: { id: adminId } });
    if (!admin || !admin.isActive) throw new UnauthorizedException('Admin introuvable');
    if (admin.totpEnabled) throw new BadRequestException('2FA déjà activé');

    const secret = speakeasy.generateSecret({ name: `MBONGO Admin (${admin.phone})`, length: 20 });
    const otpauthUrl = secret.otpauth_url ?? speakeasy.otpauthURL({
      secret: secret.base32,
      label: `MBONGO:${admin.phone}`,
      issuer: 'MBONGO Admin',
      encoding: 'base32',
    });

    // Store secret temporarily (not enabled yet — confirmed on verify)
    const changed = await this.prisma.adminUser.updateMany({
      where: { id: adminId, isActive: true, totpEnabled: false },
      data: { totpSecret: secret.base32, totpEnabled: false },
    });
    if (changed.count !== 1) throw new BadRequestException('Configuration 2FA modifiée ; actualisez');

    const qrCodeUrl = await qrcode.toDataURL(otpauthUrl);
    return { secret: secret.base32, qrCodeUrl, otpauthUrl };
  }

  async confirmTotp(adminId: string, token: string) {
    const admin = await this.prisma.adminUser.findUnique({ where: { id: adminId } });
    if (!admin || !admin.isActive || !admin.totpSecret) throw new BadRequestException('Setup 2FA non initié');

    const valid = speakeasy.totp.verify({
      secret: admin.totpSecret,
      encoding: 'base32',
      token,
      window: 1,
    });
    if (!valid) throw new BadRequestException('Code invalide — scannez à nouveau le QR code');

    const changed = await this.prisma.adminUser.updateMany({
      where: { id: adminId, isActive: true, totpEnabled: false, totpSecret: admin.totpSecret },
      data: { totpEnabled: true },
    });
    if (changed.count !== 1) throw new BadRequestException('Configuration 2FA modifiée ; actualisez');
    return this.securityChanged(adminId, 'ADMIN_TOTP_ENABLED');
  }

  async disableTotp(adminId: string, pin: string, token?: string) {
    const admin = await this.prisma.adminUser.findUnique({ where: { id: adminId } });
    if (!admin || !admin.isActive || !admin.pinHash) throw new UnauthorizedException('Admin introuvable');

    const pinMatches = await verifyAdminPassword(pin, admin.pinHash);
    if (!pinMatches) throw new UnauthorizedException('PIN incorrect');
    if (!admin.totpEnabled || !admin.totpSecret || !token || !speakeasy.totp.verify({
      secret: admin.totpSecret, encoding: 'base32', token, window: 1,
    })) throw new UnauthorizedException('Code 2FA valide requis pour la désactivation');

    const changed = await this.prisma.adminUser.updateMany({
      where: { id: adminId, isActive: true, totpEnabled: true, totpSecret: admin.totpSecret },
      data: { totpSecret: null, totpEnabled: false },
    });
    if (changed.count !== 1) throw new BadRequestException('Configuration 2FA modifiée ; actualisez');
    return this.securityChanged(adminId, 'ADMIN_TOTP_DISABLED');
  }

  private async securityChanged(adminId: string, action: string) {
    const profile = await this.getMe(adminId);
    const current = await this.prisma.adminUser.findUniqueOrThrow({ where: { id: adminId } });
    await this.prisma.auditLog.create({ data: { action, entityType: 'AdminAuth', entityId: adminId } });
    return { success: true, access_token: this.jwtService.sign({
      sub: adminId, phone: profile.phone, roles: profile.roles, permissions: profile.permissions,
      type: 'admin', credentialVersion: credentialVersion(current),
      sid: (await this.createSession(adminId)).id,
    }) };
  }

  private createSession(adminId: string) {
    return this.prisma.adminSession.create({ data: {
      adminId, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    } });
  }

  async logout(adminId: string, sessionId: string) {
    await this.prisma.adminSession.updateMany({
      where: { id: sessionId, adminId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  async getMe(adminId: string) {
    const admin = await this.prisma.adminUser.findUnique({
      where: { id: adminId },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: {
                  include: {
                    permission: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!admin || !admin.isActive) {
      throw new UnauthorizedException('Session admin invalide');
    }

    const roles = admin.roles.map((adminRole) => adminRole.role.name);
    const permissions = [
      ...new Set(
        admin.roles.flatMap((adminRole) =>
          adminRole.role.permissions.map((rolePermission) => rolePermission.permission.name),
        ),
      ),
    ];

    return {
      id: admin.id,
      phone: admin.phone,
      email: admin.email,
      roles,
      permissions,
      totpEnabled: admin.totpEnabled,
        needsPasswordChange: !isModernAdminPassword(admin.pinHash),
    };
  }

  async forgotPin(phone: string): Promise<{ sent: boolean }> {
    const admin = await this.prisma.adminUser.findUnique({ where: { phone: phone.trim() } });

    if (!admin || !admin.isActive || !admin.email || !this.brevo) {
      return { sent: false };
    }

    const resetToken = this.jwtService.sign(
      { sub: admin.id, type: 'admin-pin-reset', credentialVersion: credentialVersion(admin) },
      { expiresIn: '15m' },
    );

    await this.brevo?.sendAdminPinResetEmail(admin.email, admin.phone, resetToken);

    await this.prisma.auditLog.create({
      data: {
        action: 'ADMIN_PIN_RESET_REQUESTED',
        entityType: 'AdminAuth',
        entityId: admin.id,
        metadata: JSON.stringify({ adminPhone: admin.phone }),
      },
    });

    return { sent: true };
  }

  async resetPin(token: string, newPin: string): Promise<{ success: true }> {
    let payload: { sub: string; type: string; credentialVersion: string };
    try {
      payload = this.jwtService.verify(token) as { sub: string; type: string; credentialVersion: string };
    } catch {
      throw new UnauthorizedException('Lien de réinitialisation invalide ou expiré');
    }

    if (payload.type !== 'admin-pin-reset') {
      throw new UnauthorizedException('Lien de réinitialisation invalide');
    }

    const admin = await this.prisma.adminUser.findUnique({ where: { id: payload.sub } });
    if (!admin || !admin.isActive) {
      throw new UnauthorizedException('Compte admin introuvable ou inactif');
    }

    if (payload.credentialVersion !== credentialVersion(admin)) throw new UnauthorizedException('Lien déjà utilisé ou révoqué');
    if (!validAdminPassword(newPin)) throw new BadRequestException('Utilisez un mot de passe de 8 à 128 caractères.');
    const pinHash = await hashAdminPassword(newPin);
    const changed = await this.prisma.adminUser.updateMany({ where: { id: admin.id, isActive: true, pinHash: admin.pinHash, totpEnabled: admin.totpEnabled, totpSecret: admin.totpSecret }, data: { pinHash } });
    if (changed.count !== 1) throw new UnauthorizedException('Lien déjà utilisé ou révoqué');

    await this.prisma.auditLog.create({
      data: {
        action: 'ADMIN_PIN_RESET_DONE',
        entityType: 'AdminAuth',
        entityId: admin.id,
        metadata: JSON.stringify({ adminPhone: admin.phone }),
      },
    });

    return { success: true };
  }

  private async auditLogin(args: {
    action: 'ADMIN_LOGIN_FAILED' | 'ADMIN_LOGIN_SUCCEEDED';
    adminId?: string;
    phone: string;
    reason: string;
    metadata: AdminLoginMetadata;
  }) {
    await this.prisma.auditLog.create({
      data: {
        action: args.action,
        entityType: 'AdminAuth',
        entityId: args.adminId ?? null,
        ipAddress: args.metadata.ipAddress,
        userAgent: args.metadata.userAgent,
        metadata: JSON.stringify({
          adminId: args.adminId ?? null,
          adminPhone: args.phone,
          reason: args.reason,
        }),
      },
    });
  }
}
