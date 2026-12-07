import { TollConnectors } from './toll.ports';
import { amount, minor } from './toll.money';
describe('toll financial boundaries', () => {
  const keys = [
    'NODE_ENV',
    'TOLL_DEMO_MODE',
    'MBONGO_URL',
    'DATABASE_URL',
    'TOLL_PUBLIC_ORIGIN',
  ] as const;
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.TOLL_DEMO_MODE = 'true';
    process.env.MBONGO_URL =
      'postgresql://postgres@127.0.0.1:54331/mbongo_toll_qa_99';
    delete process.env.TOLL_PUBLIC_ORIGIN;
  });
  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });
  test.each(['production', 'staging'])('blocks demonstration in %s', (env) => {
    process.env.NODE_ENV = env;
    expect(() => new TollConnectors().assertDemo()).toThrow();
  });
  test.each([
    'postgresql://example.invalid/mbongo_toll_qa_99',
    'postgresql://127.0.0.1/mbongo',
    'http://127.0.0.1/mbongo_toll_qa_99',
    'postgresql://127.0.0.1/mbongo_toll_qa_99?host=example.invalid',
  ])('blocks non-isolated connection %s', (url) => {
    process.env.MBONGO_URL = url;
    expect(() => new TollConnectors().assertDemo()).toThrow();
  });
  test('requires explicit opt-in and DEMO company', () => {
    const p = new TollConnectors();
    expect(() => p.assertDemo('LIVE')).toThrow();
    process.env.TOLL_DEMO_MODE = 'false';
    expect(() => p.assertDemo()).toThrow();
  });
  test('verifies holder and currency against the fixed fictional bank register', () => {
    const p = new TollConnectors();
    expect(
      p.verifyDemoAccount('DEMO-CADECO-CDF-A', 'Routes Démo CDF', 'CDF'),
    ).toEqual({ holder: 'Routes Démo CDF', currency: 'CDF' });
    expect(
      p.verifyDemoAccount('DEMO-CADECO-CDF-A', 'Another holder', 'CDF'),
    ).toBeNull();
    expect(
      p.verifyDemoAccount('DEMO-CADECO-CDF-A', 'Routes Démo CDF', 'USD'),
    ).toBeNull();
  });
  test('does not accept a remote receipt origin during local demonstration', () => {
    process.env.TOLL_PUBLIC_ORIGIN = 'https://example.invalid';
    expect(() => new TollConnectors().receiptOrigin()).toThrow();
  });
  test('sums exact cents', () => {
    expect(amount(minor('0.10') + minor('0.20'))).toBe('0.30');
    expect(amount(0n)).toBe('0.00');
    expect(amount(-123n)).toBe('-1.23');
  });
  test.each([
    0.1,
    '-0.01',
    '0.001',
    '1e3',
    'NaN',
    'Infinity',
    '01.00',
    '100000000000000.00',
  ])('rejects unsafe money %s', (v) => expect(() => minor(v)).toThrow());
});
