import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { randomBytes } from 'crypto';
import { PaymentLinkExternalService } from './payment-link-external.service';
import {
  GuestPaymentAttemptDto,
  GuestPaymentStartDto,
} from './payment-link-external.dto';
import { paymentLinkPage } from './payment-link-page';

@Controller()
export class PaymentLinkPublicController {
  constructor(private readonly external: PaymentLinkExternalService) {}
  @Get('pay/:id')
  page(@Param('id') id: string, @Res() response: Response) {
    if (!/^[a-zA-Z0-9-]{1,80}$/.test(id))
      throw new BadRequestException('Lien invalide');
    const nonce = randomBytes(18).toString('base64');
    response.setHeader(
      'Content-Security-Policy',
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`,
    );
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.type('html').send(paymentLinkPage(id, nonce));
  }
  @Get('public/payment-links/:id')
  @Header('Cache-Control', 'no-store')
  quote(@Param('id') id: string) {
    return this.external.quote(id);
  }
  @Post('public/payment-links/:id/external')
  @Header('Cache-Control', 'no-store')
  start(@Param('id') id: string, @Body() body: GuestPaymentStartDto) {
    return this.external.start(id, body);
  }
  @Post('public/payment-links/:id/status')
  @Header('Cache-Control', 'no-store')
  status(@Param('id') id: string, @Body() body: GuestPaymentAttemptDto) {
    return this.external.status(id, body);
  }
}
