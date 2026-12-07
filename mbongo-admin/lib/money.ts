export type Currency = 'CDF' | 'USD';
export const currencies: Currency[] = ['CDF', 'USD'];
export type WalletBalances = { id?: string; balance?: number | null; usdBalance?: number | null };

export function amount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function formatMoney(value: unknown, currency?: string | null) {
  const known = amount(value);
  if (known === null) return '—';
  const label = currency || 'Devise inconnue';
  return `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(known)} ${label}`;
}

export function pocket(wallet: WalletBalances | null | undefined, currency: Currency) {
  return amount(currency === 'USD' ? wallet?.usdBalance : wallet?.balance);
}

export function sumAmounts(values: unknown[]): number | null {
  if (values.some(value => amount(value) === null)) return null;
  return Number((values as number[]).reduce((sum, value) => sum + value, 0).toFixed(2));
}

export function downloadCsv(name: string, rows: unknown[][]) {
  const csv = '\uFEFF' + rows.map(row => row.map(value => {
    let cell = value == null ? '' : String(value);
    if (typeof value === 'string' && /^[=+@\-\t\r]/.test(cell)) cell = "'" + cell;
    return `"${cell.replace(/"/g, '""')}"`;
  }).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
