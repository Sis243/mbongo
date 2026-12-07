import { BadRequestException } from '@nestjs/common';
/** Exact hundredths for CDF/USD. No binary floating point enters a toll calculation. */
export function minor(value: unknown, allowZero = true): bigint {
  if (
    typeof value !== 'string' ||
    !/^(?:0|[1-9]\d{0,13})(?:\.\d{1,2})?$/.test(value)
  )
    throw new BadRequestException(
      'Montant décimal invalide (exemple : 1250.50)',
    );
  const [whole, fraction = ''] = value.split('.');
  const n = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (!allowZero && n === 0n)
    throw new BadRequestException('Le montant doit être positif');
  return n;
}
export function amount(n: bigint): string {
  const sign = n < 0n ? '-' : '';
  const v = n < 0n ? -n : n;
  return (
    sign + (v / 100n).toString() + '.' + (v % 100n).toString().padStart(2, '0')
  );
}
export function decimalMinor(v: { toFixed: (n: number) => string }): bigint {
  return minor(v.toFixed(2));
}
