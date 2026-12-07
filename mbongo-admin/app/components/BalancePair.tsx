import { formatMoney, pocket, type WalletBalances } from '@/lib/money';

export function BalancePair({ wallet }: { wallet?: WalletBalances | null }) {
  return <dl className="grid gap-3 sm:grid-cols-2">
    {(['CDF', 'USD'] as const).map(currency => <div key={currency} className="rounded-md border border-border bg-muted/30 p-3">
      <dt className="text-xs text-muted-foreground">Solde {currency}</dt>
      <dd className="mt-1 break-words text-lg font-semibold tabular-nums">{formatMoney(pocket(wallet, currency), currency)}</dd>
      {pocket(wallet, currency) === null && <p className="mt-1 text-xs text-muted-foreground">Solde indisponible</p>}
    </div>)}
  </dl>;
}
