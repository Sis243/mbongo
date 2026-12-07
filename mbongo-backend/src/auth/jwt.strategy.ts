import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { jwtAccessSecret, managedAccounts } from '../config/runtime-config';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService, private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: jwtAccessSecret(configService),
    });
  }

  async validate(payload: { sub: string; sid: string; type: string }) {
    if (payload.type !== 'access' || !payload.sub || !payload.sid) {
      throw new UnauthorizedException('Session invalide');
    }
    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid }, include: { user: true },
    });
    if (!session || session.userId !== payload.sub || session.revokedAt ||
      session.expiresAt <= new Date() || session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Session invalide');
    }
    return {
      userId: payload.sub,
      phone: session.user.phone,
      ...(managedAccounts() && session.user.mustChangePin ? { mustChangePin: true } : {}),
    };
  }
}
