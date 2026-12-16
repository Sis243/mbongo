import { ServiceUnavailableException } from '@nestjs/common';
import type {
  BankAccountLookup,
  CoreBankingAdapter,
} from './core-banking-adapter.interface';
import { CadecoreWalletPort } from './cadecore-wallet.port';
import type {
  CadecoreAccount,
  CadecoreBalance,
  CadecoreCustomerBinding,
  CadecoreTransfer,
  CadecoreTransferRequest,
} from './cadecore-wallet.port';

export function cadecoreUnavailable(): never {
  throw new ServiceUnavailableException({
    code: 'CADECORE_NOT_CONFIGURED',
    message:
      'Integration CADECORE en preparation : connexion bancaire indisponible',
  });
}

/** Connection placeholder until CADECORE supplies its API and sandbox contracts.
 * Explicit selection never falls back to demo accounts or the local ledger.
 */
export class CadecoreCoreBankingAdapter
  extends CadecoreWalletPort
  implements CoreBankingAdapter
{
  async lookupAccount(_accountNumber: string): Promise<BankAccountLookup> {
    return cadecoreUnavailable();
  }

  async listAccounts(
    _customer: CadecoreCustomerBinding,
  ): Promise<CadecoreAccount[]> {
    return cadecoreUnavailable();
  }

  async getBalance(
    _customer: CadecoreCustomerBinding,
    _accountId: string,
  ): Promise<CadecoreBalance> {
    return cadecoreUnavailable();
  }

  async submitTransfer(
    _request: CadecoreTransferRequest,
  ): Promise<CadecoreTransfer> {
    return cadecoreUnavailable();
  }

  async getTransfer(
    _customer: CadecoreCustomerBinding,
    _idempotencyKey: string,
  ): Promise<CadecoreTransfer> {
    return cadecoreUnavailable();
  }
}
