'use client';

import { useEffect, useState } from 'react';
import { TrendingUp, Users, Store, CheckCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { apiGet } from '@/lib/api';
import { formatMoney, type Currency } from '@/lib/money';

type Tx = {
  id: string;
  type: string;
  status: string;
  amount: number;
  currency: string;
  createdAt: string;
  senderId: string | null;
  receiverId: string | null;
};

type MerchantAccount = {
  id: string;
  name: string;
  businessName: string;
  totalVolume: number;
};


function BarChart({ values, labels, color = '#C9A84C' }: { values: number[]; labels: string[]; color?: string }) {
  const max = Math.max(...values, 1);
  return (
    <div className="flex items-end gap-1.5 h-32 pt-2">
      {values.map((v, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-1">
          <span className="text-[9px] text-muted-foreground font-bold">{v > 0 ? v : ''}</span>
          <div
            className="w-full rounded-t-md transition-all duration-500"
            style={{ height: `${Math.max((v / max) * 96, v > 0 ? 4 : 1)}px`, background: color }}
          />
          <span className="text-[9px] text-muted-foreground truncate w-full text-center">{labels[i]}</span>
        </div>
      ))}
    </div>
  );
}

const PERIODS = [
  { label: '7 jours', days: 7 },
  { label: '30 jours', days: 30 },
  { label: '90 jours', days: 90 },
];

function nDayLabels(n: number): string[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (n - 1 - i));
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  });
}

function txsByPeriod(txs: Tx[], n: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (n - 1 - i));
    const dateStr = d.toISOString().slice(0, 10);
    return txs.filter((t) => t.createdAt.slice(0, 10) === dateStr && t.status === 'SUCCESS').length;
  });
}

function volumesByPeriod(txs: Tx[], n: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (n - 1 - i));
    const dateStr = d.toISOString().slice(0, 10);
    return txs.filter((t) => t.createdAt.slice(0, 10) === dateStr && t.status === 'SUCCESS')
      .reduce((sum, t) => sum + t.amount, 0);
  });
}

