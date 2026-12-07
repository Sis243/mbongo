import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AdminJwtPayload } from '../admin-auth.types';
import { jwtAccessSecret } from '../../config/runtime-config';
import { PrismaService } from '../../prisma/prisma.service';
import { credentialVersion } from '../credential-version';

@Injectable()
export class AdminJwtGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService, private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    const authHeader = request.headers.authorization;

    if (!authHeader) {
      throw new UnauthorizedException('Token admin manquant');
    }

    const [type, token] = authHeader.split(' ');

    if (type !== 'Bearer' || !token) {
      throw new UnauthorizedException('Format token invalide');
    }

    try {
      const payload = this.jwtService.verify<AdminJwtPayload & { credentialVersion?: string }>(token, {
        secret: jwtAccessSecret(),
      });

      if (payload.type !== 'admin' || !payload.sid) {
        throw new UnauthorizedException('Token non admin');
      }
      const session = await this.prisma.adminSession.findFirst({
        where: { id: payload.sid, adminId: payload.sub, revokedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true },
      });
      if (!session) throw new UnauthorizedException('Session admin révoquée');
      const admin = await this.prisma.adminUser.findUnique({
        where: { id: payload.sub },
        include: { roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
      });
      if (!admin?.isActive || payload.credentialVersion !== credentialVersion(admin)) {
        throw new UnauthorizedException('Session admin révoquée');
      }
      request.admin = {
        ...payload, phone: admin.phone,
        roles: admin.roles.map(r => r.role.name),
        permissions: [...new Set(admin.roles.flatMap(r => r.role.permissions.map(p => p.permission.name)))],
      };
      return true;
    } catch {
      throw new UnauthorizedException('Token admin invalide');
    }
  }
}
