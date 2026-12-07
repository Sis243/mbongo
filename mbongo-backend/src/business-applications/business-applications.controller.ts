import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { IsBoolean, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { JwtRequestUser } from '../auth/auth.types';
import { AdminJwtGuard } from '../admin-auth/guards/admin-jwt.guard';
import { AdminPermissionGuard } from '../admin-auth/guards/admin-permission.guard';
import { RequireAdminPermissions } from '../admin-auth/decorators/require-admin-permissions.decorator';
import { CurrentAdmin } from '../admin-auth/decorators/current-admin.decorator';
import type { AdminJwtPayload } from '../admin-auth/admin-auth.types';
import { BusinessApplicationsService } from './business-applications.service';
import type { BusinessPolicy } from './business-applications.service';
import type { KycUploadedFile } from '../kyc/kyc-file.types';
import { reviewDocumentSchema, type ReviewDocumentDto } from '../backoffice/dto/review-document.dto';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';

class CreateApplicationDto {
  @IsIn(['AGENT', 'MERCHANT']) role: string;
  @IsString() @IsNotEmpty() @MaxLength(120) businessName: string;
  @IsString() @IsNotEmpty() @MaxLength(200) location: string;
}
class SubmitApplicationDto { @IsBoolean() accepted: boolean; }
class AssistedApplicationDto extends CreateApplicationDto {
  @IsString() @IsNotEmpty() @MaxLength(80) userId: string;
}
class ReviewApplicationDto {
  @IsIn(['APPROVE','REJECT']) decision: string;
  @IsString() @IsNotEmpty() @MaxLength(1000) reason: string;
  @IsBoolean() documentsReviewed: boolean;
  @IsOptional() @IsString() @MaxLength(40) agentCode?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) dailyCashInLimit?: number;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) dailyCashOutLimit?: number;
}
function sendDocument(res: Response, file: { content: Uint8Array; fileName: string }) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="piece-jointe"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
  res.send(Buffer.from(file.content));
}

@Controller('business-applications')
@UseGuards(JwtAuthGuard)
export class BusinessApplicationsController {
  constructor(private readonly service: BusinessApplicationsService) {}
  @Get('policies') policies() { return this.service.policies(); }
  @Get('me') mine(@CurrentUser() user: JwtRequestUser) { return this.service.mine(user.userId); }
  @Post() create(@CurrentUser() user: JwtRequestUser, @Body() dto: CreateApplicationDto) { return this.service.create(user.userId, dto.role, dto.businessName, dto.location); }
  @Post(':id/documents/:requirementId')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  upload(@Param('id') id: string, @Param('requirementId') requirementId: string, @CurrentUser() user: JwtRequestUser, @UploadedFile() file: KycUploadedFile) { return this.service.upload(id, user.userId, requirementId, file); }
  @Post(':id/submit') submit(@Param('id') id: string, @CurrentUser() user: JwtRequestUser, @Body() dto: SubmitApplicationDto) { return this.service.submit(id, user.userId, dto.accepted); }
  @Delete(':id') cancel(@Param('id') id: string, @CurrentUser() user: JwtRequestUser) { return this.service.cancel(id, user.userId); }
  @Get('documents/:documentId')
  async document(@Param('documentId') id: string, @CurrentUser() user: JwtRequestUser, @Res() res: Response) { sendDocument(res, await this.service.document(id, user.userId)); }
}

@Controller('backoffice/business-applications')
@UseGuards(AdminJwtGuard, AdminPermissionGuard)
export class BusinessApplicationsAdminController {
  constructor(private readonly service: BusinessApplicationsService) {}
  @Post() @RequireAdminPermissions('REVIEW_BUSINESS_APPLICATIONS')
  create(@Body() dto: AssistedApplicationDto, @CurrentAdmin() admin: AdminJwtPayload) { return this.service.createAssisted(dto.userId, dto.role, dto.businessName, dto.location, admin); }
  @Post(':id/documents/:requirementId') @RequireAdminPermissions('REVIEW_BUSINESS_APPLICATIONS')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  upload(@Param('id') id: string, @Param('requirementId') requirementId: string, @UploadedFile() file: KycUploadedFile, @CurrentAdmin() admin: AdminJwtPayload) { return this.service.uploadAssisted(id, requirementId, file, admin); }
  @Post(':id/submit') @RequireAdminPermissions('REVIEW_BUSINESS_APPLICATIONS')
  submit(@Param('id') id: string, @Body() dto: SubmitApplicationDto, @CurrentAdmin() admin: AdminJwtPayload) { return this.service.submitAssisted(id, dto.accepted, admin); }
  @Get('policies') @RequireAdminPermissions('MANAGE_SETTINGS') policies() { return this.service.policies(); }
  @Put('policies/:role') @RequireAdminPermissions('MANAGE_SETTINGS')
  updatePolicy(@Param('role') role: string, @Body() body: BusinessPolicy, @CurrentAdmin() admin: AdminJwtPayload) { return this.service.updatePolicy(role, body, admin); }
  @Get() @RequireAdminPermissions('REVIEW_BUSINESS_APPLICATIONS') list(@CurrentAdmin() admin: AdminJwtPayload, @Query('status') status?: string) { return this.service.list(status, admin.sub); }
  @Patch(':id/documents/:documentId/review') @RequireAdminPermissions('REVIEW_BUSINESS_APPLICATIONS')
  reviewDocument(@Param('id') id: string, @Param('documentId') documentId: string, @Body(new ZodValidationPipe(reviewDocumentSchema)) dto: ReviewDocumentDto, @CurrentAdmin() admin: AdminJwtPayload) {
    return this.service.reviewDocument(id, documentId, dto.status, dto.status === 'REJECTED' ? dto.reason : undefined, admin);
  }
  @Post(':id/review') @RequireAdminPermissions('REVIEW_BUSINESS_APPLICATIONS')
  review(@Param('id') id: string, @Body() dto: ReviewApplicationDto, @CurrentAdmin() admin: AdminJwtPayload) { return this.service.review(id, dto.decision, dto.reason, dto.documentsReviewed, admin, dto); }
  @Get('documents/:documentId') @RequireAdminPermissions('REVIEW_BUSINESS_APPLICATIONS')
  async document(@Param('documentId') id: string, @CurrentAdmin() admin: AdminJwtPayload, @Res() res: Response) { sendDocument(res, await this.service.document(id, undefined, admin.sub)); }
  @Get(':id') @RequireAdminPermissions('REVIEW_BUSINESS_APPLICATIONS')
  get(@Param('id') id: string, @CurrentAdmin() admin: AdminJwtPayload) { return this.service.getForReview(id, admin.sub); }
}
