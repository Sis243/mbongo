import { UnauthorizedException, type ExecutionContext, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request = require('supertest');
import { AdminJwtGuard } from '../admin-auth/guards/admin-jwt.guard';
import { AdminPermissionGuard } from '../admin-auth/guards/admin-permission.guard';
import { BusinessApplicationsAdminController } from './business-applications.controller';
import { BusinessApplicationsService } from './business-applications.service';

describe('professional application refresh', () => {
  const service = { getForReview: jest.fn(), policies: jest.fn(), list: jest.fn() };
  let app: INestApplication;
  beforeAll(async () => {
    const module = await Test.createTestingModule({ controllers: [BusinessApplicationsAdminController], providers: [Reflector, AdminPermissionGuard, { provide: BusinessApplicationsService, useValue: service }] })
      .overrideGuard(AdminJwtGuard).useValue({ canActivate(context: ExecutionContext) {
        const req = context.switchToHttp().getRequest();
        if (!req.headers['x-fixture-admin']) throw new UnauthorizedException();
        req.admin = { sub: 'reviewer-fixture', roles: [], permissions: String(req.headers['x-fixture-permissions'] ?? '').split(',') };
        return true;
      } }).compile();
    app = module.createNestApplication(); await app.init();
  });
  afterAll(async () => { await app.close(); });
  beforeEach(() => jest.clearAllMocks());

  it('refuses unauthenticated or unprivileged dossier lookups', async () => {
    await request(app.getHttpServer()).get('/backoffice/business-applications/fixture').expect(401);
    await request(app.getHttpServer()).get('/backoffice/business-applications/fixture').set('x-fixture-admin', 'yes').expect(403);
    expect(service.getForReview).not.toHaveBeenCalled();
  });
  it('refreshes an approved dossier directly after it left the pending list', async () => {
    service.getForReview.mockResolvedValue({ id: 'fixture', status: 'APPROVED', documents: [] });
    const response = await request(app.getHttpServer()).get('/backoffice/business-applications/fixture').set('x-fixture-admin', 'yes').set('x-fixture-permissions', 'REVIEW_BUSINESS_APPLICATIONS').expect(200);
    expect(response.body.status).toBe('APPROVED');
    expect(service.getForReview).toHaveBeenCalledWith('fixture', 'reviewer-fixture');
  });
  it('preserves the static policy route and its separate settings permission', async () => {
    service.policies.mockResolvedValue([{ role: 'AGENT' }]);
    await request(app.getHttpServer()).get('/backoffice/business-applications/policies').set('x-fixture-admin', 'yes').set('x-fixture-permissions', 'REVIEW_BUSINESS_APPLICATIONS').expect(403);
    await request(app.getHttpServer()).get('/backoffice/business-applications/policies').set('x-fixture-admin', 'yes').set('x-fixture-permissions', 'MANAGE_SETTINGS').expect(200);
    expect(service.getForReview).not.toHaveBeenCalled();
  });
});
