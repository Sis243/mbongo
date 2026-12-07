'use client';

import { useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { formatMoney, downloadCsv } from '@/lib/money';
import { apiGet } from '@/lib/api';

type Tx = {
  id: string;
  type: string;
  status: string;
  amount: number;
  fee: number;
  currency: string;
  createdAt: string;
  reference: string | null;
};

type PeriodKey = 'today' | 'week' | 'month' | 'all';

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 'today', label: 'Aujourd\'hui' },
  { key: 'week', label: '7 jours' },
  { key: 'month', label: '30 jours' },
  { key: 'all', label: 'Tout' },
];

function filterByPeriod(txs: Tx[], period: PeriodKey): Tx[] {
  const now = Date.now();
  const ms: Record<PeriodKey, number> = { today: 86400000, week: 7 * 86400000, month: 30 * 86400000, all: Infinity };
  const cutoff = ms[period];
  return txs.filter((t) => now - new Date(t.createdAt).getTime() <= cutoff);
}

function groupByType(txs: Tx[]) {
  const map = new Map<string, { count: number; volume: number; fees: number; success: number; currency: string; type: string }>();
  for (const t of txs) {
    const key = `${t.type}:${t.currency || 'Inconnue'}`;
    const cur = map.get(key) ?? { count: 0, volume: 0, fees: 0, success: 0, currency: t.currency, type: t.type };
    cur.count += 1;
    if (t.status === 'SUCCESS') { cur.volume += t.amount; cur.fees += t.fee; }
    if (t.status === 'SUCCESS') cur.success += 1;
    map.set(key, cur);
  }
  return [...map.entries()].sort((a, b) => b[1].count - a[1].count);
}

function exportCsv(txs: Tx[]) {
  const header = ['ID', 'Type', 'Statut', 'Montant', 'Frais', 'Devise', 'Référence', 'Date'];
  const rows = txs.map((t) => [
    t.id, t.type, t.status, t.amount, t.fee, t.currency, t.reference ?? '', t.createdAt,
  ]);
  downloadCsv(`reconciliation_${new Date().toISOString().slice(0, 10)}.csv`, [header, ...rows]);
}

export default function ReconciliationPage() {
  const [allTxs, setAllTxs] = useState<Tx[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<PeriodKey>('week');
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setLoading(true); setError('');
    apiGet('/backoffice/transactions?limit=5000')
      .then((r) => { const rows = r.data ?? r.transactions ?? r; if (!Array.isArray(rows)) throw new Error('Réponse invalide'); setAllTxs(rows); })
      .catch(() => setError('Transactions indisponibles. Les données précédentes peuvent être anciennes.'))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const txs = filterByPeriod(allTxs, period).filter(tx => currencyFilter === 'all' || tx.currency === currencyFilter);
  const byType = groupByType(txs);

  const successCount = txs.filter((t) => t.status === 'SUCCESS').length;
  const successRate = txs.length > 0 ? Math.round((successCount / txs.length) * 100) : 0;

  return (
    <AdminShell title="Réconciliation" breadcrumb="Finances / Réconciliation">
      <div className="space-y-5">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <p className="text-xs text-muted-foreground">Données limitées aux transactions chargées ({allTxs.length}). Volumes et frais ci-dessous : opérations réussies uniquement, sans conversion.</p>
        <label className="text-sm">Devise <select aria-label="Devise" value={currencyFilter} onChange={event => setCurrencyFilter(event.target.value)} className="rounded-md border border-border bg-card p-2"><option value="all">Toutes</option><option value="CDF">CDF</option><option value="USD">USD</option></select></label><button onClick={() => setRefreshKey(key => key + 1)} disabled={loading} className="ml-3 rounded-md border border-border px-3 py-2 text-sm">Actualiser</button>
        {/* Filters + Export */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-lg border border-border overflow-hidden">
            {PERIODS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setPeriod(p.key)}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors ${period === p.key ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-accent'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={loading || !!error}
            onClick={() => exportCsv(txs)}
            className="ml-auto flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-bold hover:bg-accent"
          >
            <Download size={13} /> Exporter CSV ({txs.length})
          </button>
        </div>

        {/* KPIs */}
        <div className="grid gap-4 sm:grid-cols-4">
          {[
            { label: 'Transactions', value: txs.length },
            ...(['CDF', 'USD'] as const).flatMap(currency => { const settled = txs.filter(tx => tx.currency === currency && tx.status === 'SUCCESS'); return [{ label: `Volume réglé ${currency}`, value: formatMoney(settled.reduce((sum, tx) => sum + tx.amount, 0), currency) }, { label: `Frais enregistrés ${currency}`, value: formatMoney(settled.reduce((sum, tx) => sum + tx.fee, 0), currency) }]; }),
            { label: 'Taux de succès', value: `${successRate}%` },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-border bg-card px-4 py-4">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="mt-1 text-xl font-black">{loading || (error && !allTxs.length) ? '—' : k.value}</p>
            </div>
          ))}
        </div>

        {/* By type */}
        <div className="rounded-xl border border-border overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-semibold">Répartition par type</span>
            {loading && <RefreshCw size={13} className="animate-spin text-muted-foreground" />}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/20">
                  {['Type', 'Opérations', 'Volume', 'Frais', 'Taux succès'].map((h) => (
                    <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {byType.map(([type, s]) => (
                  <tr key={type} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5">
                      <span className="rounded-full bg-accent px-2 py-0.5 font-mono text-[11px] font-bold">{s.type} · {s.currency || 'Devise inconnue'}</span>
                    </td>
                    <td className="px-4 py-2.5 font-bold">{s.count}</td>
                    <td className="px-4 py-2.5">{formatMoney(s.volume, s.currency)}</td>
                    <td className="px-4 py-2.5 text-muted-foreground">{formatMoney(s.fees, s.currency)}</td>
                    <td className="px-4 py-2.5">
                      <span className={`font-bold ${s.count > 0 && s.success / s.count >= 0.9 ? 'text-green-600' : 'text-orange-600'}`}>
                        {s.count > 0 ? Math.round((s.success / s.count) * 100) : 0}%
                      </span>
                    </td>
                  </tr>
                ))}
                {byType.length === 0 && !loading && !error && (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">Aucune transaction</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
