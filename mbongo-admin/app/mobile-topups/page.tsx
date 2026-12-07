'use client';

import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Smartphone } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { apiGet } from '@/lib/api';

type Transaction = {
  id: string;
  type: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'REVERSED';
  amount: number;
  reference?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
  ledgerEntries?: Array<{
    wallet?: { user?: { name: string; phone: string } };
  }>;
};

function statusTone(s: string): 'green' | 'orange' | 'red' {
  if (s === 'SUCCESS') return 'green';
  if (s === 'PENDING') return 'orange';
  return 'red';
}

function statusLabel(s: string) {
  const map: Record<string, string> = {
    SUCCESS: 'Succès', PENDING: 'En attente', FAILED: 'Échec', REVERSED: 'Annulé',
  };
  return map[s] ?? s;
}

function typeLabel(type: string) {
  if (type.includes('AIRTIME')) return 'Airtime';
  if (type.includes('TV')) return 'TV / Câble';
  return type;
}

function fmt(n?: number) {
  return `${new Intl.NumberFormat('fr-FR').format(Number(n ?? 0))} CDF`;
}

function fmtDate(v?: string) {
  if (!v) return '-';
  return new Date(v).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
}

function resolveUser(tx: Transaction) {
  const users = (tx.ledgerEntries ?? [])
    .map((e) => e.wallet?.user)
    .filter((u): u is { name: string; phone: string } => Boolean(u));
  const first = users[0];
  return first ? `${first.name} · ${first.phone}` : (tx.reference ?? '-');
}

function resolveOperator(tx: Transaction) {
  const meta = tx.metadata ?? {};
  return (
    (meta.operator as string) ||
    (meta.channel as string) ||
    (meta.provider as string) ||
    '-'
  );
}

export default function MobileTopupsPage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  function load() {
    setLoading(true);
    apiGet('/backoffice/transactions')
      .then((res: Transaction[]) =>
        setTransactions(
          res.filter((tx) => tx.type.startsWith('AIRTIME') || tx.type.startsWith('TV')),
        ),
      )
      .catch(() => setTransactions([]))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  const stats = useMemo(() => {
    const success = transactions.filter((tx) => tx.status === 'SUCCESS');
    const failed = transactions.filter((tx) => tx.status === 'FAILED' || tx.status === 'REVERSED');
    return {
      total: transactions.length,
      success: success.length,
      failed: failed.length,
      airtime: transactions.filter((tx) => tx.type.startsWith('AIRTIME')).length,
      tv: transactions.filter((tx) => tx.type.startsWith('TV')).length,
      volume: success.reduce((s, tx) => s + tx.amount, 0),
    };
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return transactions;
    return transactions.filter((tx) =>
      [tx.reference, tx.type, tx.status, resolveUser(tx), resolveOperator(tx)].some(
        (v) => v?.toLowerCase().includes(q),
      ),
    );
  }, [transactions, query]);

  return (
    <AdminShell title="Recharge mobile" breadcrumb="Recharge mobile">
      <div className="space-y-5">

        {/* Header */}
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-card px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary">
              <Smartphone size={20} />
            </div>
            <div>
              <p className="font-black text-foreground">Recharge mobile & TV</p>
              <p className="text-xs text-muted-foreground">Airtime, data et abonnements câble</p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Actualiser
          </Button>
        </section>

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Total', value: stats.total },
            { label: 'Succès', value: stats.success },
            { label: 'Échecs', value: stats.failed },
            { label: 'Airtime', value: stats.airtime },
            { label: 'TV / Câble', value: stats.tv },
            { label: 'Volume', value: fmt(stats.volume) },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
              <p className="text-lg font-black text-foreground">{s.value}</p>
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Search */}
        <input
          type="text"
          placeholder="Rechercher par client, opérateur, référence..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-9 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
        />

        {/* Table */}
        <section className="rounded-xl border border-border bg-card shadow-sm">
          {loading && (
            <div className="px-5 py-12 text-center text-sm text-muted-foreground">Chargement…</div>
          )}
          {!loading && filtered.length === 0 && (
            <div className="flex flex-col items-center gap-3 px-5 py-14">
              <Smartphone size={32} className="text-muted-foreground" />
              <p className="font-bold text-foreground">Aucune recharge trouvée</p>
              <p className="text-sm text-muted-foreground">
                Les transactions AIRTIME et TV s&apos;afficheront ici.
              </p>
            </div>
          )}
          {!loading && filtered.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-sm">
                <thead>
                  <tr className="border-b border-border">
                    {['Référence', 'Client', 'Type', 'Opérateur', 'Montant', 'Statut', 'Date'].map((h) => (
                      <th key={h} className="px-5 py-3 text-left text-[11px] font-black uppercase tracking-wider text-primary">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((tx, i) => (
                    <tr key={tx.id} className={`border-b border-border last:border-0 ${i % 2 ? 'bg-muted/40' : ''}`}>
                      <td className="px-5 py-3 font-mono text-xs text-muted-foreground">
                        {tx.reference ?? tx.id.slice(0, 10).toUpperCase()}
                      </td>
                      <td className="max-w-[180px] truncate px-5 py-3 font-medium text-foreground">
                        {resolveUser(tx)}
                      </td>
                      <td className="px-5 py-3">
                        <Badge tone="blue">{typeLabel(tx.type)}</Badge>
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">{resolveOperator(tx)}</td>
                      <td className="px-5 py-3 font-bold text-foreground">{fmt(tx.amount)}</td>
                      <td className="px-5 py-3">
                        <Badge tone={statusTone(tx.status)}>{statusLabel(tx.status)}</Badge>
                      </td>
                      <td className="px-5 py-3 text-muted-foreground">{fmtDate(tx.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AdminShell>
  );
}
