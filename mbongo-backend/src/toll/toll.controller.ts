import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import * as QRCode from 'qrcode';
import { z } from 'zod';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe';
import { TollAuth, TollActor, TollGuard } from './toll.auth';
import { TollService } from './toll.service';
import { AdminJwtGuard } from '../admin-auth/guards/admin-jwt.guard';
import { AdminPermissionGuard } from '../admin-auth/guards/admin-permission.guard';
import { RequireAdminPermissions } from '../admin-auth/decorators/require-admin-permissions.decorator';
import { CurrentAdmin } from '../admin-auth/decorators/current-admin.decorator';
import type { AdminJwtPayload } from '../admin-auth/admin-auth.types';
type TollRequest = Request & { toll: TollActor };
const text = z.string().trim().min(1).max(120),
  money = z.string().regex(/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/),
  why = z.string().trim().min(10).max(1000);
const login = z
  .object({ phone: text, password: z.string().min(1).max(72) })
  .strict();
const password = z
  .object({
    currentPassword: z.string().max(72),
    newPassword: z.string().min(8).max(72),
  })
  .strict();
const open = z
  .object({ siteId: text, openingAmount: money, terminalId: text.optional() })
  .strict();
const scan = z
  .object({ shiftId: text, scan: z.string().min(1).max(512) })
  .strict();
const pay = z
  .object({
    shiftId: text,
    ticketId: text,
    digest: z.string().length(64),
    method: z.enum(['CASH', 'PREFUNDED', 'DEMO_DIGITAL']),
    idempotencyKey: z.string().min(8).max(120),
    cashReceived: z.boolean().optional(),
  })
  .strict();
const submit = z.object({ declaredCash: money }).strict();
const review = z
  .object({
    remittedCash: money,
    reason: why,
    depositReference: text.optional(),
  })
  .strict();
const refund = z
  .object({ reason: why, cashReturned: z.boolean().optional() })
  .strict();
const print = z
  .object({ outcome: z.enum(['PRINTED', 'FAILED', 'UNKNOWN']) })
  .strict();
