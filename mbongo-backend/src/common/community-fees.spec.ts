import {
  communityFee,
  communityFeePolicy,
  confirmCommunityFee,
} from './community-fees';
import { decimal } from './money';

describe('community tariff agreement', () => {
  it.each([
    ['tontine', 0.5],
    ['money-request', 1],
  ] as const)('uses the final default for %s', async (id, percent) => {
    const db = {
      transactionFee: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    expect(
      (await communityFeePolicy(db as never, id, 'CDF')).percentFee.toNumber(),
    ).toBe(percent);
  });
  it('uses exact rounding and requires agreement before charging a tontine policy', () => {
    const policy = { percentFee: decimal(1), fixedFee: decimal(0) };
    expect(communityFee(3000, policy).toString()).toBe('30');
    expect(
      communityFee(1.5, { ...policy, percentFee: decimal(0.5) }).toString(),
    ).toBe('0.01');
    expect(() => confirmCommunityFee(policy)).toThrow('Confirmez');
    expect(() =>
      confirmCommunityFee(policy, {
        acceptedFeePercent: 0.5,
        acceptedFixedFee: 0,
      }),
    ).toThrow('Confirmez');
    expect(() =>
      confirmCommunityFee(policy, {
        acceptedFeePercent: 1,
        acceptedFixedFee: 0,
      }),
    ).not.toThrow();
  });
  it('honors an explicitly free agreement, never replaces zero with a default', async () => {
    const db = {
      transactionFee: {
        findUnique: jest.fn().mockResolvedValue({
          isActive: true,
          currency: 'CDF',
          percentFee: 0,
          fixedFee: 0,
        }),
      },
    };
    const policy = await communityFeePolicy(db as never, 'tontine', 'CDF');
    expect(communityFee(3000, policy).toString()).toBe('0');
    expect(() => confirmCommunityFee(policy)).not.toThrow();
  });
  it.each([
    { isActive: false, currency: 'CDF', percentFee: 1 },
    { isActive: true, currency: 'CDF', percentFee: -1 },
    { isActive: true, currency: 'CDF', percentFee: 100 },
    { isActive: true, currency: 'USD', percentFee: 1 },
  ])('refuses a disabled or invalid rule: %j', async (rule) => {
    const db = {
      transactionFee: {
        findUnique: jest.fn().mockResolvedValue({ fixedFee: 0, ...rule }),
      },
    };
    await expect(
      communityFeePolicy(db as never, 'tontine', 'CDF'),
    ).rejects.toThrow();
  });
});
