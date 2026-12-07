import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../prisma/prisma.module';
import { TollAuth, TollGuard } from './toll.auth';
import { TollConnectors } from './toll.ports';
import { TollService } from './toll.service';
import {
  TollAdminController,
  TollAuthController,
  TollController,
  TollPublicController,
} from './toll.controller';
import { AdminJwtGuard } from '../admin-auth/guards/admin-jwt.guard';
import { AdminPermissionGuard } from '../admin-auth/guards/admin-permission.guard';
@Module({
  imports: [PrismaModule, JwtModule.register({})],
  controllers: [
    TollAuthController,
    TollController,
    TollPublicController,
    TollAdminController,
  ],
  providers: [
    TollConnectors,
    TollAuth,
    TollGuard,
    TollService,
    AdminJwtGuard,
    AdminPermissionGuard,
  ],
  exports: [TollService, TollAuth],
})
export class TollModule {}
