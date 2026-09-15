import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Logger,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { JwtRequestUser } from '../auth/auth.types';
import { TransactionsService } from '../transactions/transactions.service';

@ApiTags('CinetPay')
@Controller()
export class CinetpayController {
  private readonly logger = new Logger(CinetpayController.name);

  constructor(private readonly transactions: TransactionsService) {}

  /** Initie un dépôt via CinetPay — retourne une URL de paiement */
  @Post('transactions/deposit/cinetpay')
  @UseGuards(JwtAuthGuard)
  async depositCinetpay(
    @Body() body: { amount: number; currency?: string; description?: string },
    @CurrentUser() user: JwtRequestUser,
  ) {
    if (!body.amount || body.amount <= 0) throw new BadRequestException('Montant invalide');
    return this.transactions.createCinetpayDeposit(user.userId, body);
  }

  /** Webhook reçu par CinetPay après paiement — pas d'authentification JWT */
  @Post('webhooks/cinetpay')
  @HttpCode(200)
  async handleWebhook(@Body() payload: Record<string, string>) {
    const merchantTxId = payload['merchant_transaction_id'];
    const notifyToken = payload['notify_token'];

    this.logger.log(`[CINETPAY-WEBHOOK] merchant_transaction_id=${merchantTxId}`);

    if (!merchantTxId) return { received: true };

    // Traitement asynchrone — on répond 200 immédiatement comme demandé par CinetPay
    this.transactions.confirmCinetpayDeposit(merchantTxId, notifyToken ?? '').catch((e) =>
      this.logger.error(`[CINETPAY-WEBHOOK] Erreur traitement: ${e}`),
    );

    return { received: true };
  }
}
