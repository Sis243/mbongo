import { BadRequestException, Injectable, Logger } from '@nestjs/common';

export interface CinetpayCheckoutResult {
  paymentUrl: string;
  paymentToken: string;
  notifyToken: string;
}

export interface CinetpayVerifyResult {
  status: 'ACCEPTED' | 'PENDING' | 'FAILED';
  paymentMethod?: string;
}

@Injectable()
export class CinetpayService {
  private readonly logger = new Logger(CinetpayService.name);
  private readonly apiKey = process.env.CINETPAY_API_KEY ?? '';
  private readonly apiPassword = process.env.CINETPAY_API_PASSWORD ?? '';
  private readonly notifyUrl =
    process.env.CINETPAY_NOTIFY_URL ?? 'https://mbongo-backend.vercel.app/webhooks/cinetpay';
  private readonly successUrl =
    process.env.CINETPAY_SUCCESS_URL ?? 'https://mbongo.app/payment/success';
  private readonly failedUrl =
    process.env.CINETPAY_FAILED_URL ?? 'https://mbongo.app/payment/failed';

  private readonly baseUrl = 'https://api.cinetpay.net';

  isConfigured(): boolean {
    return !!(this.apiKey && this.apiPassword);
  }

  private get authHeader(): string {
    const creds = Buffer.from(`${this.apiKey}:${this.apiPassword}`).toString('base64');
    return `Basic ${creds}`;
  }

  /** Identifiant unique ≤ 30 caractères alphanumériques */
  generateTransactionId(): string {
    const ts = Date.now().toString(36).toUpperCase();
    return `MB${ts}`.slice(0, 30);
  }

  async initiateCheckout(params: {
    transactionId: string;
    amount: number;
    currency: string;
    description: string;
    customerName?: string;
    customerSurname?: string;
    customerPhone?: string;
    customerEmail?: string;
  }): Promise<CinetpayCheckoutResult> {
    const body = {
      merchant_transaction_id: params.transactionId,
      amount: Math.round(params.amount),
      currency: params.currency,
      designation: params.description,
      lang: 'fr',
      client_first_name: params.customerName ?? 'Client',
      client_last_name: params.customerSurname ?? 'MBONGO',
      client_email: params.customerEmail ?? 'noreply@mbongo.cd',
      client_phone_number: params.customerPhone ?? '',
      success_url: this.successUrl,
      failed_url: this.failedUrl,
      notify_url: this.notifyUrl,
      direct_pay: false,
    };

    const resp = await fetch(`${this.baseUrl}/v1/payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: this.authHeader,
      },
      body: JSON.stringify(body),
    });

    let json: Record<string, unknown>;
    try {
      json = (await resp.json()) as Record<string, unknown>;
    } catch {
      const raw = await resp.text().catch(() => '(unreadable)');
      this.logger.error(`[CINETPAY] Réponse non-JSON (HTTP ${resp.status}): ${raw}`);
      throw new BadRequestException(`CinetPay: réponse invalide (HTTP ${resp.status})`);
    }

    this.logger.log(`[CINETPAY] Réponse checkout: ${JSON.stringify(json)}`);

    const code = json['code'] as number | undefined;
    const paymentUrl = (json['payment_url'] ?? json['data']?.['payment_url']) as string | undefined;
    const paymentToken = (json['payment_token'] ?? json['data']?.['payment_token'] ?? '') as string;
    const notifyToken = (json['notify_token'] ?? json['data']?.['notify_token'] ?? '') as string;

    if (!paymentUrl) {
      const statusMsg = (json['status'] ?? json['message'] ?? `code=${code}`) as string;
      this.logger.error(`[CINETPAY] Checkout échoué: ${JSON.stringify(json)}`);
      throw new BadRequestException(`CinetPay: ${statusMsg}`);
    }

    this.logger.log(`[CINETPAY] Checkout créé: ${params.transactionId}`);
    return {
      paymentUrl,
      paymentToken,
      notifyToken,
    };
  }

  async verifyPayment(transactionId: string): Promise<CinetpayVerifyResult> {
    const resp = await fetch(
      `${this.baseUrl}/v1/payment/${encodeURIComponent(transactionId)}`,
      {
        method: 'GET',
        headers: { Authorization: this.authHeader },
      },
    );

    const json = (await resp.json()) as {
      code: number;
      status?: string;
      payment_method?: string;
    };

    // code 100 = SUCCESS, tout autre code = pas encore ACCEPTED
    if (json.code !== 100 || !json.status) {
      this.logger.warn(`[CINETPAY] Vérification inconcluante: code=${json.code}`);
      return { status: 'PENDING' };
    }

    const status =
      json.status === 'SUCCESS'
        ? 'ACCEPTED'
        : json.status === 'FAILED'
          ? 'FAILED'
          : 'PENDING';

    return { status, paymentMethod: json.payment_method };
  }
}
