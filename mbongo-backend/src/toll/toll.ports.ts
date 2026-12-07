import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { isProductionLike } from '../config/runtime-config';
import { isTollCloudDemo } from './toll.cloud-demo';

export type IssuerTicket = {
  issuer: string;
  reference: string;
  amount: string;
  fee: string;
  currency: 'CDF' | 'USD';
  expiresAt: string;
  category?: string;
  plate?: string;
};
export interface TicketIssuerPort {
  lookup(reference: string, issuer: string): Promise<IssuerTicket>;
  notifyPaid(event: {
    eventId: string;
    ticket: string;
    payment: string;
    amount: string;
    currency: string;
  }): Promise<{ acknowledgement: string }>;
}
export interface BankSettlementPort {
  verifyAccount(
    reference: string,
    expectedHolder: string,
    currency: string,
  ): Promise<{ verified: boolean; holder: string; currency: string }>;
  settle(input: {
    idempotencyKey: string;
    sourceReference: string;
    beneficiaryReference: string;
    amount: string;
    currency: string;
  }): Promise<{
    status: 'CONFIRMED' | 'UNKNOWN' | 'DECLINED';
    reference?: string;
  }>;
  status(
    idempotencyKey: string,
  ): Promise<{
    status: 'CONFIRMED' | 'UNKNOWN' | 'DECLINED';
    reference?: string;
  }>;
}
export interface PaymentPort {
  // A toll operator session is never an authorisation to debit a customer's wallet.
  request(input: {
    attemptId: string;
    amount: string;
    currency: string;
    payerAuthorization: string;
  }): Promise<{
    status: 'CONFIRMED' | 'UNKNOWN' | 'DECLINED';
    reference?: string;
  }>;
  status(
    attemptId: string,
  ): Promise<{
    status: 'CONFIRMED' | 'UNKNOWN' | 'DECLINED';
    reference?: string;
  }>;
}
export interface PrinterPort {
  capabilities(): { widthMm: (58 | 80)[]; hardwareConnected: boolean };
  print(
    receiptReference: string,
    widthMm: 58 | 80,
    duplicate: boolean,
  ): Promise<{ outcome: 'PRINTED' | 'FAILED' | 'UNKNOWN' }>;
}
/** Live connectors deliberately fail closed until contracts and equipment are supplied. */
@Injectable()
export class TollConnectors {
  isPlatform() {
    return process.env.TOLL_MODULE_ENABLED === 'true' &&
      process.env.VERCEL_PROJECT_ID === 'prj_eiN0S9F44CnSzfr9VGsqkUNGVLx0';
  }
  assertWorkspace(companyMode?: string) {
    if (this.isPlatform() && companyMode !== 'DEMO') return;
    this.assertDemo(companyMode);
  }
  verifyDemoAccount(reference: string, holder: string, currency: string) {
    this.assertDemo();
    const accounts: Record<string, { holder: string; currency: string }> = {
      'DEMO-CADECO-CDF-A': { holder: 'Routes Démo CDF', currency: 'CDF' },
      'DEMO-CADECO-USD-A': { holder: 'Routes Démo USD', currency: 'USD' },
      'DEMO-CADECO-CDF-B': { holder: 'Routes Démo Est', currency: 'CDF' },
    };
    const account = accounts[reference];
    return account && account.holder === holder && account.currency === currency
      ? account
      : null;
  }
  assertDemo(companyMode?: string) {
    if (isTollCloudDemo() && process.env.TOLL_DEMO_MODE === 'true' && (!companyMode || companyMode === 'DEMO')) return;
    let allowed = false;
    try {
      const u = new URL(
        process.env.MBONGO_URL ?? process.env.DATABASE_URL ?? '',
      );
      allowed =
        ['postgres:', 'postgresql:'].includes(u.protocol) &&
        !u.search &&
        !u.hash &&
        ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) &&
        /^\/mbongo_toll_(?:demo|qa)(?:_\d+)?$/.test(u.pathname);
    } catch {
      /* Disabled by default. */
    }
    if (
      isProductionLike() ||
      process.env.TOLL_DEMO_MODE !== 'true' ||
      !allowed ||
      (companyMode && companyMode !== 'DEMO')
    ) {
      throw new ServiceUnavailableException(
        'Péage non connecté : démonstration autorisée uniquement sur une base locale isolée.',
      );
    }
  }
  liveUnavailable(): never {
    throw new ServiceUnavailableException(
      'Connecteur réel non configuré : aucun débit ni crédit bancaire exécuté.',
    );
  }
  receiptOrigin() {
    this.assertDemo();
    const value = process.env.TOLL_PUBLIC_ORIGIN ?? 'http://localhost:3118';
    if (isTollCloudDemo() && value === 'https://mbongo-peage-test.vercel.app') return value;
    const u = new URL(value);
    if (
      u.username ||
      u.password ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
      !['http:', 'https:'].includes(u.protocol)
    )
      throw new ServiceUnavailableException(
        'Origine de démonstration non autorisée',
      );
    return u.origin;
  }
}
