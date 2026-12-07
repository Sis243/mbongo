import { publicTransactionMetadata } from '../common/public-transaction-metadata';
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { knownAmount, ledgerDenomination } from '../common/currency-display';

@Injectable()
export class WalletService {
  constructor(private readonly prisma: PrismaService) {}

  async getWalletByUserId(userId: string) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { userId },
    });

    if (!wallet) {
      throw new NotFoundException('Wallet introuvable');
    }

    return wallet;
  }

  async getWalletSummary(userId: string) {
    const [wallet, transactions, ledgerEntries] = await Promise.all([
      this.getWalletByUserId(userId),
      this.prisma.transaction.findMany({
        where: {
          OR: [{ senderId: userId }, { receiverId: userId }],
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 10,
      }),
      this.prisma.walletLedgerEntry.findMany({
        where: {
          wallet: {
            userId,
          },
        },
        orderBy: {
          createdAt: 'desc',
        },
        take: 20,
        include: { transaction: true },
      }),
    ]);


    return {
      id: wallet.id,
      balance: wallet.balance,
      usdBalance: knownAmount(wallet.usdBalance),
      currency: 'CDF',
      userId: wallet.userId,
      balances: [
        { currency: 'CDF', balance: knownAmount(wallet.balance) },
        { currency: 'USD', balance: knownAmount(wallet.usdBalance) },
      ],
      recentTransactions: transactions.map((transaction) => this.serializeTransaction(transaction)),
      recentLedgerEntries: ledgerEntries.map((entry) => this.serializeLedgerEntry(entry)),
    };
  }

  async getWalletLedger(userId: string) {
    await this.getWalletByUserId(userId);

    const ledger = await this.prisma.walletLedgerEntry.findMany({
      where: {
        wallet: {
          userId,
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        transaction: true,
      },
    });

    return ledger.map((entry) => this.serializeLedgerEntry(entry));
  }

  private serializeWallet(wallet: { [key: string]: unknown; id: string; balance: number; userId: string }) {
    return wallet;
  }

  private serializeLedgerEntry(entry: {
    metadata?: string | null;
    createdAt?: Date | string;
    transaction?: {
      metadata?: string | null;
      createdAt?: Date | string;
      updatedAt?: Date | string;
      [key: string]: unknown;
    } | null;
    [key: string]: unknown;
  }) {
    return {
      ...entry,
      ...ledgerDenomination(entry),
      metadata: this.parseJsonObject(entry.metadata),
      createdAt: this.serializeDate(entry.createdAt),
      transaction: entry.transaction ? this.serializeTransaction(entry.transaction) : entry.transaction,
    };
  }

  private serializeTransaction(transaction: {
    metadata?: string | null;
    createdAt?: Date | string;
    updatedAt?: Date | string;
    [key: string]: unknown;
  }) {
    return {
      ...transaction,
      metadata: publicTransactionMetadata(this.parseJsonObject(transaction.metadata), transaction.type),
      createdAt: this.serializeDate(transaction.createdAt),
      updatedAt: this.serializeDate(transaction.updatedAt),
    };
  }

  private serializeDate(value?: Date | string) {
    if (!value) return value;
    return value instanceof Date ? value.toISOString() : value;
  }

  private parseJsonObject(value?: string | null): Record<string, unknown> {
    if (!value) return {};

    try {
      const parsed = JSON.parse(value) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
}
