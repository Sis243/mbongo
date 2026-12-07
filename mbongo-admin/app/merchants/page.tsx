'use client';

import { useEffect, useMemo, useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';
import { apiGet, apiPost } from '@/lib/api';

type Merchant = {
  id: string;
  name: string;
  category?: string | null;
  location?: string | null;
  status: string;
  terminals: number;
  dailyVolume: number;
};

type Terminal = {
  id: string;
  merchantId: string;
  merchant: string;
  location?: string | null;
  status: string;
  lastMethod?: string | null;
  lastSeen?: string | null;
  transactionsCount: number;
  health: string;
};

type Receipt = {
  id: string;
  merchant: string;
  method: string;
  amount: number;
  currency: string;
  status: string;
  location?: string | null;
  createdAt?: string;
};

function formatMoney(value?: number, currency = 'CDF') {
  return `${new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: Number(value ?? 0) % 1 === 0 ? 0 : 2,
  }).format(Number(value ?? 0))} ${currency}`;
}

function formatDate(value?: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('fr-FR');
}

function statusLabel(status?: string) {
  if (status === 'ACTIVE' || status === 'ONLINE' || status === 'HEALTHY' || status === 'SUCCESS') return status === 'ACTIVE' ? 'Actif' : status === 'ONLINE' ? 'En ligne' : status === 'HEALTHY' ? 'Sain' : 'Réussi';
  if (status === 'SUSPENDED' || status === 'OFFLINE' || status === 'FAILED') return status === 'SUSPENDED' ? 'Suspendu' : status === 'OFFLINE' ? 'Hors ligne' : 'Échec';
  if (status === 'PENDING' || status === 'CHECK' || status === 'WARNING') return status === 'PENDING' ? 'En attente' : status === 'CHECK' ? 'À vérifier' : 'Avertissement';
  return status ?? '-';
}

function statusTone(status?: string): 'green' | 'orange' | 'red' | 'blue' {
  const normalized = status?.toLowerCase() ?? '';
  if (normalized.includes('active') || normalized.includes('online') || normalized.includes('success') || normalized.includes('healthy')) return 'green';
  if (normalized.includes('suspended') || normalized.includes('offline') || normalized.includes('failed')) return 'red';
  if (normalized.includes('pending') || normalized.includes('check') || normalized.includes('warning')) return 'orange';
  return 'blue';
}

export default function MerchantsPage() {
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [terminals, setTerminals] = useState<Terminal[]>([]);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingMerchant, setSavingMerchant] = useState(false);
  const [savingTerminal, setSavingTerminal] = useState(false);
  const [merchantForm, setMerchantForm] = useState({
    name: '',
    category: 'Commerce',
    location: 'Kinshasa',
    status: 'ACTIVE',
    dailyVolume: '0',
  });
  const [terminalForm, setTerminalForm] = useState({
    merchantId: '',
    location: 'Point de vente',
    status: 'ONLINE',
    lastMethod: 'QR',
  });

  const loadData = () =>
    Promise.all([
      apiGet('/backoffice/merchant/accounts').then((response: Merchant[]) => {
        setMerchants(response);
        setTerminalForm((current) => ({
          ...current,
          merchantId: current.merchantId || response[0]?.id || '',
        }));
      }),
      apiGet('/backoffice/merchant/terminals').then((response: Terminal[]) => setTerminals(response)),
      apiGet('/backoffice/merchant/tickets').then((response: Receipt[]) => setReceipts(response)),
    ]);

  useEffect(() => {
    loadData()
      .catch(() => {
        setMerchants([]);
        setTerminals([]);
        setReceipts([]);
      })
      .finally(() => setLoading(false));
  }, []);

  const createMerchant = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingMerchant(true);
    setMessage('');

    try {
      await apiPost('/backoffice/merchant/accounts', {
        ...merchantForm,
        dailyVolume: Number(merchantForm.dailyVolume),
      });
      await loadData();
      setMerchantForm((current) => ({ ...current, name: '', dailyVolume: '0' }));
      setMessage('Marchand enregistré.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Creation marchand impossible');
    } finally {
      setSavingMerchant(false);
    }
  };

  const onboardTerminal = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingTerminal(true);
    setMessage('');

    try {
      await apiPost('/backoffice/merchant/terminals', terminalForm);
      await loadData();
      setMessage('Terminal enregistré.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Creation terminal impossible');
    } finally {
      setSavingTerminal(false);
    }
  };

  const filteredMerchants = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return merchants;

    return merchants.filter((merchant) =>
      [merchant.id, merchant.name, merchant.category, merchant.location, merchant.status]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalized)),
    );
  }, [merchants, query]);

  const stats = useMemo(() => {
    const active = merchants.filter((merchant) => merchant.status === 'ACTIVE').length;
    const pending = merchants.filter((merchant) => merchant.status === 'PENDING').length;
    const volume = merchants.reduce((sum, merchant) => sum + Number(merchant.dailyVolume ?? 0), 0);
    const successReceipts = receipts.filter((receipt) => receipt.status === 'SUCCESS').length;

    return [
      ['Marchands actifs', active.toString()],
      ['À valider', pending.toString()],
      ['Terminaux', terminals.length.toString()],
      ['Volume jour', formatMoney(volume)],
      ['Tickets réussis', successReceipts.toString()],
    ];
  }, [merchants, receipts, terminals]);

  return (
    <AdminShell title="Marchands" breadcrumb="Marchands">
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-2xl font-black">Marchands</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#5B6C83]">
                Comptes marchands, terminaux POS, tickets de paiement et volume opérationnel.
              </p>
              {message && <p className="mt-3 text-sm font-black text-[#111111]">{message}</p>}
            </div>
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 text-[#7C8CA3] xl:w-[420px]">
              <span className="text-lg">Q</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="w-full bg-transparent outline-none placeholder:text-[#9CA3AF]"
                placeholder="Rechercher un marchand"
              />
            </label>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          {stats.map(([label, value]) => (
            <article key={label} className="rounded-2xl border border-[#D8D8DC] bg-white p-5 shadow-sm shadow-slate-200/80">
              <p className="text-sm font-black uppercase text-[#111111]">{label}</p>
              <p className="mt-3 text-3xl font-black text-[#111111]">{value}</p>
            </article>
          ))}
        </section>

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <form onSubmit={createMerchant} className="rounded-2xl border border-[#D8D8DC] bg-white p-6 shadow-sm shadow-slate-200/80">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-black">Créer un marchand</h2>
              <Pill tone="blue">Compte</Pill>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <input value={merchantForm.name} onChange={(event) => setMerchantForm((current) => ({ ...current, name: event.target.value }))} className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" placeholder="Nom marchand" required />
              <input value={merchantForm.category} onChange={(event) => setMerchantForm((current) => ({ ...current, category: event.target.value }))} className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" placeholder="Catégorie" />
              <input value={merchantForm.location} onChange={(event) => setMerchantForm((current) => ({ ...current, location: event.target.value }))} className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" placeholder="Localisation" />
              <select value={merchantForm.status} onChange={(event) => setMerchantForm((current) => ({ ...current, status: event.target.value }))} className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none">
                <option value="ACTIVE">Actif</option>
                <option value="PENDING">En attente</option>
                <option value="SUSPENDED">Suspendu</option>
              </select>
              <input type="number" min="0" value={merchantForm.dailyVolume} onChange={(event) => setMerchantForm((current) => ({ ...current, dailyVolume: event.target.value }))} className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none md:col-span-2" placeholder="Volume journalier" />
            </div>
            <button disabled={savingMerchant} className="mt-5 rounded-xl bg-[#111111] px-6 py-3 font-black text-white disabled:bg-[#9CA3AF]">
              {savingMerchant ? 'Enregistrement...' : 'Enregistrer'}
            </button>
          </form>

          <form onSubmit={onboardTerminal} className="rounded-2xl border border-[#D8D8DC] bg-white p-6 shadow-sm shadow-slate-200/80">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-black">Onboarder un terminal</h2>
              <Pill tone="orange">POS</Pill>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <select value={terminalForm.merchantId} onChange={(event) => setTerminalForm((current) => ({ ...current, merchantId: event.target.value }))} className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" required>
                {merchants.map((merchant) => (
                  <option key={merchant.id} value={merchant.id}>{merchant.name}</option>
                ))}
              </select>
              <input value={terminalForm.location} onChange={(event) => setTerminalForm((current) => ({ ...current, location: event.target.value }))} className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" placeholder="Localisation" />
              <select value={terminalForm.status} onChange={(event) => setTerminalForm((current) => ({ ...current, status: event.target.value }))} className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none">
                <option value="ONLINE">En ligne</option>
                <option value="CHECK">À vérifier</option>
                <option value="OFFLINE">Hors ligne</option>
              </select>
              <input value={terminalForm.lastMethod} onChange={(event) => setTerminalForm((current) => ({ ...current, lastMethod: event.target.value }))} className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" placeholder="Méthode" />
            </div>
            <button disabled={savingTerminal || !merchants.length} className="mt-5 rounded-xl bg-[#111111] px-6 py-3 font-black text-white disabled:bg-[#9CA3AF]">
              {savingTerminal ? 'Enregistrement...' : 'Ajouter terminal'}
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <h2 className="mb-5 text-xl font-black">Comptes marchands</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#D8D8DC] text-sm font-black uppercase text-[#111111]">
                  <th className="py-4">Marchand</th>
                  <th>Catégorie</th>
                  <th>Localisation</th>
                  <th>Terminaux</th>
                  <th>Volume jour</th>
                  <th>Statut</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredMerchants.map((merchant, index) => (
                  <tr key={merchant.id} className={`border-b border-[#E7EEF8] ${index % 2 ? 'bg-[#F5F5F7]' : 'bg-white'}`}>
                    <td className="py-5">
                      <div className="font-bold text-[#111111]">{merchant.name}</div>
                      <div className="mt-1 text-xs font-semibold text-[#7C8CA3]">{merchant.id.slice(0, 8).toUpperCase()}</div>
                    </td>
                    <td className="font-semibold text-[#5B6C83]">{merchant.category ?? '-'}</td>
                    <td className="font-semibold text-[#5B6C83]">{merchant.location ?? '-'}</td>
                    <td className="font-bold text-[#5B6C83]">{merchant.terminals}</td>
                    <td className="font-black text-[#111111]">{formatMoney(merchant.dailyVolume)}</td>
                    <td><Pill tone={statusTone(merchant.status)}>{statusLabel(merchant.status)}</Pill></td>
                    <td className="text-right"><button className="rounded-xl bg-[#111111] px-4 py-2 font-black text-white">Voir</button></td>
                  </tr>
                ))}
                {!loading && !filteredMerchants.length && (
                  <tr><td colSpan={7} className="py-8 text-center font-semibold text-[#5B6C83]">Aucun marchand à afficher.</td></tr>
                )}
                {loading && (
                  <tr><td colSpan={7} className="py-8 text-center font-semibold text-[#5B6C83]">Chargement des marchands...</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <article className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
            <h2 className="mb-5 text-xl font-black">Terminaux récents</h2>
            <div className="space-y-3">
              {terminals.slice(0, 6).map((terminal) => (
                <div key={terminal.id} className="grid gap-3 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] p-4 md:grid-cols-[1fr_auto] md:items-center">
                  <div>
                    <p className="font-black text-[#111111]">{terminal.id}</p>
                    <p className="mt-1 text-sm font-semibold text-[#5B6C83]">{terminal.merchant} - {terminal.location ?? 'Point de vente'} - {formatDate(terminal.lastSeen)}</p>
                  </div>
                  <div className="flex gap-2">
                    <Pill tone={statusTone(terminal.status)}>{statusLabel(terminal.status)}</Pill>
                    <Pill tone={statusTone(terminal.health)}>{statusLabel(terminal.health)}</Pill>
                  </div>
                </div>
              ))}
            </div>
          </article>

          <article className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
            <h2 className="mb-5 text-xl font-black">Tickets récents</h2>
            <div className="space-y-3">
              {receipts.slice(0, 6).map((receipt) => (
                <div key={receipt.id} className="grid gap-3 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] p-4 md:grid-cols-[1fr_auto] md:items-center">
                  <div>
                    <p className="font-black text-[#111111]">{receipt.merchant}</p>
                    <p className="mt-1 text-sm font-semibold text-[#5B6C83]">{receipt.method} - {receipt.location ?? 'Kinshasa'} - {formatDate(receipt.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-black text-[#111111]">{formatMoney(receipt.amount, receipt.currency)}</span>
                    <Pill tone={statusTone(receipt.status)}>{statusLabel(receipt.status)}</Pill>
                  </div>
                </div>
              ))}
            </div>
          </article>
        </section>
      </div>
    </AdminShell>
  );
}
