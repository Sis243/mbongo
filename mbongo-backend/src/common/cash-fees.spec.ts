import { Prisma } from '@prisma/client';
import { cashQuote, confirmCashFee } from './cash-fees';

describe('cash fee amounts and accepted totals', () => {
  const fixture = (overrides = {}) => ({
    transactionFee: {
      findUnique: jest.fn().mockResolvedValue({
        isActive: true,
        currency: 'CDF',
        fixedFee: 10,
        percentFee: 1,
        agentFixedCommission: 0,
        agentPercentCommission: 0.5,
        minAmount: 0,
        maxAmount: 5000000,
        ...overrides,
      }),
    },
    appSetting: {
      findUnique: jest.fn().mockResolvedValue({
        value: JSON.stringify({
          referenceRate: 2250,
          buyRate: 2300,
          sellRate: 2200,
        }),
      }),
    },
  });
  it('adds fees to principal and keeps agent commission separately in CDF', async () => {
    const quote = await cashQuote(
      fixture() as never,
      'withdrawal',
      1000,
      'CDF',
      true,
    );
    expect(quote.total.toString()).toBe('1020');
    expect(quote.agentCommissionCdf.toString()).toBe('5');
  });
  it('converts fixed CDF fees and USD commission with exact cent rounding', async () => {
    const quote = await cashQuote(
      fixture() as never,
      'withdrawal',
      10,
      'USD',
      true,
    );
    expect(quote.fee.toString()).toBe('0.1');
    expect(quote.total.toString()).toBe('10.1');
    expect(quote.agentCommissionCdf.toString()).toBe('112.5');
  });
  it('rounds half a cent upward once and never credits a CinetPay agent commission', async () => {
    const quote = await cashQuote(
      fixture({ fixedFee: 0, percentFee: 0.5 }) as never,
      'add-money',
      1,
      'USD',
    );
    expect(quote.fee.toString()).toBe('0.01');
    expect(quote.agentCommissionCdf.toString()).toBe('0');
  });
  it('refuses disabled rules and quotes outside CDF-equivalent limits', async () => {
    await expect(
      cashQuote(fixture({ isActive: false }) as never, 'add-money', 1000),
    ).rejects.toThrow('désactivé');
    await expect(
      cashQuote(fixture({ maxAmount: 20000 }) as never, 'add-money', 10, 'USD'),
    ).rejects.toThrow('limites');
  });
  it('rejects a tariff that would pay more agent commission than collected fees', async () => {
    await expect(
      cashQuote(
        fixture({ fixedFee: 0, percentFee: 0.1 }) as never,
        'withdrawal',
        1000,
        'CDF',
        true,
      ),
    ).rejects.toThrow('dépasse');
  });
  it('requires consent to a positive fee, rejects stale consent, and preserves free legacy consent', () => {
    expect(() => confirmCashFee(new Prisma.Decimal(20))).toThrow('Confirmez');
    expect(() => confirmCashFee(new Prisma.Decimal(20), 19)).toThrow(
      'Confirmez',
    );
    expect(() => confirmCashFee(new Prisma.Decimal(20), 20)).not.toThrow();
    expect(() => confirmCashFee(new Prisma.Decimal(0))).not.toThrow();
  });
});
