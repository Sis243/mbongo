/// <reference types="jest" />

import { ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CadecoreCoreBankingAdapter } from './cadecore-core-banking.adapter';
import { CadecoreWalletPort } from './cadecore-wallet.port';
import { createCoreBankingAdapter } from './core-banking.factory';
import { CoreBankingModule } from './core-banking.module';
import { CoreBankingController } from './core-banking.controller';
import { MockCoreBankingAdapter } from './mock-core-banking.adapter';
import { ShadozCoreBankingAdapter } from './shadoz-core-banking.adapter';
import { PrismaService } from '../prisma/prisma.service';
import { TransactionsService } from '../transactions/transactions.service';

describe('CADECORE integration preparation', () => {
  const originalEnv = process.env;
  const customer = { customerId: 'core-customer', mbongoUserId: 'user' };
  const transfer = {
    customer,
    sourceAccountId: 'bank',
    destinationAccountId: 'wallet',
    currency: 'CDF' as const,
    amount: '1000.00',
    idempotencyKey: 'operation-1',
  };

  beforeEach(() => {
    process.env = { ...originalEnv, NODE_ENV: 'test' };
    delete process.env.CORE_BANKING_PROVIDER;
    delete process.env.SHADOZ_BASE_URL;
  });
  afterEach(() => {
    process.env = originalEnv;
  });

  it('selects CADECORE even when a legacy Shadoz URL exists', () => {
    process.env.CORE_BANKING_PROVIDER = 'cadecore';
    process.env.SHADOZ_BASE_URL = 'https://legacy.example.test';
    const adapter = new CadecoreCoreBankingAdapter();
    expect(createCoreBankingAdapter(adapter)).toBe(adapter);
  });

  it('shares the CADECORE adapter through both injection contracts', async () => {
    process.env.CORE_BANKING_PROVIDER = 'cadecore';
    const module = await Test.createTestingModule({
      imports: [CoreBankingModule],
    })
      .useMocker((token) => (token === PrismaService ? {} : undefined))
      .compile();
    expect(module.get(CadecoreWalletPort)).toBe(
      module.get('CORE_BANKING_ADAPTER'),
    );
    await module.close();
  });

  it.each(['lookup', 'accounts', 'balance', 'transfer', 'status'])(
    'refuses %s until the API contract is implemented',
    async (operation) => {
      const adapter = new CadecoreCoreBankingAdapter();
      const calls = {
        lookup: () => adapter.lookupAccount('00032-001-01587435-25'),
        accounts: () => adapter.listAccounts(customer),
        balance: () => adapter.getBalance(customer, 'wallet'),
        transfer: () => adapter.submitTransfer(transfer),
        status: () => adapter.getTransfer(customer, transfer.idempotencyKey),
      };
      await expect(calls[operation]()).rejects.toMatchObject({
        response: { code: 'CADECORE_NOT_CONFIGURED' },
      });
    },
  );

  it.each(['wallet-to-bank', 'bank-to-wallet'])(
    'never simulates %s when CADECORE is selected',
    async (direction) => {
      process.env.CORE_BANKING_PROVIDER = 'cadecore';
      const prisma = {
        $transaction: jest.fn(),
        kycSubmission: { findFirst: jest.fn() },
      };
      const service = new TransactionsService(
        prisma as never,
        {} as never,
        {} as never,
        {} as never,
        null as never,
        null as never,
      );
      const result =
        direction === 'wallet-to-bank'
          ? service.transferWalletToAccount('user', 'bank', 1000)
          : service.transferAccountToWallet('user', 'bank', 1000);
      await expect(result).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.kycSubmission.findFirst).not.toHaveBeenCalled();
    },
  );

  it('does not expose local cached balances as core balances', async () => {
    process.env.CORE_BANKING_PROVIDER = 'cadecore';
    const prisma = { linkedBankAccount: { findMany: jest.fn() } };
    const controller = new CoreBankingController(
      new CadecoreCoreBankingAdapter(),
      prisma as never,
    );
    await expect(
      controller.getLinkedAccounts({ userId: 'user' } as never),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(prisma.linkedBankAccount.findMany).not.toHaveBeenCalled();
  });

  it('preserves the unconfigured development provider', () => {
    expect(
      createCoreBankingAdapter(new CadecoreCoreBankingAdapter()),
    ).toBeInstanceOf(MockCoreBankingAdapter);
  });

  it('preserves the configured legacy provider', () => {
    process.env.SHADOZ_BASE_URL = 'https://legacy.example.test';
    expect(
      createCoreBankingAdapter(new CadecoreCoreBankingAdapter()),
    ).toBeInstanceOf(ShadozCoreBankingAdapter);
  });

  it.each(['production', 'staging'])(
    'forbids an explicit mock in %s',
    (environment) => {
      process.env.NODE_ENV = environment;
      process.env.CORE_BANKING_PROVIDER = 'mock';
      expect(() =>
        createCoreBankingAdapter(new CadecoreCoreBankingAdapter()),
      ).toThrow('Mock core banking interdit');
    },
  );

  it('refuses unknown providers instead of silently selecting demo accounts', () => {
    process.env.CORE_BANKING_PROVIDER = 'cadcore';
    expect(() =>
      createCoreBankingAdapter(new CadecoreCoreBankingAdapter()),
    ).toThrow('CORE_BANKING_PROVIDER');
  });

  it('requires an explicit URL for the Shadoz provider', () => {
    process.env.CORE_BANKING_PROVIDER = 'shadoz';
    expect(() =>
      createCoreBankingAdapter(new CadecoreCoreBankingAdapter()),
    ).toThrow('SHADOZ_BASE_URL');
  });
});
