import { Prisma } from '@prisma/client';
import { decimal, exactAmount, exactNonNegativeAmount } from './money';
import { serializeMoney } from './money-response.interceptor';
import { knownAmount, sumKnownAmounts } from './currency-display';

describe('exact monetary core and mobile response compatibility', () => {
  it('adds cents exactly and accepts decimal database values in summaries', () => {
    expect(decimal(0.1).plus(0.2).toString()).toBe('0.3');
    expect(knownAmount(new Prisma.Decimal('1.25'))).toBe(1.25);
    expect(sumKnownAmounts([new Prisma.Decimal('0.1'), 0.2])).toBe(0.3);
    expect(sumKnownAmounts([null, 0.2])).toBeNull();
  });
  it('rejects values that would otherwise be silently rounded by the database', () => {
    for (const value of [0.001, -1, 0, Infinity, NaN, 100_000_000_000_000])
      expect(() => exactAmount(value)).toThrow();
    expect(exactAmount(0.01).toString()).toBe('0.01');
  });
  it('keeps JSON amounts numeric and leaves dates and attachments intact', () => {
    const createdAt = new Date();
    const bytes = Buffer.from([0, 255]);
    expect(
      serializeMoney({
        balance: decimal('0.3'),
        data: [{ amount: decimal('1.25') }],
        createdAt,
        bytes,
      }),
    ).toEqual({ balance: 0.3, data: [{ amount: 1.25 }], createdAt, bytes });
  });
  it('accepts a zero agent limit but rejects fractional cents and invalid values', () => {
    expect(exactNonNegativeAmount(0).toString()).toBe('0');
    expect(exactNonNegativeAmount(10.25).toString()).toBe('10.25');
    for (const amount of [-0.01, 0.001, NaN, Infinity])
      expect(() => exactNonNegativeAmount(amount)).toThrow();
  });
});
