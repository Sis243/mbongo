'use client';

import { useEffect, useMemo, useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';
import { formatMoney, sumAmounts, pocket } from '@/lib/money';
import { apiGet } from '@/lib/api';

type AdminUser = {
  id: string;
  name: string;
  phone: string;
  createdAt?: string;
  wallet?: {
    id: string;
    balance?: number | null;
    usdBalance?: number | null;
  } | null;
};

type LedgerEntry = {
  id: string;
  walletId: string;
  entryType: string;
  direction: string;
  amount: number;
  currency?: string | null;
  currencyWarning?: string | null;
  balanceBefore: number;
  balanceAfter: number;
  description?: string | null;
  createdAt?: string;
  wallet?: {
    id: string;
    user?: {
      id: string;
      name: string;
      phone: string;
    };
  };
};

function formatDate(value?: string) {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('fr-FR');
}

export default function WalletPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<'api' | 'local'>('local');

  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiGet('/backoffice/users').then((response: AdminUser[]) => setUsers(response)),
      apiGet('/backoffice/ledger').then((response: LedgerEntry[]) => setLedger(response)),
    ])
      .then(() => setSource('api'))
      .catch(() => {
        setUsers([]);
        setLedger([]);
        setSource('local');
      })
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const filteredUsers = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return users;

    return users.filter((user) =>
      [user.name, user.phone, user.id].some((value) => value.toLowerCase().includes(normalized)),
    );
  }, [query, users]);

  const ledgerByWallet = useMemo(() => {
    return ledger.reduce<Record<string, number>>((grouped, entry) => {
      grouped[entry.walletId] = (grouped[entry.walletId] ?? 0) + 1;
      return grouped;
    }, {});
  }, [ledger]);

  const stats = useMemo(() => [
    ...(['CDF', 'USD'] as const).map(currency => [`Soldes ${currency}`, formatMoney(sumAmounts(users.map(user => pocket(user.wallet, currency))), currency)]),
    ...(['CDF', 'USD'] as const).flatMap(currency => ['CREDIT', 'DEBIT'].map(direction => [
      `${direction === 'CREDIT' ? 'Crédits' : 'Débits'} ${currency} · journal chargé`,
      formatMoney(sumAmounts(ledger.filter(entry => entry.currency === currency && entry.direction === direction).map(entry => entry.amount)), currency),
    ])),
  ].map(([label, value]) => [label, source === 'api' ? value : '—']), [users, ledger, source]);

  return (
    <AdminShell title="Wallet utilisateurs" breadcrumb="Wallet">
      <div className="space-y-6">
        <section className="rounded-lg border border-border bg-card p-7 ">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-2xl font-semibold">Wallet utilisateurs</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">
                Supervision des soldes, mouvements récents et comptes wallet reliés aux clients MBONGO.
              </p>
              <p className="mt-3 text-xs font-semibold uppercase text-muted-foreground">
                {loading ? 'Actualisation…' : source === 'api' ? 'API backoffice · montants par devise' : 'API indisponible'}
              </p>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => setRefreshKey((k) => k + 1)}
                disabled={loading}
                className="flex h-12 items-center gap-2 rounded-xl border border-border bg-muted/40 px-4 font-semibold text-foreground hover:bg-[#EBEBED] disabled:opacity-50"
              >
                <span className="text-base">↻</span>
                {loading ? 'Chargement...' : 'Rafraîchir'}
              </button>
              <label className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-muted/40 px-4 text-muted-foreground xl:w-[380px]">
                <span className="text-lg">Q</span>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="w-full bg-transparent outline-none placeholder:text-[#9CA3AF]"
                  placeholder="Rechercher un client"
                />
              </label>
            </div>
          </div>
        </section>

        <p className="text-xs text-muted-foreground">Journal limité à {ledger.length} mouvements chargés. Les crédits/débits journalisés ne sont pas les soldes. Les mouvements de devise inconnue sont exclus des totaux.</p>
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
            <table className="w-full min-w-[950px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border text-sm font-semibold uppercase text-foreground">
                  <th className="py-4">Client</th>
                  <th>Téléphone</th>
                  <th>Wallet</th>
                  <th className="text-right">Solde CDF</th><th className="text-right">Solde USD</th>
                  <th>Mouvements</th>
                  <th>Création</th>
                  <th className="text-right">Statut</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user, index) => (
                  <tr key={user.id} className={`border-b border-border ${index % 2 ? 'bg-muted/40' : 'bg-card'}`}>
                    <td className="py-5 font-bold text-foreground">{user.name}</td>
                    <td className="font-semibold text-muted-foreground">{user.phone}</td>
                    <td className="font-bold text-muted-foreground">{user.wallet?.id.slice(0, 8).toUpperCase() ?? '-'}</td>
                    <td className="text-right tabular-nums">{formatMoney(pocket(user.wallet, 'CDF'), 'CDF')}</td><td className="text-right tabular-nums">{formatMoney(pocket(user.wallet, 'USD'), 'USD')}</td>
                    <td className="font-bold text-muted-foreground">{user.wallet ? ledgerByWallet[user.wallet.id] ?? 0 : 0}</td>
                    <td className="font-semibold text-muted-foreground">{formatDate(user.createdAt)}</td>
                    <td className="text-right">
                      <Pill tone={user.wallet ? 'green' : 'orange'}>{user.wallet ? 'Actif' : 'À créer'}</Pill>
                    </td>
                  </tr>
                ))}

                {!loading && source === 'api' && !filteredUsers.length && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center font-semibold text-muted-foreground">
                      Aucun wallet à afficher.
                    </td>
                  </tr>
                )}

                {loading && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center font-semibold text-muted-foreground">
                      Chargement des wallets...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
