import { Module } from '@nestjs/common';
import { BusinessApplicationsService } from './business-applications.service';
import { BusinessApplicationsController, BusinessApplicationsAdminController } from './business-applications.controller';
import { AuthModule } from '../auth/auth.module';
import { AdminJwtGuard } from '../admin-auth/guards/admin-jwt.guard';
import { AdminPermissionGuard } from '../admin-auth/guards/admin-permission.guard';
@Module({ imports: [AuthModule], controllers: [BusinessApplicationsController, BusinessApplicationsAdminController], providers: [BusinessApplicationsService, AdminJwtGuard, AdminPermissionGuard] })
export class BusinessApplicationsModule {}
