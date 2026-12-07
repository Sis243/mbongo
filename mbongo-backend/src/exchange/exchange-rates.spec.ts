import { readExchangeRates, referenceCurrency, validateExchangeRates } from './exchange-rates';
import { ExchangeService } from './exchange.service';

describe('separate reference and customer exchange rates', () => {
  function fixture(value: string | null = JSON.stringify({ referenceRate: 2250, buyRate: 2300, sellRate: 2250 })) {
    const db = { appSetting: { findUnique: jest.fn().mockResolvedValue(value === null ? null : { value }) },
      currency: { findMany: jest.fn().mockResolvedValue([{ id: 'CDF', rate: 2850 }, { id: 'USD', rate: 1 }]) } };
    return { db, service: new ExchangeService(db as never) };
  }
  it('uses the agreed 2250 reference, 2300 purchase and 2250 sale independently of legacy Currency values', async () => {
    const { service } = fixture();
    expect(await service.getRates()).toMatchObject({ referenceRate: 2250, buyRate: 2300, sellRate: 2250 });
    expect(await service.quote('a', 23000, 'CDF_TO_USD')).toMatchObject({ usdAmount: 10, cdfAmount: 23000, rate: 2300 });
    expect(await service.quote('a', 10, 'USD_TO_CDF')).toMatchObject({ usdAmount: 10, cdfAmount: 22500, rate: 2250 });
  });
  it('uses a complete saved configuration and exposes reference units per USD', async () => {
    const rates = { referenceRate: 2260, buyRate: 2400, sellRate: 2200 };
    expect(await readExchangeRates(fixture(JSON.stringify(rates)).db as never)).toEqual(rates);
    expect(referenceCurrency({ id: 'CDF', rate: 2850, rateLabel: 'old' }, rates).rate).toBe(2260);
    expect(referenceCurrency({ id: 'USD', rate: 10, rateLabel: 'old' }, rates).rate).toBe(1);
  });
  it.each(['null', '{}', '{broken', '{"referenceRate":2250,"buyRate":2200,"sellRate":2300}'])('fails closed for invalid saved configuration %s', async value => {
    await expect(fixture(value).service.getRates()).rejects.toThrow('Configuration');
  });
  it('blocks exchange when no rates have been saved, without a hardcoded fallback', async () => {
    await expect(fixture(null).service.getRates()).rejects.toThrow('Configurez');
  });
  it('rejects negative, nonfinite and inverted rates', () => {
    for (const buyRate of [0, -1, NaN, Infinity, 2300.001, 2200]) expect(() => validateExchangeRates({ referenceRate: 2250, buyRate, sellRate: 2250 })).toThrow();
  });
  it('never creates value by rounding up tiny purchases', async () => {
    const { service } = fixture();
    await expect(service.quote('a', 12, 'CDF_TO_USD')).rejects.toThrow('Montant trop faible');
    expect((await service.quote('a', 46, 'CDF_TO_USD')).usdAmount).toBe(.02);
    expect((await service.quote('a', .02, 'USD_TO_CDF')).cdfAmount).toBe(45);
  });
});
