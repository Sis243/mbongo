'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';
import { formatMoney, sumAmounts, downloadCsv } from '@/lib/money';
import { apiGet } from '@/lib/api';

type LedgerEntry = {
  id: string;
  entryType: string;
  direction: string;
  amount: number;
  currency?: string | null;
  currencyWarning?: string | null;
  balanceBefore: number;
  balanceAfter: number;
  description?: string | null;
  createdAt?: string;
  transaction?: {
    id: string;
    type: string;
    status: string;
    reference?: string | null;
  } | null;
  wallet?: {
    user?: {
      id: string;
      name: string;
      phone: string;
    };
  };
};

type PaginatedResponse = {
  data: LedgerEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

const LIMIT = 100;

function formatDate(value?: string) {
  if (!value) return '-';
  return new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
}

function directionTone(direction: string): 'green' | 'red' | 'orange' {
  if (direction === 'CREDIT') return 'green';
  if (direction === 'DEBIT') return 'red';
  return 'orange';
}

export default function MoneyLogsPage() {
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<'api' | 'local'>('local');

  const load = useCallback((p: number) => {
    setLoading(true);
    apiGet(`/backoffice/ledger?page=${p}&limit=${LIMIT}`)
      .then((res: PaginatedResponse) => {
        if (!Array.isArray(res.data)) throw new Error('Journal indisponible');
        setEntries(res.data ?? []);
        setTotal(res.total ?? 0);
        setTotalPages(res.totalPages ?? 1);
        setPage(res.page ?? p);
        setSource('api');
      })
      .catch(() => {
        setEntries([]);
        setSource('local');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(1); }, [load]);

  const filteredEntries = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const pageEntries = entries.filter(entry => currencyFilter === 'all' || entry.currency === currencyFilter);
    if (!normalized) return pageEntries;
    return pageEntries.filter((entry) =>
      [entry.id, entry.entryType, entry.direction, entry.description, entry.transaction?.reference,
        entry.transaction?.type, entry.wallet?.user?.name, entry.wallet?.user?.phone]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(normalized)),
    );
  }, [entries, query, currencyFilter]);

  const stats = useMemo(() => [
    ...(['CDF', 'USD'] as const).flatMap(currency => ['CREDIT', 'DEBIT'].map(direction => [
      `${direction === 'CREDIT' ? 'Entrées' : 'Sorties'} ${currency} · page`,
      formatMoney(sumAmounts(filteredEntries.filter(entry => entry.currency === currency && entry.direction === direction).map(entry => entry.amount)), currency),
    ])),
    ['Devise inconnue · page', String(filteredEntries.filter(entry => !entry.currency).length)],
  ].map(([label, value]) => [label, source === 'api' ? value : '—']), [filteredEntries, source]);

  return (
    <AdminShell title="Journaux financiers" breadcrumb="Journaux">
      <div className="space-y-6">
        <section className="rounded-lg border border-border bg-card p-7 ">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-2xl font-semibold">Journaux financiers</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">
                Journalisation des mouvements wallet, rapprochement des transactions et suivi des soldes avant/après.
              </p>
              <p className="mt-3 text-xs font-semibold uppercase text-muted-foreground">
                {loading ? 'Actualisation…' : source === 'api' ? 'API backoffice · montants par devise' : 'API indisponible'}
                {total > 0 && ` - ${total} mouvements au total`}
              </p>
              {!loading && source !== 'api' && <p role="alert" className="mt-2 text-sm text-destructive">Données indisponibles. Actualisez pour réessayer.</p>}
            </div>
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-muted/40 px-4 text-muted-foreground xl:w-[440px]">
              <span className="text-lg">Q</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-transparent outline-none placeholder:text-[#9CA3AF]"
                placeholder="Rechercher une opération"
              />
            </label>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-3"><label className="text-sm">Devise (page) <select value={currencyFilter} onChange={event => setCurrencyFilter(event.target.value)} className="rounded-md border border-border bg-card p-2"><option value="all">Toutes</option><option value="CDF">CDF</option><option value="USD">USD</option></select></label><button type="button" disabled={loading || source !== 'api'} onClick={() => downloadCsv('journal-page-CDF-USD.csv', [['ID', 'Sens', 'Montant', 'Devise', 'Solde avant', 'Solde après', 'Avertissement'], ...filteredEntries.map(entry => [entry.id, entry.direction, entry.amount, entry.currency, entry.balanceBefore, entry.balanceAfter, entry.currencyWarning])])} className="rounded-md border border-border px-3 py-2 text-sm disabled:opacity-50">Exporter la page CSV</button><button type="button" onClick={() => load(page)} disabled={loading} className="rounded-md border border-border px-3 py-2 text-sm">Actualiser</button></div><p className="text-xs text-muted-foreground">Filtre et totaux limités à cette page. Les mouvements de devise inconnue sont exclus des totaux monétaires.</p>
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {stats.map(([label, value]) => (
            <article key={label} className="rounded-lg border border-border bg-card p-5 ">
              <p className="text-sm font-semibold uppercase text-foreground">{label}</p>
              <p className="mt-3 break-words text-xl tabular-nums font-semibold text-foreground">{value}</p>
            </article>
          ))}
        </section>

        <section className="rounded-lg border border-border bg-card p-7 ">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border text-sm font-semibold uppercase text-foreground">
                  <th className="py-4">Reference</th>
                  <th>Client</th>
                  <th>Type</th>
                  <th>Sens</th>
                  <th>Montant</th>
                  <th>Solde avant</th>
                  <th>Solde après</th>
                  <th>Date</th>
                  <th className="text-right">Statut</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry, index) => (
                  <tr key={entry.id} className={`border-b border-border ${index % 2 ? 'bg-muted/40' : 'bg-card'}`}>
                    <td className="py-5 font-bold text-muted-foreground">
                      {entry.transaction?.reference ?? entry.id.slice(0, 8).toUpperCase()}
                    </td>
                    <td className="font-semibold text-muted-foreground">
                      <div className="font-bold text-foreground">{entry.wallet?.user?.name ?? 'Client inconnu'}</div>
                      <div className="mt-1 text-xs">{entry.wallet?.user?.phone ?? '-'}</div>
                    </td>
                    <td className="font-semibold text-foreground">{entry.entryType}{entry.currencyWarning && <p className="mt-1 max-w-56 text-xs font-normal text-muted-foreground">{entry.currencyWarning}</p>}</td>
                    <td><Pill tone={directionTone(entry.direction)}>{entry.direction}</Pill></td>
                    <td className="font-semibold text-foreground">{formatMoney(entry.amount, entry.currency)}</td>
                    <td className="font-bold text-muted-foreground">{formatMoney(entry.balanceBefore, entry.currency)}</td>
                    <td className="font-bold text-muted-foreground">{formatMoney(entry.balanceAfter, entry.currency)}</td>
                    <td className="font-semibold text-muted-foreground">{formatDate(entry.createdAt)}</td>
                    <td className="text-right">
                      <Pill tone={entry.transaction?.status === 'SUCCESS' ? 'green' : 'orange'}>
                        {entry.transaction?.status ?? 'LEDGER'}
                      </Pill>
                    </td>
                  </tr>
                ))}
                {!loading && source === 'api' && !filteredEntries.length && (
                  <tr><td colSpan={9} className="py-8 text-center font-semibold text-muted-foreground">Aucun mouvement financier à afficher.</td></tr>
                )}
                {loading && (
                  <tr><td colSpan={9} className="py-8 text-center font-semibold text-muted-foreground">Chargement des journaux financiers...</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination controls */}
          <div className="mt-6 flex items-center justify-between gap-4">
            <p className="text-sm font-semibold text-muted-foreground">
              Page {page} / {totalPages} - {total} mouvements au total
            </p>
            <div className="flex gap-2">
              <button
                disabled={page <= 1 || loading}
                onClick={() => load(page - 1)}
                className="rounded-xl border border-border bg-muted/40 px-5 py-2 font-semibold text-foreground disabled:cursor-not-allowed disabled:text-[#9CA3AF]"
              >
                ← Précédent
              </button>
              <button
                disabled={page >= totalPages || loading}
                onClick={() => load(page + 1)}
                className="rounded-xl bg-[#111111] px-5 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:bg-[#9CA3AF]"
              >
                Suivant →
              </button>
            </div>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
