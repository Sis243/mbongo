import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Logger,
  Optional,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { JwtRequestUser } from '../auth/auth.types';
import { TransactionsService } from '../transactions/transactions.service';
import { CinetpayDepositDto } from '../transactions/dto/cash-quote.dto';
import { PaymentLinkExternalService } from '../payment-links/payment-link-external.service';

@ApiTags('CinetPay')
@Controller()
export class CinetpayController {
  private readonly logger = new Logger(CinetpayController.name);

  constructor(
    private readonly transactions: TransactionsService,
    @Optional() private readonly external?: PaymentLinkExternalService,
  ) {}

  /** Initie un dépôt via CinetPay — retourne une URL de paiement */
  @Post('transactions/deposit/cinetpay')
  @UseGuards(JwtAuthGuard)
  async depositCinetpay(
    @Body() body: CinetpayDepositDto,
    @CurrentUser() user: JwtRequestUser,
  ) {
    if (!body.amount || body.amount <= 0)
      throw new BadRequestException('Montant invalide');
    return this.transactions.createCinetpayDeposit(user.userId, body);
  }

  /** Webhook reçu par CinetPay après paiement — pas d'authentification JWT */
  @Post('webhooks/cinetpay')
  @HttpCode(200)
  async handleWebhook(@Body() payload: Record<string, string>) {
    const merchantTxId = payload['merchant_transaction_id'];
    const notifyToken = payload['notify_token'];

    this.logger.log(
      `[CINETPAY-WEBHOOK] merchant_transaction_id=${merchantTxId}`,
    );

    if (
      typeof merchantTxId !== 'string' ||
      !merchantTxId ||
      merchantTxId.length > 80
    )
      return { received: true };
    const safeToken = typeof notifyToken === 'string' ? notifyToken : '';
    if (await this.external?.confirm(merchantTxId, safeToken))
      return { received: true };

    // Await durable settlement work before acknowledging; serverless runtimes
    // may freeze an invocation immediately after the response is sent.
    await this.transactions.confirmCinetpayDeposit(merchantTxId, safeToken);

    return { received: true };
  }
}