export default function AnalyticsPage() {
  const [txs, setTxs] = useState<Tx[]>([]);
  const [merchants, setMerchants] = useState<MerchantAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [periodIdx, setPeriodIdx] = useState(0);
  const [currency, setCurrency] = useState<Currency>("CDF");
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const fmt = (value: number) => formatMoney(value, currency);

  useEffect(() => {
    setLoading(true); setError('');
    Promise.all([
      apiGet('/backoffice/transactions?limit=2000'),
      apiGet('/backoffice/merchant/accounts'),
    ]).then(([txData, mData]) => {
      const rows = txData?.data ?? txData?.transactions ?? txData;
      if (!Array.isArray(rows)) throw new Error("Transactions indisponibles");
      setTxs(rows);
      setMerchants(mData?.merchants ?? []);
    }).catch(() => setError("Données indisponibles. Actualisez pour réessayer.")).finally(() => setLoading(false));
  }, [refreshKey]);

  const period = PERIODS[periodIdx];
  const days = nDayLabels(period.days);
  const countsByDay = txsByPeriod(txs.filter(tx => tx.currency === currency), period.days);
  const volsByDay = volumesByPeriod(txs.filter(tx => tx.currency === currency), period.days);

  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - period.days);
  const periodTxs = txs.filter((t) => t.currency === currency && new Date(t.createdAt) >= cutoff);

  const total = periodTxs.length;
  const success = periodTxs.filter((t) => t.status === 'SUCCESS').length;
  const failed = periodTxs.filter((t) => t.status === 'FAILED').length;
  const pending = periodTxs.filter((t) => t.status === 'PENDING').length;
  const successRate = total > 0 ? Math.round((success / total) * 100) : 0;
  const totalVolume = periodTxs.filter((t) => t.status === 'SUCCESS').reduce((s, t) => s + t.amount, 0);
  const avgTxAmount = success > 0 ? totalVolume / success : 0;

  // Top 5 merchants by received volume (receiverId match)
  const merchantVolumes = merchants.map((m) => {
    const vol = periodTxs.filter((t) => t.receiverId === m.id && t.status === 'SUCCESS').reduce((s, t) => s + t.amount, 0);
    return { ...m, vol };
  }).filter((m) => m.vol > 0).sort((a, b) => b.vol - a.vol).slice(0, 5);

  // Type distribution
  const typeMap = new Map<string, number>();
  periodTxs.forEach((t) => { if (t.status === 'SUCCESS') typeMap.set(t.type, (typeMap.get(t.type) ?? 0) + 1); });
  const typeData = [...typeMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  return (
    <AdminShell title="Analytics" breadcrumb="Pilotage / Analytics">
      <div className="space-y-5">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap items-center gap-3"><label className="text-sm">Devise <select aria-label="Devise des analyses" value={currency} onChange={event => setCurrency(event.target.value as Currency)} className="rounded-md border border-border bg-card p-2"><option value="CDF">CDF</option><option value="USD">USD</option></select></label><button disabled={loading} onClick={() => setRefreshKey(key => key + 1)} className="rounded-md border border-border px-3 py-2 text-sm">Actualiser</button><p className="text-xs text-muted-foreground">Volumes des transactions chargées, séparés par devise ; ces montants ne sont pas des soldes.</p></div>
        {/* Period selector */}
        <div className="flex items-center gap-2">
          {PERIODS.map((p, i) => (
            <button
              key={p.label}
              onClick={() => setPeriodIdx(i)}
              className={`rounded-lg px-4 py-2 text-sm font-black transition-colors ${i === periodIdx ? 'bg-[#C9A84C] text-black' : 'border border-border bg-card text-muted-foreground hover:bg-muted/50'}`}
            >
              {p.label}
            </button>
          ))}
          <span className="ml-auto text-xs text-muted-foreground font-semibold">{total} transactions sur la période</span>
        </div>

        {/* KPIs */}
        <div className="grid gap-4 sm:grid-cols-4">
          {[
            { label: 'Transactions totales', value: total, icon: <TrendingUp size={18} style={{ color: '#C9A84C' }} />, sub: `${success} réussies` },
            { label: 'Volume (succès)', value: fmt(totalVolume), icon: <CheckCircle size={18} className="text-green-500" />, sub: `Moy. ${fmt(avgTxAmount)}` },
            { label: 'Taux de succès', value: `${successRate}%`, icon: <CheckCircle size={18} className="text-green-500" />, sub: `${failed} échouées · ${pending} en attente` },
            { label: 'Marchands actifs', value: merchants.length, icon: <Store size={18} className="text-purple-500" />, sub: `${merchantVolumes.length} avec volume` },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-border bg-card px-4 py-4">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs text-muted-foreground">{k.label}</p>
                {k.icon}
              </div>
              <p className="text-xl font-black">{loading || error ? '—' : k.value}</p>
              <p className="text-[10px] text-muted-foreground mt-1">{!loading && !error ? k.sub : ''}</p>
            </div>
          ))}
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Transactions / jour */}
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-sm font-bold mb-4">Transactions réussies — {period.label}</p>
            {loading || error ? (
              <div className="h-32 flex items-center justify-center text-sm text-muted-foreground">{error ? 'Données indisponibles' : 'Chargement…'}</div>
            ) : (
              <BarChart values={countsByDay} labels={days} color="#C9A84C" />
            )}
          </div>

          {/* Volume / jour */}
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-sm font-bold mb-4">Volume ({currency}) — {period.label}</p>
            {loading || error ? (
              <div className="h-32 flex items-center justify-center text-sm text-muted-foreground">{error ? 'Données indisponibles' : 'Chargement…'}</div>
            ) : (
              <BarChart values={volsByDay} labels={days} color="#17c66f" />
            )}
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          {/* Top marchands */}
          <div className="rounded-xl border border-border bg-card">
            <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/30">
              <Store size={14} className="text-muted-foreground" />
              <span className="text-sm font-semibold">Top 5 marchands par volume</span>
            </div>
            <div className="divide-y">
              {merchantVolumes.length === 0 && !loading && !error ? (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">Aucune donnée</p>
              ) : (
                merchantVolumes.map((m, i) => (
                  <div key={m.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="text-lg font-black text-muted-foreground w-6">#{i + 1}</span>
                    <div className="flex-1 min-w-0">
                      <p className="truncate text-sm font-bold">{m.businessName || m.name || '—'}</p>
                      <p className="text-xs text-muted-foreground">{fmt(m.vol)}</p>
                    </div>
                    <div
                      className="h-2 rounded-full bg-primary"
                      style={{ width: `${Math.round((m.vol / (merchantVolumes[0]?.vol ?? 1)) * 80)}px` }}
                    />
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Répartition par type */}
          <div className="rounded-xl border border-border bg-card">
            <div className="flex items-center gap-2 px-4 py-3 border-b bg-muted/30">
              <Users size={14} className="text-muted-foreground" />
              <span className="text-sm font-semibold">Répartition par type</span>
            </div>
            <div className="divide-y">
              {typeData.length === 0 && !loading && !error ? (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">Aucune donnée</p>
              ) : (
                typeData.map(([type, count]) => {
                  const pct = total > 0 ? Math.round((count / success) * 100) : 0;
                  return (
                    <div key={type} className="flex items-center gap-3 px-4 py-3">
                      <span className="rounded-full bg-accent px-2 py-0.5 font-mono text-[11px] font-bold w-28 truncate">{type}</span>
                      <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="text-xs font-bold text-muted-foreground w-12 text-right">{count}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
