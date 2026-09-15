import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';

export type PawapayCurrency = 'CDF' | 'USD';
export type PawapayCorrespondent = 'ORANGE_CD' | 'AIRTEL_CD' | 'MPESA_CD';

export interface PawapayInitResult {
  depositId: string;
  status: 'ACCEPTED' | 'REJECTED';
  rejectionReason?: string;
}

export interface PawapayWebhookPayload {
  depositId: string;
  status: 'COMPLETED' | 'FAILED';
  amount: string;
  currency: string;
  correspondent: string;
  failureReason?: { failureCode: string; failureMessage: string };
}

@Injectable()
export class PawapayService {
  private readonly logger = new Logger(PawapayService.name);
  private readonly apiKey = process.env.PAWAPAY_API_TOKEN ?? '';
  private readonly baseUrl = process.env.PAWAPAY_ENV === 'sandbox'
    ? 'https://api.sandbox.pawapay.cloud'
    : 'https://api.pawapay.cloud';

  // Detect DRC operator from phone number prefix
  detectCorrespondent(phone: string): PawapayCorrespondent | null {
    const cleaned = phone.replace(/\s+/g, '').replace(/^00/, '+');
    const normalized = /^0[7-9]\d{8}$/.test(cleaned)
      ? `+243${cleaned.slice(1)}`
      : /^\d{9}$/.test(cleaned)
        ? `+243${cleaned}`
        : cleaned;

    // Extract 2-digit prefix after +243
    const m = normalized.match(/^\+243(\d{2})/);
    if (!m) return null;
    const prefix = parseInt(m[1], 10);

    // Orange DRC: 84, 85, 86, 89
    if ([84, 85, 86, 89].includes(prefix)) return 'ORANGE_CD';
    // Airtel DRC: 97, 98, 99
    if ([97, 98, 99].includes(prefix)) return 'AIRTEL_CD';
    // Vodacom / M-Pesa DRC: 81, 82, 83
    if ([81, 82, 83].includes(prefix)) return 'MPESA_CD';

    return null;
  }

  normalizePhone(phone: string): string {
    const cleaned = phone.replace(/\s+/g, '').replace(/^00/, '+');
    if (/^0[7-9]\d{8}$/.test(cleaned)) return `+243${cleaned.slice(1)}`;
    if (/^\d{9}$/.test(cleaned)) return `+243${cleaned}`;
    return cleaned;
  }

  async initiateDeposit(opts: {
    amount: number;
    currency: PawapayCurrency;
    phone: string;
    statementDescription?: string;
  }): Promise<PawapayInitResult> {
    const depositId = randomUUID();
    const phone = this.normalizePhone(opts.phone);
    const correspondent = this.detectCorrespondent(phone);

    if (!correspondent) {
      this.logger.warn(`[PAWAPAY] Opérateur non reconnu pour ${phone}`);
      return { depositId, status: 'REJECTED', rejectionReason: 'Opérateur non supporté' };
    }

    if (!this.apiKey) {
      this.logger.warn('[PAWAPAY] PAWAPAY_API_TOKEN absent — mode stub');
      return { depositId, status: 'ACCEPTED' };
    }

    const body = {
      depositId,
      amount: opts.amount.toFixed(2),
      currency: opts.currency,
      correspondent,
      payer: { type: 'MSISDN', address: { value: phone } },
      customerTimestamp: new Date().toISOString(),
      statementDescription: (opts.statementDescription ?? 'MBONGO Depot').slice(0, 22),
    };

    this.logger.log(`[PAWAPAY] Initiation dépôt ${depositId} → ${phone} (${correspondent})`);

    const resp = await fetch(`${this.baseUrl}/deposits`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const json = (await resp.json()) as {
      depositId?: string;
      status?: string;
      rejectionReason?: { rejectionCode?: string; rejectionMessage?: string };
    };

    if (!resp.ok || json.status === 'REJECTED') {
      const reason = json.rejectionReason?.rejectionMessage ?? `HTTP ${resp.status}`;
      this.logger.error(`[PAWAPAY-FAIL] ${depositId} — ${reason}`);
      return { depositId, status: 'REJECTED', rejectionReason: reason };
    }

    this.logger.log(`[PAWAPAY-OK] Dépôt ${depositId} accepté`);
    return { depositId, status: 'ACCEPTED' };
  }
}
