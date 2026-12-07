'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiGet, apiPatch } from '@/lib/api';
import { formatMoney, sumAmounts } from '@/lib/money';
import { AdminShell } from './AdminShell';
import { Pill } from './AdminWidgets';

type Transaction = {
  id: string;
  type: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'REVERSED';
  amount: number;
  currency?: string | null;
  senderId?: string | null;
  receiverId?: string | null;
  agentId?: string | null;
  reference?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
  agent?: {
    name: string;
    code?: string | null;
    location?: string | null;
  } | null;
  ledgerEntries?: Array<{
    id: string;
    direction: string;
    wallet?: {
      user?: {
        name: string;
        phone: string;
      };
    };
  }>;
};

type TransactionModulePageProps = {
  title: string;
  breadcrumb: string;
  description: string;
  typePrefixes: string[];
};

function formatDate(value?: string) {
  if (!value) return '-';
  return new Date(value).toLocaleString('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function statusLabel(status: string) {
  const m: Record<string, string> = {
    ALL: 'Tous',
    PENDING: 'En attente',
    SUCCESS: 'Succès',
    FAILED: 'Échec',
    REVERSED: 'Renversé',
  };
  return m[status] ?? status;
}

function statusTone(status: Transaction['status']): 'green' | 'orange' | 'red' | 'blue' {
  if (status === 'SUCCESS') return 'green';
  if (status === 'PENDING') return 'orange';
  if (status === 'FAILED' || status === 'REVERSED') return 'red';
  return 'blue';
}

function actorLabel(transaction: Transaction) {
  const users =
    transaction.ledgerEntries
      ?.map((entry) => entry.wallet?.user)
      .filter((user): user is { name: string; phone: string } => Boolean(user)) ?? [];

  if (users.length === 0) return transaction.senderId ?? transaction.receiverId ?? '-';

  const uniquePhones = [...new Map(users.map((user) => [user.phone, user])).values()];
  return uniquePhones.map((user) => `${user.name} - ${user.phone}`).join(' / ');
}

function transactionMatches(transaction: Transaction, typePrefixes: string[]) {
  return typePrefixes.some((prefix) => transaction.type.startsWith(prefix));
}

export function TransactionModulePage({
  title,
  breadcrumb,
  description,
  typePrefixes,
}: TransactionModulePageProps) {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<'api' | 'local'>('local');
  const [message, setMessage] = useState('');
  const [actionId, setActionId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ALL' | Transaction['status']>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState('ALL');
  const [cashFilter, setCashFilter] = useState<'ALL' | 'AGENT' | 'DIRECT'>('ALL');

  useEffect(() => {
    apiGet('/backoffice/transactions')
      .then((response: Transaction[]) => {
        setTransactions(response.filter((transaction) => transactionMatches(transaction, typePrefixes)));
        setSource('api');
      })
      .catch(() => {
        setTransactions([]);
        setSource('local');
      })
      .finally(() => setLoading(false));
  }, [typePrefixes]);

  function metadataString(transaction: Transaction, key: string) {
    const value = transaction.metadata?.[key];
    return typeof value === 'string' ? value.trim() : '';
  }

  function providerStatus(transaction: Transaction) {
    return metadataString(transaction, 'providerStatus') || '-';
  }

  function metadataNumber(transaction: Transaction, key: string) {
    const value = transaction.metadata?.[key];
    const numeric = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numeric) ? numeric : 0;
  }

  function agentCommission(transaction: Transaction) {
    return metadataNumber(transaction, 'agentCommission');
  }

  function channelLabel(transaction: Transaction) {
    return (
      metadataString(transaction, 'channel') ||
      metadataString(transaction, 'source') ||
      transaction.type.split(':')[1] ||
      '-'
    );
  }

  function agentLabel(transaction: Transaction) {
    const name = transaction.agent?.name || metadataString(transaction, 'agentName');
    if (!name) return '-';

    const code = transaction.agent?.code;
    return code ? `${name} (${code})` : name;
  }

  function isAgentTransaction(transaction: Transaction) {
    return Boolean(transaction.agentId || metadataString(transaction, 'agentId') || metadataString(transaction, 'agentName'));
  }

  const filteredTransactions = useMemo(() => {
    const normalized = query.trim().toLowerCase();

    return transactions.filter((transaction) => {
      if (currencyFilter !== 'ALL' && transaction.currency !== currencyFilter) return false;
      if (statusFilter !== 'ALL' && transaction.status !== statusFilter) return false;
      if (cashFilter === 'AGENT' && !isAgentTransaction(transaction)) return false;
      if (cashFilter === 'DIRECT' && isAgentTransaction(transaction)) return false;
      if (!normalized) return true;

      return [
        transaction.id,
        transaction.reference,
        transaction.type,
        transaction.status,
        actorLabel(transaction),
        agentLabel(transaction),
        channelLabel(transaction),
        providerStatus(transaction),
        agentCommission(transaction).toString(),
        JSON.stringify(transaction.metadata ?? {}),
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalized));
    });
  }, [cashFilter, currencyFilter, query, statusFilter, transactions]);

  const stats = useMemo(() => {


    return [
      ['Operations', transactions.length.toString()],
      ...(['CDF', 'USD'] as const).map(currency => [`Volume réglé ${currency}`, source === 'api' ? formatMoney(sumAmounts(transactions.filter(tx => tx.currency === currency && tx.status === 'SUCCESS').map(tx => tx.amount)), currency) : '—']),
      ['Agent', transactions.filter((transaction) => isAgentTransaction(transaction)).length.toString()],
      ['À contrôler', transactions.filter((transaction) => transaction.status === 'PENDING').length.toString()],
    ];
  }, [transactions, source]);

  const statusOptions: Array<'ALL' | Transaction['status']> = [
    'ALL',
    'PENDING',
    'SUCCESS',
    'FAILED',
    'REVERSED',
  ];

  async function updateStatus(transaction: Transaction, status: 'FAILED' | 'REVERSED') {
    const reason =
      status === 'FAILED'
        ? 'Echec confirme depuis le backoffice'
        : 'Renversement opérationnel depuis le backoffice';

    setActionId(transaction.id);
    setMessage('');

    try {
      const updated = (await apiPatch(`/backoffice/transactions/${transaction.id}/status`, {
        status,
        reason,
      })) as Transaction;

      setTransactions((current) => current.map((item) => (item.id === transaction.id ? updated : item)));
      setMessage(status === 'FAILED' ? 'Transaction marquée en échec.' : 'Transaction renversée.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action impossible');
    } finally {
      setActionId(null);
    }
  }

  return (
    <AdminShell title={title} breadcrumb={breadcrumb}>
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-2xl font-black">{title}</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#5B6C83]">{description}</p>
              <p className="mt-3 text-xs font-black uppercase text-[#7C8CA3]">
                Source: {source === 'api' ? 'API backoffice' : 'données locales de secours'}
              </p>
              {message && <p className="mt-3 text-sm font-black text-[#111111]">{message}</p>}
            </div>
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 text-[#7C8CA3] xl:w-[430px]">
              <span className="text-lg">Q</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="w-full bg-transparent outline-none placeholder:text-[#9CA3AF]"
                placeholder="Rechercher une transaction"
              />
            </label>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {stats.map(([label, value]) => (
            <article key={label} className="rounded-2xl border border-[#D8D8DC] bg-white p-5 shadow-sm shadow-slate-200/80">
              <p className="text-sm font-black uppercase text-[#111111]">{label}</p>
              <p className="mt-3 text-3xl font-black text-[#111111]">{value}</p>
            </article>
          ))}
        </section>

        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <label className="mb-4 block text-sm">Devise <select aria-label="Devise des transactions" value={currencyFilter} onChange={event => setCurrencyFilter(event.target.value)} className="ml-2 rounded-md border border-border bg-card p-2"><option value="ALL">Toutes</option><option value="CDF">CDF</option><option value="USD">USD</option></select></label><p className="mb-3 text-xs text-muted-foreground">Volumes des opérations réussies chargées, séparés par devise ; les soldes sont consultables dans les fiches utilisateurs.</p><div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap gap-2">
              {statusOptions.map((status) => (
                <button
                  key={status}
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-xl px-4 py-2 text-sm font-black ${
                    statusFilter === status
                      ? 'bg-[#111111] text-white'
                      : 'border border-[#D8D8DC] bg-[#F5F5F7] text-[#5B6C83]'
                  }`}
                >
                  {status === 'ALL' ? 'Tous statuts' : statusLabel(status)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                ['ALL', 'Tous canaux'],
                ['AGENT', 'Avec agent'],
                ['DIRECT', 'Direct'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setCashFilter(value as 'ALL' | 'AGENT' | 'DIRECT')}
                  className={`rounded-xl px-4 py-2 text-sm font-black ${
                    cashFilter === value
                      ? 'bg-[#111111] text-white'
                      : 'border border-[#D8D8DC] bg-[#F5F5F7] text-[#5B6C83]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1360px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#D8D8DC] text-sm font-black uppercase text-[#111111]">
                  <th className="py-4">Reference</th>
                  <th>Client</th>
                  <th>Type</th>
                  <th>Canal</th>
                  <th>Agent</th>
                  <th>Montant</th>
                  <th>Commission</th>
                  <th>Provider</th>
                  <th>Date</th>
                  <th>Statut</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTransactions.map((transaction, index) => (
                  <tr key={transaction.id} className={`border-b border-[#E7EEF8] ${index % 2 ? 'bg-[#F5F5F7]' : 'bg-white'}`}>
                    <td className="py-5 font-bold text-[#5B6C83]">
                      {transaction.reference ?? transaction.id.slice(0, 8).toUpperCase()}
                    </td>
                    <td className="max-w-[320px] font-semibold text-[#5B6C83]">{actorLabel(transaction)}</td>
                    <td className="font-black text-[#111111]">{transaction.type}</td>
                    <td className="font-semibold text-[#5B6C83]">{channelLabel(transaction)}</td>
                    <td className="max-w-[220px] font-semibold text-[#5B6C83]">{agentLabel(transaction)}</td>
                    <td className="font-black text-[#111111]">{formatMoney(transaction.amount, transaction.currency)}</td>
                    <td className="font-black text-[#F0B90B]">{formatMoney(transaction.metadata?.agentCommission, metadataString(transaction, 'agentCommissionCurrency') || null)}</td>
                    <td className="font-semibold text-[#5B6C83]">{providerStatus(transaction)}</td>
                    <td className="font-semibold text-[#5B6C83]">{formatDate(transaction.createdAt)}</td>
                    <td>
                      <Pill tone={statusTone(transaction.status)}>{statusLabel(transaction.status)}</Pill>
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          disabled={actionId === transaction.id || transaction.status !== 'PENDING'}
                          onClick={() => updateStatus(transaction, 'FAILED')}
                          className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 font-black text-red-700 disabled:cursor-not-allowed disabled:text-[#9CA3AF]"
                        >
                          Échec
                        </button>
                        <button
                          disabled={actionId === transaction.id || transaction.status !== 'SUCCESS'}
                          onClick={() => updateStatus(transaction, 'REVERSED')}
                          className="rounded-xl bg-[#111111] px-4 py-2 font-black text-white disabled:cursor-not-allowed disabled:bg-[#9CA3AF]"
                        >
                          Renverser
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {!loading && !filteredTransactions.length && (
                  <tr>
                    <td colSpan={11} className="py-8 text-center font-semibold text-[#5B6C83]">
                      Aucune transaction à afficher.
                    </td>
                  </tr>
                )}

                {loading && (
                  <tr>
                    <td colSpan={11} className="py-8 text-center font-semibold text-[#5B6C83]">
                      Chargement des transactions...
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
