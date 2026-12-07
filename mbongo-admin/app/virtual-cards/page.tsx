'use client';

import { useEffect, useMemo, useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

type VirtualCard = {
  id: string;
  userId: string;
  holderName: string;
  currency: string;
  brand: string;
  maskedPan: string;
  last4: string;
  expiry: string;
  balance: number;
  status: string;
  createdAt?: string;
  updatedAt?: string;
  user?: {
    id: string;
    name: string;
    phone: string;
  };
  operations?: Array<{
    id: string;
    type: string;
    amount?: number | null;
    statusBefore?: string | null;
    statusAfter?: string | null;
    actorType: string;
    createdAt: string;
  }>;
};

type AdminUser = {
  id: string;
  name: string;
  phone: string;
  wallet?: {
    balance: number;
  } | null;
};

function formatMoney(value?: number, currency = 'CDF') {
  const amount = Number(value ?? 0);

  return `${new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount)} ${currency}`;
}

function statusTone(status?: string): 'green' | 'orange' | 'red' {
  const normalized = status?.toLowerCase() ?? '';

  if (normalized.includes('active')) return 'green';
  if (normalized.includes('blocked') || normalized.includes('suspended')) return 'red';
  return 'orange';
}

function statusLabel(status?: string) {
  if (status === 'ACTIVE') return 'Actif';
  if (status === 'BLOCKED') return 'Bloquee';
  return status ?? 'En attente';
}

export default function VirtualCardsPage() {
  const [cards, setCards] = useState<VirtualCard[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<'api' | 'local'>('local');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [actionCardId, setActionCardId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [createForm, setCreateForm] = useState({
    userId: '',
    holderName: '',
    currency: 'CDF',
    brand: 'VISA',
  });
  const [topupForm, setTopupForm] = useState({
    cardId: '',
    userId: '',
    amount: '10000',
  });

  const loadCards = () =>
    apiGet('/backoffice/virtual-cards')
      .then((response: VirtualCard[]) => {
        setCards(response);
        setSource('api');
      })
      .catch(() => {
        setCards([]);
        setSource('local');
      });

  useEffect(() => {
    Promise.all([
      loadCards(),
      apiGet('/backoffice/users')
        .then((response: AdminUser[]) => {
          setUsers(response);
          if (response[0]) {
            setCreateForm((current) => ({
              ...current,
              userId: current.userId || response[0].id,
              holderName: current.holderName || response[0].name,
            }));
          }
        })
        .catch(() => setUsers([])),
    ]).finally(() => setLoading(false));
  }, []);

  const handleCreateCard = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(true);
    setMessage('');

    try {
      await apiPost('/backoffice/virtual-cards', createForm);
      await loadCards();
      setMessage('Carte virtuelle creee avec succes.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Creation impossible');
    } finally {
      setCreating(false);
    }
  };

  const handleTopupCard = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!topupForm.cardId || !topupForm.userId) return;

    setActionCardId(topupForm.cardId);
    setMessage('');

    try {
      await apiPost(`/backoffice/virtual-cards/${topupForm.cardId}/topup`, {
        userId: topupForm.userId,
        amount: Number(topupForm.amount),
      });
      await loadCards();
      setMessage('Recharge effectuee avec succes.');
      setTopupForm((current) => ({ ...current, cardId: '', userId: '' }));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Recharge impossible');
    } finally {
      setActionCardId(null);
    }
  };

  const toggleCard = async (card: VirtualCard) => {
    setActionCardId(card.id);
    setMessage('');

    try {
      const updatedCard = await apiPatch(`/backoffice/virtual-cards/${card.id}/toggle`);
      setCards((current) => current.map((item) => (item.id === card.id ? updatedCard : item)));
      setMessage(updatedCard.status === 'ACTIVE' ? 'Carte reactivee.' : 'Carte bloquee.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action impossible');
    } finally {
      setActionCardId(null);
    }
  };

  const filteredCards = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return cards;

    return cards.filter((card) =>
      [
        card.id,
        card.holderName,
        card.brand,
        card.currency,
        card.maskedPan,
        card.user?.name,
        card.user?.phone,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalized)),
    );
  }, [cards, query]);

  const stats = useMemo(() => {
    const active = cards.filter((card) => card.status === 'ACTIVE').length;
    const blocked = cards.filter((card) => card.status !== 'ACTIVE').length;
    const totalBalance = cards.reduce((sum, card) => sum + Number(card.balance ?? 0), 0);
    const currencies = new Set(cards.map((card) => card.currency)).size;

    return [
      ['Cartes actives', active.toString()],
      ['Cartes bloquees', blocked.toString()],
      ['Solde cartes', formatMoney(totalBalance)],
      ['Devises', currencies.toString()],
    ];
  }, [cards]);

  return (
    <AdminShell title="Cartes virtuelles" breadcrumb="Cartes virtuelles">
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-2xl font-black">Cartes virtuelles</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#5B6C83]">
                Suivi des cartes émises, soldes disponibles, porteurs, réseaux et statuts d&apos;activation.
              </p>
              <p className="mt-3 text-xs font-black uppercase text-[#7C8CA3]">
                Source: {source === 'api' ? 'API backoffice' : 'données locales de secours'}
              </p>
              {message && <p className="mt-3 text-sm font-black text-[#111111]">{message}</p>}
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <label className="flex min-h-12 items-center gap-3 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 text-[#7C8CA3]">
                <span className="text-lg">Q</span>
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="w-full bg-transparent outline-none placeholder:text-[#9CA3AF]"
                  placeholder="Rechercher une carte"
                />
              </label>
              <button type="button" className="rounded-xl bg-[#111111] px-6 py-3 font-black text-white shadow-sm">
                Créer une carte
              </button>
            </div>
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

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <form onSubmit={handleCreateCard} className="rounded-2xl border border-[#D8D8DC] bg-white p-6 shadow-sm shadow-slate-200/80">
            <div className="mb-5 flex items-center justify-between gap-4">
              <h2 className="text-xl font-black">Emission carte</h2>
              <Pill tone="blue">Admin</Pill>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="text-sm font-black text-[#5B6C83]">
                Client
                <select
                  value={createForm.userId}
                  onChange={(event) => {
                    const user = users.find((item) => item.id === event.target.value);
                    setCreateForm((current) => ({
                      ...current,
                      userId: event.target.value,
                      holderName: user?.name ?? current.holderName,
                    }));
                  }}
                  className="mt-2 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold text-[#111111] outline-none"
                  required
                >
                  {users.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name} - {user.phone}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-black text-[#5B6C83]">
                Porteur
                <input
                  value={createForm.holderName}
                  onChange={(event) => setCreateForm((current) => ({ ...current, holderName: event.target.value }))}
                  className="mt-2 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold text-[#111111] outline-none"
                  required
                />
              </label>
              <label className="text-sm font-black text-[#5B6C83]">
                Reseau
                <select
                  value={createForm.brand}
                  onChange={(event) => setCreateForm((current) => ({ ...current, brand: event.target.value }))}
                  className="mt-2 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold text-[#111111] outline-none"
                >
                  <option value="VISA">VISA</option>
                  <option value="MASTERCARD">MASTERCARD</option>
                </select>
              </label>
              <label className="text-sm font-black text-[#5B6C83]">
                Devise
                <select
                  value={createForm.currency}
                  onChange={(event) => setCreateForm((current) => ({ ...current, currency: event.target.value }))}
                  className="mt-2 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold text-[#111111] outline-none"
                >
                  <option value="CDF">CDF</option>
                  <option value="USD">USD</option>
                </select>
              </label>
            </div>
            <button disabled={creating || !users.length} className="mt-5 rounded-xl bg-[#111111] px-6 py-3 font-black text-white disabled:cursor-not-allowed disabled:bg-[#9CA3AF]">
              {creating ? 'Creation...' : 'Emettre la carte'}
            </button>
          </form>

          <form onSubmit={handleTopupCard} className="rounded-2xl border border-[#D8D8DC] bg-white p-6 shadow-sm shadow-slate-200/80">
            <div className="mb-5 flex items-center justify-between gap-4">
              <h2 className="text-xl font-black">Recharge carte</h2>
              <Pill tone="orange">Wallet</Pill>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="text-sm font-black text-[#5B6C83]">
                Carte
                <select
                  value={topupForm.cardId}
                  onChange={(event) => {
                    const card = cards.find((item) => item.id === event.target.value);
                    setTopupForm((current) => ({
                      ...current,
                      cardId: event.target.value,
                      userId: card?.userId ?? '',
                    }));
                  }}
                  className="mt-2 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold text-[#111111] outline-none"
                  required
                >
                  <option value="">Selectionner une carte</option>
                  {cards.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.holderName} - {card.maskedPan}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-black text-[#5B6C83]">
                Montant
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={topupForm.amount}
                  onChange={(event) => setTopupForm((current) => ({ ...current, amount: event.target.value }))}
                  className="mt-2 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold text-[#111111] outline-none"
                  required
                />
              </label>
            </div>
            <button disabled={!topupForm.cardId || actionCardId === topupForm.cardId} className="mt-5 rounded-xl bg-[#111111] px-6 py-3 font-black text-white disabled:cursor-not-allowed disabled:bg-[#9CA3AF]">
              {actionCardId === topupForm.cardId ? 'Traitement...' : 'Recharger'}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#D8D8DC] text-sm font-black uppercase text-[#111111]">
                  <th className="py-4">Reference</th>
                  <th>Porteur</th>
                  <th>Carte</th>
                  <th>Solde</th>
                  <th>Expiration</th>
                  <th>Derniere operation</th>
                  <th>Client</th>
                  <th>Statut</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCards.map((card, index) => (
                  <tr key={card.id} className={`border-b border-[#E7EEF8] ${index % 2 ? 'bg-[#F5F5F7]' : 'bg-white'}`}>
                    <td className="py-5 font-bold text-[#5B6C83]">{card.id.slice(0, 8).toUpperCase()}</td>
                    <td className="font-bold text-[#111111]">{card.holderName}</td>
                    <td className="font-semibold text-[#5B6C83]">
                      <span className="font-black text-[#111111]">{card.brand}</span>
                      <span className="mx-2">-</span>
                      <span>{card.maskedPan}</span>
                    </td>
                    <td className="font-bold text-[#5B6C83]">{formatMoney(card.balance, card.currency)}</td>
                    <td className="font-bold text-[#5B6C83]">{card.expiry}</td>
                    <td className="font-semibold text-[#5B6C83]">
                      {card.operations?.[0] ? (
                        <div>
                          <div className="font-black text-[#111111]">{card.operations[0].type}</div>
                          <div className="mt-1 text-xs">
                            {card.operations[0].actorType}
                            {card.operations[0].amount ? ` - ${formatMoney(card.operations[0].amount, card.currency)}` : ''}
                          </div>
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="font-semibold text-[#5B6C83]">
                      <div className="font-bold text-[#111111]">{card.user?.name ?? 'Client inconnu'}</div>
                      <div className="mt-1 text-xs">{card.user?.phone ?? card.userId}</div>
                    </td>
                    <td>
                      <Pill tone={statusTone(card.status)}>{statusLabel(card.status)}</Pill>
                    </td>
                    <td className="text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setTopupForm({
                              cardId: card.id,
                              userId: card.userId,
                              amount: topupForm.amount,
                            })
                          }
                          className="rounded-xl bg-[#111111] px-4 py-2 font-black text-white"
                        >
                          Recharger
                        </button>
                        <button
                          type="button"
                          disabled={actionCardId === card.id}
                          onClick={() => toggleCard(card)}
                          className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-2 font-black text-[#111111] disabled:cursor-not-allowed disabled:text-[#9CA3AF]"
                        >
                          {card.status === 'ACTIVE' ? 'Bloquer' : 'Activer'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {!loading && !filteredCards.length && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center font-semibold text-[#5B6C83]">
                      Aucune carte virtuelle à afficher.
                    </td>
                  </tr>
                )}

                {loading && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center font-semibold text-[#5B6C83]">
                      Chargement des cartes virtuelles...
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