const consume = z
  .object({ receiptToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
  .strict();
const decision = z
  .object({ decision: z.enum(['CONFIRM', 'DECLINE']) })
  .strict();
const company = z
  .object({
    name: text,
    currency: z.enum(['CDF', 'USD']),
    contact: text.optional(),
    customerReference: text.optional(),
  })
  .strict();
const station = z.object({
  name: text, currency:z.enum(['CDF','USD']), address:z.string().trim().min(3).max(300),
  city:text, province:text.optional(), contact:text.optional(),
  beneficiaryName:text, beneficiaryBankName:text,
  beneficiaryAccount:text,
  collectionRoute:z.enum(['UNCONFIGURED','PLATFORM_THEN_SETTLEMENT','DIRECT_TO_BENEFICIARY']).default('UNCONFIGURED'),
  timezone:text.default('Africa/Kinshasa'),
}).strict();
const site = z.object({ name: text, timezone: text }).strict();
const bank = z.object({ reference: text }).strict();
const policy = z
  .object({ cashPolicy: z.enum(['DEFERRED', 'PREFUNDED']) })
  .strict();
const operator = z
  .object({
    companyId: text,
    name: text,
    phone: text,
    roles: z
      .array(
        z.enum([
          'TOLL_AGENT',
          'TOLL_SUPERVISOR',
          'TOLL_CONTROLLER',
          'TOLL_VIEWER',
        ]),
      )
      .min(1)
      .max(4),
    siteIds: z.array(text).min(1).max(50),
    perPaymentLimit: money,
  })
  .strict();
const active = z.object({ active: z.boolean() }).strict();
const terminal = z.object({ label: text, reference: text }).strict();
const access = operator.pick({
  roles: true,
  siteIds: true,
  perPaymentLimit: true,
});
export const tollSchemas = { login, password, open, scan, pay, submit, review, refund, print, consume, decision, company, station, site, bank, policy, operator, active, terminal, access };

@Controller('toll/auth')
export class TollAuthController {
  constructor(
    private readonly auth: TollAuth,
    private readonly service: TollService,
  ) {}
  @Post('login') login(
    @Body(new ZodValidationPipe(login)) d: z.infer<typeof login>,
    @Req() r: Request,
  ) {
    return this.auth.login(d.phone, d.password, r.ip ?? 'unknown');
  }
  @Get('me') @UseGuards(TollGuard) me(@Req() r: TollRequest) {
    return this.service.me(r.toll);
  }
  @Post('password') @UseGuards(TollGuard) changePassword(
    @Req() r: TollRequest,
    @Body(new ZodValidationPipe(password)) d: z.infer<typeof password>,
  ) {
    return this.auth.change(r.toll, d.currentPassword, d.newPassword);
  }
  @Post('logout') @UseGuards(TollGuard) logout(@Req() r: TollRequest) {
    return this.auth.logout(r.toll);
  }
}
@Controller('toll')
@UseGuards(TollGuard)
export class TollController {
  constructor(private readonly service: TollService) {}
  @Get('shifts') shifts(@Req() r: TollRequest) {
    return this.service.shifts(r.toll);
  }
  @Post('shifts') open(
    @Req() r: TollRequest,
    @Body(new ZodValidationPipe(open)) d: z.infer<typeof open>,
  ) {
    return this.service.openShift(
      r.toll,
      d.siteId,
      d.openingAmount,
      d.terminalId,
    );
  }
  @Post('tickets/lookup') lookup(
    @Req() r: TollRequest,
    @Body(new ZodValidationPipe(scan)) d: z.infer<typeof scan>,
  ) {
    return this.service.lookup(r.toll, d.shiftId, d.scan);
  }
  @Post('attempts') pay(
    @Req() r: TollRequest,
    @Body(new ZodValidationPipe(pay)) d: z.infer<typeof pay>,
  ) {
    return this.service.pay(r.toll, d);
  }
  @Get('attempts/by-key/:key') byKey(
    @Req() r: TollRequest,
    @Param('key') key: string,
  ) {
    return this.service.byKey(r.toll, key);
  }
  @Get('attempts/:id') poll(@Req() r: TollRequest, @Param('id') id: string) {
    return this.service.poll(r.toll, id);
  }
  @Get('history') history(
    @Req() r: TollRequest,
    @Query('shiftId') shiftId?: string,
  ) {
    return this.service.history(r.toll, shiftId);
  }
  @Post('shifts/:id/submit') submit(
    @Req() r: TollRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(submit)) d: z.infer<typeof submit>,
  ) {
    return this.service.submitShift(r.toll, id, d.declaredCash);
  }
  @Post('shifts/:id/review') review(
    @Req() r: TollRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(review)) d: z.infer<typeof review>,
  ) {
    return this.service.reviewShift(r.toll, id, d);
  }
  @Post('attempts/:id/settle') settle(
    @Req() r: TollRequest,
    @Param('id') id: string,
  ) {
    return this.service.settle(r.toll, id);
  }
  @Post('attempts/:id/refund') refund(
    @Req() r: TollRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(refund)) d: z.infer<typeof refund>,
  ) {
    return this.service.refund(r.toll, id, d.reason, d.cashReturned);
  }
  @Post('attempts/:id/print') printed(
    @Req() r: TollRequest,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(print)) d: z.infer<typeof print>,
  ) {
    return this.service.printed(r.toll, id, d.outcome);
  }
  @Post('passages/consume') consume(
    @Req() r: TollRequest,
    @Body(new ZodValidationPipe(consume)) d: z.infer<typeof consume>,
  ) {
    return this.service.consume(r.toll, d.receiptToken);
  }
  @Post('synchronise') synchronise(@Req() r: TollRequest) {
    return this.service.synchronise(r.toll);
  }
  @Get('attempts/:id/qr') async qr(
    @Req() r: TollRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const a = await this.service.poll(r.toll, id);
    if (!a.receiptUrl)
      return res.status(409).json({ message: 'Aucun reçu confirmé' });
    res.setHeader('Cache-Control', 'no-store');
    res.type('image/png');
    res.send(
      await QRCode.toBuffer(a.receiptUrl, {
        width: 360,
        margin: 2,
        errorCorrectionLevel: 'M',
      }),
    );
  }
}
@Controller('toll/public')
export class TollPublicController {
  constructor(
    private readonly service: TollService,
    private readonly auth: TollAuth,
  ) {}
  @Get('receipts/:token') async receipt(
    @Param('token') token: string,
    @Req() r: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.throttle('public-receipt-ip:' + r.ip, 60);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return this.service.publicReceipt(token);
  }
  @Get('demo-payer/:token') async payer(
    @Param('token') token: string,
    @Req() r: Request,
  ) {
    await this.auth.throttle('demo-payer-ip:' + r.ip, 40);
    return this.service.publicDemoPayment(token);
  }
  @Post('demo-payer/:token') async approve(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(decision)) d: z.infer<typeof decision>,
    @Req() r: Request,
  ) {
    await this.auth.throttle('demo-payer-ip:' + r.ip, 40);
    return this.service.approveDemoPayment(token, d.decision);
  }
}
@Controller('backoffice/toll')
@UseGuards(AdminJwtGuard, AdminPermissionGuard)
export class TollAdminController {
  constructor(private readonly service: TollService) {}
  @Get() @RequireAdminPermissions('VIEW_TOLL') overview() {
    return this.service.adminOverview();
  }
  @Post('companies') @RequireAdminPermissions('MANAGE_TOLL') company(
    @CurrentAdmin() a: AdminJwtPayload,
    @Body(new ZodValidationPipe(company)) d: z.infer<typeof company>,
  ) {
    return this.service.createCompany(a.sub, d);
  }
  @Post('stations') @RequireAdminPermissions('MANAGE_TOLL') registerStation(
    @CurrentAdmin() a:AdminJwtPayload,
    @Body(new ZodValidationPipe(station)) d:z.infer<typeof station>,
  ){return this.service.registerStation(a.sub,d);}
  @Patch('stations/:id') @RequireAdminPermissions('MANAGE_TOLL') updateStation(
    @CurrentAdmin() a:AdminJwtPayload,@Param('id') id:string,
    @Body(new ZodValidationPipe(station)) d:z.infer<typeof station>,
  ){return this.service.updateStation(a.sub,id,d);}
  @Post('companies/:id/sites') @RequireAdminPermissions('MANAGE_TOLL') site(
    @CurrentAdmin() a: AdminJwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(site)) d: z.infer<typeof site>,
  ) {
    return this.service.createSite(a.sub, id, d);
  }
  @Post('companies/:id/bank-request')
  @RequireAdminPermissions('MANAGE_TOLL')
  requestBank(
    @CurrentAdmin() a: AdminJwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(bank)) d: z.infer<typeof bank>,
  ) {
    return this.service.requestBank(a.sub, id, d.reference);
  }
  @Post('companies/:id/bank-verify-demo')
  @RequireAdminPermissions('APPROVE_TOLL_BANK')
  verify(@CurrentAdmin() a: AdminJwtPayload, @Param('id') id: string) {
    return this.service.verifyBank(a.sub, id);
  }
  @Post('companies/:id/policy-demo')
  @RequireAdminPermissions('MANAGE_TOLL')
  policy(
    @CurrentAdmin() a: AdminJwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(policy)) d: z.infer<typeof policy>,
  ) {
    return this.service.activateDemo(a.sub, id, d.cashPolicy);
  }
  @Post('operators') @RequireAdminPermissions('MANAGE_TOLL') operator(
    @CurrentAdmin() a: AdminJwtPayload,
    @Body(new ZodValidationPipe(operator)) d: z.infer<typeof operator>,
  ) {
    return this.service.createOperator(a.sub, d);
  }
  @Patch('operators/:id') @RequireAdminPermissions('MANAGE_TOLL') active(
    @CurrentAdmin() a: AdminJwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(active)) d: z.infer<typeof active>,
  ) {
    return this.service.suspendOperator(a.sub, id, d.active);
  }
  @Post('operators/:id/reset-password')
  @RequireAdminPermissions('MANAGE_TOLL')
  reset(@CurrentAdmin() a: AdminJwtPayload, @Param('id') id: string) {
    return this.service.resetOperator(a.sub, id);
  }
  @Post('operators/:id/revoke-sessions')
  @RequireAdminPermissions('MANAGE_TOLL')
  revokeSessions(@CurrentAdmin() a: AdminJwtPayload, @Param('id') id: string) {
    return this.service.revokeOperatorSessions(a.sub, id);
  }
  @Post('operators/:id/access') @RequireAdminPermissions('MANAGE_TOLL') access(
    @CurrentAdmin() a: AdminJwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(access)) d: z.infer<typeof access>,
  ) {
    return this.service.updateOperatorAccess(a.sub, id, d);
  }
  @Patch('companies/:id') @RequireAdminPermissions('MANAGE_TOLL') companyActive(
    @CurrentAdmin() a: AdminJwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(active)) d: z.infer<typeof active>,
  ) {
    return this.service.companyActive(a.sub, id, d.active);
  }
  @Post('sites/:id/terminals') @RequireAdminPermissions('MANAGE_TOLL') terminal(
    @CurrentAdmin() a: AdminJwtPayload,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(terminal)) d: z.infer<typeof terminal>,
  ) {
    return this.service.addTerminal(a.sub, id, d);
  }
  @Post('sites/:id/demo-tickets')
  @RequireAdminPermissions('MANAGE_TOLL')
  fixtures(@CurrentAdmin() a: AdminJwtPayload, @Param('id') id: string) {
    return this.service.demoTickets(a.sub, id);
  }
  @Post('sites/:id/demo-ticket-batch')
  @RequireAdminPermissions('MANAGE_TOLL')
  batch(@CurrentAdmin() a: AdminJwtPayload, @Param('id') id: string) {
    return this.service.demoTickets(a.sub, id, true);
  }
  @Get('export') @RequireAdminPermissions('EXPORT_TOLL') async export(
    @Res() res: Response,
  ) {
    const data = await this.service.adminOverview();
    const cell = (v: unknown) =>
      '"' +
      String(v ?? '')
        .replace(/^[=+\-@]/, "'$&")
        .replace(/"/g, '""') +
      '"';
    const csv = [
      [
        'Référence',
        'Entreprise',
        'Site',
        'Ticket',
        'Total',
        'Devise',
        'Paiement',
        'Règlement',
        'Passage',
      ],
      ...data.attempts.map((a) => [
        a.receiptReference,
        a.company,
        a.site,
        a.ticket,
        a.total,
        a.currency,
        a.paymentStatus,
        a.settlementStatus,
        a.passageStatus,
      ]),
    ]
      .map((row) => row.map(cell).join(';'))
      .join('\r\n');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="peage-200-dernieres-operations.csv"',
    );
    res.type('text/csv; charset=utf-8');
    res.send('\uFEFF' + csv);
  }
}
