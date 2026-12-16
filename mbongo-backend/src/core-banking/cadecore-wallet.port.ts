/** Internal integration contract, not the CADECORE HTTP API specification.
 * Identifiers must come from a server-side, verified CADECORE customer binding.
 * Monetary strings preserve the precision of the core banking ledger.
 */
export type CadecoreCurrency = 'CDF' | 'USD';

export interface CadecoreCustomerBinding {
  customerId: string;
  mbongoUserId: string;
}

export interface CadecoreAccount {
  id: string;
  customerId: string;
  accountNumber: string;
  currency: CadecoreCurrency;
  status: 'ACTIVE' | 'BLOCKED' | 'CLOSED' | 'PENDING';
  kind: 'BANK_ACCOUNT' | 'WALLET';
}

export interface CadecoreBalance {
  accountId: string;
  currency: CadecoreCurrency;
  available: string;
  booked: string;
  asOf: string;
}

export interface CadecoreTransferRequest {
  customer: CadecoreCustomerBinding;
  sourceAccountId: string;
  destinationAccountId: string;
  currency: CadecoreCurrency;
  amount: string;
  /** Persist before dispatch; reuse for retries and status queries. */
  idempotencyKey: string;
}

export interface CadecoreTransfer {
  idempotencyKey: string;
  coreReference?: string;
  /** An uncertain result requires reconciliation, never a new debit. */
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'UNKNOWN' | 'REVERSED';
}

/** CADECORE owns balances and postings; Mbongo keeps references and projections.
 * The implementation must authorize ownership/mandates for every operation.
 * No method may substitute local wallet balances when CADECORE is unavailable.
 */
export abstract class CadecoreWalletPort {
  abstract listAccounts(
    customer: CadecoreCustomerBinding,
  ): Promise<CadecoreAccount[]>;
  abstract getBalance(
    customer: CadecoreCustomerBinding,
    accountId: string,
  ): Promise<CadecoreBalance>;
  abstract submitTransfer(
    request: CadecoreTransferRequest,
  ): Promise<CadecoreTransfer>;
  abstract getTransfer(
    customer: CadecoreCustomerBinding,
    idempotencyKey: string,
  ): Promise<CadecoreTransfer>;
}
