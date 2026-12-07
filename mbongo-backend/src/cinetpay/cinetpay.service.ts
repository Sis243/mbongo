import { randomBytes } from 'crypto';
import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

export interface CinetpayCheckoutResult {
  paymentUrl: string;
  paymentToken: string;
  notifyToken: string;
}
export interface CinetpayVerifyResult {
  status: 'ACCEPTED' | 'PENDING' | 'FAILED';
  paymentMethod?: string;
  amount?: number;
  currency?: string;
  transactionId?: string;
}
export class CinetpayNotInitiatedError extends ServiceUnavailableException {
  constructor() {
    super(
      'Authentification du prestataire indisponible. Aucun paiement n’a été initié.',
    );
  }
}
type JsonObject = Record<string, unknown>;
const object = (value: unknown): JsonObject =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonObject)
    : {};
const text = (value: unknown) =>
  typeof value === 'string' ? value : undefined;

/** CinetPay v1 contract: official cinetpay/cinetpay-js auth and payment APIs.
 * Never retry a payment after a transport failure; its outcome is unknown.
 */
@Injectable()
export class CinetpayService {
  #apiKey = process.env.CINETPAY_API_KEY?.trim() ?? '';
  #apiPassword = process.env.CINETPAY_API_PASSWORD?.trim() ?? '';
  #token: string | null = null;
  #tokenUntil = 0;
  #auth: Promise<string> | null = null;
  private readonly environment = process.env.CINETPAY_ENVIRONMENT ?? 'sandbox';
  private readonly notifyUrl =
    process.env.CINETPAY_NOTIFY_URL ??
    'https://mbongo-backend.vercel.app/webhooks/cinetpay';
  private readonly successUrl =
    process.env.CINETPAY_SUCCESS_URL ?? 'https://mbongo.app/payment/success';
  private readonly failedUrl =
    process.env.CINETPAY_FAILED_URL ?? 'https://mbongo.app/payment/failed';
  private get baseUrl() {
    return this.environment === 'production'
      ? 'https://api.cinetpay.co'
      : 'https://api.cinetpay.net';
  }
  isConfigured() {
    return (
      !!this.#apiPassword &&
      ((this.environment === 'sandbox' &&
        this.#apiKey.startsWith('sk_test_')) ||
        (this.environment === 'production' &&
          this.#apiKey.startsWith('sk_live_')))
    );
  }
  toJSON() {
    return {
      provider: 'CinetPay',
      environment: this.environment,
      configured: this.isConfigured(),
    };
  }
  generateTransactionId() {
    return `MB${Date.now().toString(36).toUpperCase()}${randomBytes(6).toString('hex').toUpperCase()}`.slice(
      0,
      30,
    );
  }
  assertAmount(amount: number, currency: string) {
    if (
      !['CDF', 'USD', 'XOF', 'XAF', 'GNF'].includes(currency) ||
      !Number.isSafeInteger(amount) ||
      amount < 100 ||
      amount > 2_500_000
    )
      throw new BadRequestException(
        'Ce prestataire exige un total entier entre 100 et 2 500 000 dans une devise prise en charge. Aucun arrondi automatique n’est effectué.',
      );
  }
  private callback(value: string) {
    try {
      const url = new URL(value);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        value.length > 120
      )
        throw Error();
      return value;
    } catch {
      throw new BadRequestException('URL de retour du prestataire invalide');
    }
  }
  private async json(response: Response) {
    try {
      return object(await response.json());
    } catch {
      throw new ServiceUnavailableException('Réponse du prestataire illisible');
    }
  }
  private async token(): Promise<string> {
    if (this.#token && Date.now() < this.#tokenUntil) return this.#token;
    if (this.#auth) return this.#auth;
    this.#auth = (async () => {
      try {
        if (!this.isConfigured()) throw Error();
        const response = await fetch(`${this.baseUrl}/v1/oauth/login`, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(20_000),
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            api_key: this.#apiKey,
            api_password: this.#apiPassword,
          }),
        });
        const data = await this.json(response);
        const token = text(data.access_token);
        const ttl = Number(data.expires_in);
        if (
          !response.ok ||
          Number(data.code) !== 200 ||
          !token ||
          !Number.isFinite(ttl) ||
          ttl <= 0
        )
          throw Error();
        this.#token = token;
        this.#tokenUntil =
          Date.now() + Math.max(1, Math.min(ttl - 30, 82800)) * 1000;
        return token;
      } catch {
        throw new CinetpayNotInitiatedError();
      }
    })();
    try {
      return await this.#auth;
    } finally {
      this.#auth = null;
    }
  }
  private async request(
    method: 'GET' | 'POST',
    path: string,
    body?: JsonObject,
  ): Promise<JsonObject> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await this.token();
      let response: Response;
      let data: JsonObject;
      try {
        response = await fetch(`${this.baseUrl}${path}`, {
          method,
          redirect: 'error',
          signal: AbortSignal.timeout(20_000),
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        data = await this.json(response);
      } catch {
        throw new ServiceUnavailableException(
          'Résultat du prestataire indisponible. Vérifiez la tentative existante.',
        );
      }
      // Only a confirmed token rejection can retry the same operation.
      if (
        attempt === 0 &&
        (Number(data.code) === 1003 || data.status === 'EXPIRED_TOKEN')
      ) {
        if (this.#token === token) {
          this.#token = null;
          this.#tokenUntil = 0;
        }
        continue;
      }
      if (!response.ok)
        throw new ServiceUnavailableException(
          'Vérification du prestataire indisponible',
        );
      return data;
    }
    throw new ServiceUnavailableException(
      'Session du prestataire indisponible',
    );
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
    returnUrl?: string;
  }): Promise<CinetpayCheckoutResult> {
    this.assertAmount(params.amount, params.currency);
    if (!/^[a-zA-Z0-9-]{1,30}$/.test(params.transactionId))
      throw new BadRequestException('Référence du prestataire invalide');
    const data = await this.request('POST', '/v1/payment', {
      merchant_transaction_id: params.transactionId,
      amount: params.amount,
      currency: params.currency,
      designation: params.description.slice(0, 255),
      lang: 'fr',
      client_first_name:
        params.customerName && params.customerName.length >= 2
          ? params.customerName.slice(0, 255)
          : 'Client',
      client_last_name:
        params.customerSurname && params.customerSurname.length >= 2
          ? params.customerSurname.slice(0, 255)
          : 'MBONGO',
      client_email: params.customerEmail ?? 'noreply@mbongo.cd',
      client_phone_number: params.customerPhone ?? '',
      success_url: this.callback(params.returnUrl ?? this.successUrl),
      failed_url: this.callback(params.returnUrl ?? this.failedUrl),
      notify_url: this.callback(this.notifyUrl),
      channel: 'PUSH',
      direct_pay: false,
    });
    const paymentUrl = text(data.payment_url),
      paymentToken = text(data.payment_token),
      notifyToken = text(data.notify_token);
    if (
      ![100, 200, 2001, 2002].includes(Number(data.code)) ||
      data.merchant_transaction_id !== params.transactionId ||
      !paymentUrl ||
      !paymentToken ||
      !notifyToken
    )
      throw new ServiceUnavailableException(
        'Initialisation du prestataire non confirmée. Vérifiez la tentative existante.',
      );
    try {
      const url = new URL(paymentUrl);
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        !['cinetpay.net', 'cinetpay.co', 'cinetpay.com'].some(
          (domain) =>
            url.hostname === domain || url.hostname.endsWith('.' + domain),
        )
      )
        throw Error();
    } catch {
      throw new ServiceUnavailableException(
        'Adresse de paiement du prestataire non vérifiée',
      );
    }
    return { paymentUrl, paymentToken, notifyToken };
  }
  async verifyPayment(reference: string): Promise<CinetpayVerifyResult> {
    const data = await this.request(
      'GET',
      `/v1/payment/${encodeURIComponent(reference)}`,
    );
    const status =
      data.status === 'SUCCESS' && Number(data.code) === 100
        ? 'ACCEPTED'
        : data.status === 'FAILED' && Number(data.code) === 2010
          ? 'FAILED'
          : 'PENDING';
    const amount =
      (typeof data.amount === 'number' || typeof data.amount === 'string') &&
      String(data.amount).trim() !== ''
        ? Number(data.amount)
        : undefined;
    return {
      status,
      amount,
      currency: text(data.currency),
      transactionId: text(data.merchant_transaction_id),
      paymentMethod: text(data.payment_method),
    };
  }
}
