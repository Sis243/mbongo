import { consumeOtp } from '../otp/consume-otp';
import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { jwtAccessSecret, jwtRefreshSecret, managedAccounts } from '../config/runtime-config';
import { CreateUserDto } from '../users/dto/create-user.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import type { AuthenticatedUser, AuthRequestMetadata, AuthTokens } from './auth.types';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async register(body: CreateUserDto, metadata: AuthRequestMetadata = {}) {
    const user = await this.usersService.createUser(body);
    const dbUser = await this.usersService.validateCredentials(body.phone, body.pin);

    if (!dbUser) {
      throw new UnauthorizedException('Creation du compte impossible');
    }

    const tokens = await this.issueTokens(dbUser, metadata);
    return {
      user,
      tokens,
    };
  }

  async login(body: LoginDto, metadata: AuthRequestMetadata = {}) {
    const user = await this.usersService.validateCredentials(body.phone, body.pin);

    if (!user) {
      throw new UnauthorizedException('Numero ou PIN incorrect');
    }

    if (body.fcmToken) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { fcmToken: body.fcmToken },
      });
    }

    const tokens = await this.issueTokens(user, metadata);
    return {
      user: this.usersService.toPublicUser(user),
      tokens,
    };
  }

  async verifyPin(userId: string, pin: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { pinHash: true } });
    if (!user) return false;
    return bcrypt.compare(String(pin).trim(), user.pinHash);
  }

  async refresh({ refreshToken }: RefreshTokenDto, metadata: AuthRequestMetadata = {}) {
    const payload = await this.verifyRefreshToken(refreshToken);

    const session = await this.prisma.userSession.findUnique({
      where: {
        refreshTokenId: payload.jti,
      },
    });

    const now = new Date();
    if (
      !session ||
      session.userId !== payload.sub ||
      session.id !== payload.sid ||
      session.revokedAt ||
      session.expiresAt <= now
    ) {
      throw new UnauthorizedException('Refresh token invalide');
    }

    const tokenMatches = session.refreshTokenHash.startsWith('sha256:')
      ? await bcrypt.compare(createHash('sha256').update(refreshToken).digest('base64'), session.refreshTokenHash.slice(7))
      : await bcrypt.compare(refreshToken, session.refreshTokenHash);
    if (!tokenMatches) {
      await this.revokeSession(session.refreshTokenId);
      throw new UnauthorizedException('Refresh token invalide');
    }

    const user = await this.usersService.getOne(payload.sub);
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Utilisateur introuvable ou inactif');
    }

    const claimed = await this.revokeSession(session.refreshTokenId);
    if (claimed.count !== 1) throw new UnauthorizedException('Refresh token déjà utilisé');

    const tokens = await this.issueTokens(
      {
        ...user,
        wallet: user.wallet ?? null,
      } as AuthenticatedUser,
      metadata,
    );

    return {
      user,
      tokens,
    };
  }

  async logout({ refreshToken }: RefreshTokenDto) {
    const payload = await this.verifyRefreshToken(refreshToken);
    await this.revokeSession(payload.jti);

    return {
      revoked: true,
    };
  }

  async changePin(userId: string, currentPin: string, newPin: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') throw new UnauthorizedException('Utilisateur introuvable ou inactif');

    const valid = await bcrypt.compare(String(currentPin), user.pinHash);
    if (!valid) throw new UnauthorizedException('Code PIN actuel incorrect');
    if (String(currentPin) === String(newPin)) throw new BadRequestException('Choisissez un PIN différent du PIN initial.');

    if (!/^[0-9]{4,8}$/.test(String(newPin))) throw new BadRequestException('Le nouveau PIN doit contenir au moins 4 chiffres');

    const pinHash = await bcrypt.hash(String(newPin), 10);
    await this.prisma.$transaction(async tx => {
      const changed = await tx.user.updateMany({ where: { id: userId, status: 'ACTIVE', pinHash: user.pinHash }, data: { pinHash, mustChangePin: false } });
      if (changed.count !== 1) throw new UnauthorizedException('Les accès ont changé. Reconnectez-vous.');
      await tx.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    });

    return { success: true };
  }

  async loginWithOtp(
    { phone, code, fcmToken }: { phone: string; code: string; fcmToken?: string },
    metadata: AuthRequestMetadata = {},
  ) {
    if (managedAccounts()) throw new BadRequestException('Connectez-vous avec le PIN fourni par votre administration.');
    if (!await consumeOtp(this.prisma, phone, code, 'login')) throw new UnauthorizedException('Code invalide ou expiré');

    const user = await this.prisma.user.findUnique({
      where: { phone },
      include: { wallet: true },
    });
    if (!user || user.status !== 'ACTIVE') throw new UnauthorizedException('Utilisateur introuvable ou inactif');

    if (fcmToken) {
      await this.prisma.user.update({ where: { id: user.id }, data: { fcmToken } });
    }

    const tokens = await this.issueTokens(user as AuthenticatedUser, metadata);
    return {
      user: this.usersService.toPublicUser(user),
      tokens,
    };
  }

  async resetPin({ phone, code, newPin }: { phone: string; code: string; newPin: string }) {
    if (managedAccounts()) throw new BadRequestException('Contactez votre administration pour réinitialiser votre accès.');
    if (!/^[0-9]{4,8}$/.test(String(newPin))) throw new BadRequestException('PIN invalide');
    if (!await consumeOtp(this.prisma, phone, code, 'reset')) throw new UnauthorizedException('Code invalide ou expiré');

    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user || user.status !== 'ACTIVE') throw new UnauthorizedException('Utilisateur introuvable ou inactif');

    const pinHash = await bcrypt.hash(String(newPin), 10);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { pinHash } }),
      this.prisma.userSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);

    return { success: true };
  }

  private async issueTokens(
    user: AuthenticatedUser,
    metadata: AuthRequestMetadata,
  ): Promise<AuthTokens> {
    if (user.status !== 'ACTIVE') throw new UnauthorizedException('Compte inactif');
    const refreshTokenId = randomUUID();
    const sessionId = randomUUID();
    const payload = {
      sub: user.id,
      phone: user.phone,
      sid: sessionId,
    };

    const accessSecret = jwtAccessSecret(this.configService);
    const refreshSecret = jwtRefreshSecret(this.configService);

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          ...payload,
          type: 'access',
        },
        {
          secret: accessSecret,
          expiresIn: '2h',
        },
      ),
      this.jwtService.signAsync(
        {
          ...payload,
          jti: refreshTokenId,
          type: 'refresh',
        },
        {
          secret: refreshSecret,
          expiresIn: '7d',
        },
      ),
    ]);

    await this.prisma.userSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        refreshTokenId,
        refreshTokenHash: 'sha256:' + await bcrypt.hash(createHash('sha256').update(refreshToken).digest('base64'), 10),
        userAgent: metadata.userAgent,
        ipAddress: metadata.ipAddress,
        expiresAt: this.refreshTokenExpiresAt(),
      },
    });

    return {
      accessToken,
      refreshToken,
    };
  }

  private async revokeSession(refreshTokenId: string) {
    return this.prisma.userSession.updateMany({
      where: {
        refreshTokenId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  private async verifyRefreshToken(refreshToken: string) {
    const payload = await this.jwtService.verifyAsync<{
      sub: string;
      phone: string;
      sid: string;
      jti: string;
      type: 'refresh';
    }>(refreshToken, {
      secret:
        jwtRefreshSecret(this.configService),
    }).catch(() => { throw new UnauthorizedException('Refresh token invalide'); });

    if (payload.type !== 'refresh' || !payload.jti || !payload.sid || !payload.sub) {
      throw new UnauthorizedException('Refresh token invalide');
    }

    return payload;
  }

  private refreshTokenExpiresAt() {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);
    return expiresAt;
  }
}
