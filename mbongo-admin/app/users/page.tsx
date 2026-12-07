'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';
import { BalancePair } from '../components/BalancePair';
import { formatMoney, pocket, sumAmounts, downloadCsv, type WalletBalances } from '@/lib/money';
import { Search, Download } from 'lucide-react';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

type TxRow = {
  id: string;
  type: string;
  status: string;
  amount: number;
  currency?: string;
  createdAt: string;
};

type User = {
  id: string;
  name: string;
  phone: string;
  status?: 'ACTIVE' | 'SUSPENDED' | 'BLOCKED';
  createdAt?: string;
  wallet?: {
    id: string;
    balance?: number | null;
    usdBalance?: number | null;
  } | null;
  kycSubmissions?: Array<{
    id: string;
    status: string;
    documentType?: string | null;
    submittedAt?: string | null;
    reviewedAt?: string | null;
    rejectionReason?: string | null;
    createdAt?: string;
  }>;
};

function formatDate(value?: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('fr-FR');
}

function kycTone(status?: string): 'green' | 'orange' | 'red' | 'blue' {
  if (status === 'APPROVED') return 'green';
  if (status === 'REJECTED') return 'red';
  if (status === 'SUBMITTED') return 'orange';
  return 'blue';
}

function kycLabel(status?: string) {
  if (status === 'APPROVED') return 'Approuvé';
  if (status === 'REJECTED') return 'Rejeté';
  if (status === 'SUBMITTED') return 'À vérifier';
  if (status === 'DRAFT') return 'Brouillon';
  return 'Non soumis';
}

function accountTone(status?: string): 'green' | 'orange' | 'red' | 'blue' {
  if (status === 'ACTIVE') return 'green';
  if (status === 'SUSPENDED') return 'orange';
  if (status === 'BLOCKED') return 'red';
  return 'blue';
}

function accountLabel(status?: string) {
  if (status === 'ACTIVE') return 'Actif';
  if (status === 'SUSPENDED') return 'Suspendu';
  if (status === 'BLOCKED') return 'Bloqué';
  return 'Actif';
}

export default function UsersPage() {
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', phone: '', email: '' });
  const [creating, setCreating] = useState(false);
  const [initialPin, setInitialPin] = useState('');
  const [createError, setCreateError] = useState('');
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<'api' | 'local'>('local');
  const [message, setMessage] = useState('');
  const [loadError, setLoadError] = useState('');
  const [creditRequestKey, setCreditRequestKey] = useState('');
  const [txCurrency, setTxCurrency] = useState('all');
  const [actionId, setActionId] = useState<string | null>(null);
  const [promoteModal, setPromoteModal] = useState<{ user: User; role: 'agent' | 'merchant' } | null>(null);
  const [businessName, setBusinessName] = useState('');
  const [promoteForm, setPromoteForm] = useState({ location: '' });
  const [creditModal, setCreditModal] = useState<User | null>(null);
  const [creditForm, setCreditForm] = useState({ amount: '', currency: 'CDF', reason: '' });
  const [resetPinModal, setResetPinModal] = useState<{ user: User; tempPin?: string } | null>(null);
  const [txModal, setTxModal] = useState<{ user: User; txs: TxRow[]; loading: boolean; error?: string } | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true); setLoadError('');
    try {
      const response = await apiGet('/backoffice/users');
      if (!Array.isArray(response)) throw new Error('Réponse utilisateurs invalide');
      setUsers(response); setSource('api');
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Utilisateurs indisponibles');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadUsers(); }, [loadUsers]);

  const filteredUsers = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return users;

    return users.filter((user) =>
      [
        user.id,
        user.name,
        user.phone,
        user.status,
        user.kycSubmissions?.[0]?.status,
        user.kycSubmissions?.[0]?.documentType,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalized)),
    );
  }, [query, users]);

  const stats = useMemo(() => {
    const totalBalance = sumAmounts(users.map(user => pocket(user.wallet, 'CDF')));
    const totalUSD = sumAmounts(users.map(user => pocket(user.wallet, 'USD')));
    const submitted = users.filter((user) => user.kycSubmissions?.[0]?.status === 'SUBMITTED').length;
    const approved = users.filter((user) => user.kycSubmissions?.[0]?.status === 'APPROVED').length;
    const missingKyc = users.filter((user) => !user.kycSubmissions?.[0]).length;
    const inactive = users.filter((user) => user.status === 'SUSPENDED' || user.status === 'BLOCKED').length;

    return [
      ['Utilisateurs', users.length.toString()],
      ['Comptes bloqués', inactive.toString()],
      ['KYC à vérifier', submitted.toString()],
      ['KYC approuvés', approved.toString()],
      ['Soldes CDF', source === 'api' ? formatMoney(totalBalance, 'CDF') : '—'],
      ['Soldes USD', source === 'api' ? formatMoney(totalUSD, 'USD') : '—'],
      ['KYC manquant', missingKyc.toString()],
    ].map(([label, value]) => [label, source === 'api' ? value : '—']);
  }, [users, source]);

  async function toggleUserStatus(user: User) {
    const nextStatus = user.status === 'ACTIVE' || !user.status ? 'SUSPENDED' : 'ACTIVE';
    const reason = nextStatus === 'SUSPENDED' ? 'Suspension opérationnelle depuis le backoffice' : undefined;

    setActionId(user.id);
    setMessage('');

    try {
      const updated = (await apiPatch(`/backoffice/users/${user.id}/status`, {
        status: nextStatus,
        reason,
      })) as User;

      setUsers((current) => current.map((item) => (item.id === user.id ? updated : item)));
      setMessage(nextStatus === 'ACTIVE' ? 'Compte réactivé.' : 'Compte suspendu.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action impossible');
    } finally {
      setActionId(null);
    }
  }

  async function creditWallet() {
    if (!creditModal) return;
    const amount = Number(creditForm.amount);
    if (!Number.isFinite(amount) || amount < 1) { setMessage('Montant minimum : 1 dans la devise choisie'); return; }
    if (!creditForm.reason.trim()) { setMessage('Motif requis'); return; }
    setActionId(creditModal.id);
    setMessage('');
    try {
      const result = (await apiPost(`/backoffice/wallets/${creditModal.id}/credit`, {
        amount,
        currency: creditForm.currency,
        reason: creditForm.reason.trim(),
        idempotencyKey: creditRequestKey,
      })) as { wallet?: WalletBalances };
      if (!result.wallet?.id) throw new Error('Réponse du crédit incomplète. Actualisez avant de réessayer.');
      setUsers((current) =>
        current.map((u) =>
          u.id === creditModal.id ? { ...u, wallet: { ...u.wallet!, ...result.wallet } } : u,
        ),
      );
      setMessage(`Wallet de ${creditModal.name} crédité de ${amount.toLocaleString('fr-FR')} ${creditForm.currency}.`);
      setCreditModal(null);
      setCreditForm({ amount: '', currency: 'CDF', reason: '' });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action impossible');
    } finally {
      setActionId(null);
    }
  }

  async function resetPin(user: User) {
    setResetPinModal({ user });
    setActionId(user.id);
    try {
      const res = (await apiPost(`/backoffice/users/${user.id}/reset-pin`, {})) as { tempPin: string };
      setResetPinModal({ user, tempPin: res.tempPin });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Erreur reset PIN');
      setResetPinModal(null);
    } finally {
      setActionId(null);
    }
  }

  async function openTransactions(user: User) {
    setTxCurrency('all');
    setTxModal({ user, txs: [], loading: true });
    try {
      const txs = (await apiGet(`/backoffice/users/${user.id}/transactions`)) as TxRow[];
      if (!Array.isArray(txs)) throw new Error('Historique invalide');
      setTxModal(prev => prev?.user.id === user.id ? { user, txs, loading: false } : prev);
    } catch {
      setTxModal(prev => prev?.user.id === user.id ? { ...prev, loading: false, error: 'Historique indisponible. Réessayez.' } : prev);
    }
  }

  async function promoteUser() {
    if (!promoteModal) return;
    const { user, role } = promoteModal;
    setActionId(user.id);
    setMessage('');
    try {
      const application = await apiPost('/backoffice/business-applications', {
        userId: user.id, role: role === 'agent' ? 'AGENT' : 'MERCHANT',
        businessName: businessName.trim() || user.name, location: promoteForm.location,
      });
      setPromoteModal(null);
      setPromoteForm({ location: '' });
      router.push(`/business-applications?application=${encodeURIComponent(application.id)}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action impossible');
    } finally {
      setActionId(null);
    }
  }

  return (
    <AdminShell title="Utilisateurs" breadcrumb="Utilisateurs">
      <div className="space-y-6">
        <section className="rounded-lg border border-border bg-card p-7 ">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-xl font-semibold">Utilisateurs</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">
                Gestion des comptes clients, soldes wallet, statut KYC et historique de création.
              </p>
              <p className="mt-3 text-xs font-semibold uppercase text-muted-foreground">
                {loading ? 'Actualisation…' : loadError ? 'Actualisation indisponible ; les données affichées peuvent être anciennes.' : 'Soldes réels par devise · API backoffice'}
              </p>
              {loadError && <p role="alert" className="mt-3 text-sm text-destructive">{loadError}</p>}
              <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void loadUsers()} disabled={loading} className="rounded-md border border-border px-3 py-2 text-sm disabled:opacity-50">Actualiser</button><button type="button" disabled={loading || !!loadError || source !== 'api'} onClick={() => downloadCsv('utilisateurs-CDF-USD.csv', [['ID', 'Nom', 'Téléphone', 'Solde CDF', 'Solde USD'], ...filteredUsers.map(user => [user.id, user.name, user.phone, pocket(user.wallet, 'CDF'), pocket(user.wallet, 'USD')])])} className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm disabled:opacity-50"><Download size={14} />Exporter CSV</button></div>
              {message && <p className="mt-3 text-sm font-semibold text-foreground">{message}</p>}
            </div>
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-border bg-muted/40 px-4 text-muted-foreground xl:w-[420px]">
              <Search size={16} aria-hidden="true" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="w-full bg-transparent outline-none placeholder:text-[#9CA3AF]"
                placeholder="Rechercher un utilisateur"
              />
            </label>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card p-5">
          <button type="button" className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground" onClick={() => { setCreateOpen(!createOpen); setInitialPin(''); setCreateError(''); }}>Créer un compte client</button>
          {createOpen && <form className="mt-4 grid max-w-xl gap-3" onSubmit={async event => {
            event.preventDefault(); if (creating || initialPin) return;
            setCreating(true); setCreateError('');
            try {
              const result = await apiPost('/backoffice/users', { name: createForm.name.trim(), phone: createForm.phone.trim(), ...(createForm.email.trim() ? { email: createForm.email.trim() } : {}) }) as { tempPin: string };
              setInitialPin(result.tempPin); setCreateForm({ name: '', phone: '', email: '' }); await loadUsers();
            } catch (error) { setCreateError(error instanceof Error ? error.message : 'Création impossible'); }
            finally { setCreating(false); }
          }}>
            {!initialPin && <>
              <label className="grid gap-1 text-sm">Nom complet<input required minLength={2} maxLength={100} value={createForm.name} onChange={event => setCreateForm({ ...createForm, name: event.target.value })} className="rounded-lg border border-border bg-background p-3" /></label>
              <label className="grid gap-1 text-sm">Téléphone international<input required type="tel" pattern="\+[0-9]{8,20}" placeholder="+243…" value={createForm.phone} onChange={event => setCreateForm({ ...createForm, phone: event.target.value })} className="rounded-lg border border-border bg-background p-3" /></label>
              <label className="grid gap-1 text-sm">Email (facultatif)<input type="email" value={createForm.email} onChange={event => setCreateForm({ ...createForm, email: event.target.value })} className="rounded-lg border border-border bg-background p-3" /></label>
              <button disabled={creating} className="rounded-lg bg-primary px-4 py-3 text-primary-foreground disabled:opacity-50">{creating ? 'Création…' : 'Créer et générer le PIN initial'}</button>
            </>}
            {createError && <p role="alert" className="text-sm text-destructive">{createError}</p>}
            {initialPin && <div role="status" className="rounded-lg border border-border p-4"><p>Compte créé. PIN initial : <strong className="text-xl tracking-widest">{initialPin}</strong></p><p className="mt-2 text-sm text-muted-foreground">À communiquer au titulaire. Le changement est obligatoire à sa première connexion. Ce code ne sera plus affiché après fermeture.</p></div>}
          </form>}
        </section>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {stats.map(([label, value]) => (
            <article key={label} className="rounded-lg border border-border bg-card p-5 ">
              <p className="text-sm font-semibold uppercase text-foreground">{label}</p>
              <p className="mt-3 break-words text-xl font-semibold tabular-nums text-foreground">{value}</p>
            </article>
          ))}
        </section>

        <section className="rounded-lg border border-border bg-card p-7 ">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1500px] border-collapse text-left text-sm [&_th]:px-3 [&_th]:whitespace-nowrap [&_td]:px-3">
              <thead>
                <tr className="border-b border-border text-sm font-semibold uppercase text-foreground">
                  <th className="py-4">Client</th>
                  <th>Téléphone</th>
                  <th>Compte</th>
                  <th>Wallet</th>
                  <th className="text-right">Solde CDF</th><th className="text-right">Solde USD</th>
                  <th>KYC</th>
                  <th>Document</th>
                  <th>Création</th>
                  <th>Rôle</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user, index) => {
                  const latestKyc = user.kycSubmissions?.[0];

                  return (
                    <tr key={user.id} className={`border-b border-border ${index % 2 ? 'bg-muted/40' : 'bg-card'}`}>
                      <td className="py-5">
                        <div className="font-bold text-foreground">{user.name}</div>
                        <div className="mt-1 text-xs font-semibold text-muted-foreground">{user.id.slice(0, 8).toUpperCase()}</div>
                      </td>
                      <td className="font-semibold text-muted-foreground">{user.phone}</td>
                      <td>
                        <Pill tone={accountTone(user.status)}>{accountLabel(user.status)}</Pill>
                      </td>
                      <td className="font-bold text-muted-foreground">{user.wallet?.id.slice(0, 8).toUpperCase() ?? '-'}</td>
                      <td className="whitespace-nowrap text-right font-semibold tabular-nums">{formatMoney(pocket(user.wallet, 'CDF'), 'CDF')}</td><td className="whitespace-nowrap text-right font-semibold tabular-nums">{formatMoney(pocket(user.wallet, 'USD'), 'USD')}</td>
                      <td>
                        <Pill tone={kycTone(latestKyc?.status)}>{kycLabel(latestKyc?.status)}</Pill>
                      </td>
                      <td className="font-semibold text-muted-foreground">{latestKyc?.documentType ?? '-'}</td>
                      <td className="font-semibold text-muted-foreground">{formatDate(user.createdAt)}</td>
                      <td>
                        <span className="text-xs font-semibold text-muted-foreground">Client</span>
                      </td>
                      <td className="text-right">
                        <div className="flex min-w-60 items-center justify-end gap-2 flex-wrap">
                          <button
                            disabled={actionId === user.id}
                            onClick={() => void openTransactions(user)}
                            className="rounded-lg bg-[#1e3a5f] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1a3050] disabled:opacity-50"
                            title="Voir la fiche et les transactions"
                          >
                            Fiche
                          </button>
                          <button
                            disabled={actionId === user.id}
                            onClick={() => resetPin(user)}
                            className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                            title="Réinitialiser le PIN"
                          >
                            Reset PIN
                          </button>
                          <button
                            disabled={actionId === user.id}
                            onClick={() => { setBusinessName(''); setPromoteModal({ user, role: 'agent' }); setPromoteForm({ location: '' }); }}
                            className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                            title="Enregistrer comme agent"
                          >
                            → Agent
                          </button>
                          <button
                            disabled={actionId === user.id}
                            onClick={() => { setBusinessName(''); setPromoteModal({ user, role: 'merchant' }); setPromoteForm({ location: '' }); }}
                            className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                            title="Créer compte marchand"
                          >
                            → Marchand
                          </button>
                          <button
                            disabled={actionId === user.id}
                            onClick={() => { setCreditRequestKey(crypto.randomUUID()); setCreditModal(user); setCreditForm({ amount: '', currency: 'CDF', reason: '' }); }}
                            className="rounded-lg bg-[#1a7a4a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#156038] disabled:opacity-50"
                            title="Créditer le wallet"
                          >
                            + Crédit
                          </button>
                          <button
                            disabled={actionId === user.id}
                            onClick={() => toggleUserStatus(user)}
                            className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                          >
                            {user.status === 'ACTIVE' || !user.status ? 'Suspendre' : 'Réactiver'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {!loading && !loadError && source === 'api' && !filteredUsers.length && (
                  <tr>
                    <td colSpan={11} className="py-8 text-center font-semibold text-muted-foreground">
                      Aucun utilisateur à afficher.
                    </td>
                  </tr>
                )}

                {loading && (
                  <tr>
                    <td colSpan={11} className="py-8 text-center font-semibold text-muted-foreground">
                      Chargement des utilisateurs...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Credit wallet modal */}
      {creditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-labelledby="credit-title" className="w-full max-w-md rounded-lg bg-card p-7 shadow-2xl">
            <h3 id="credit-title" className="text-xl font-semibold text-foreground">Créditer le wallet</h3>
            <p className="mt-1 text-sm font-semibold text-muted-foreground">
              {creditModal.name} · Crédit en {creditForm.currency}
            </p>
            {message && <p role="alert" className="mt-3 text-sm text-destructive">{message}</p>}
            <div className="mt-4"><BalancePair wallet={creditModal.wallet} /></div>
            <div className="mt-5 space-y-3">
              <div className="flex gap-3">
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  aria-label="Montant du crédit"
                  value={creditForm.amount}
                  onChange={(e) => setCreditForm((f) => ({ ...f, amount: e.target.value }))}
                  className="h-11 flex-1 rounded-xl border border-border bg-muted/40 px-4 font-semibold outline-none"
                  placeholder="Montant (ex: 50000)"
                />
                <select
                  aria-label="Devise du crédit"
                  value={creditForm.currency}
                  onChange={(e) => setCreditForm((f) => ({ ...f, currency: e.target.value }))}
                  className="h-11 rounded-xl border border-border bg-muted/40 px-3 font-semibold outline-none"
                >
                  <option value="CDF">CDF</option>
                  <option value="USD">USD</option>
                </select>
              </div>
              <input
                aria-label="Motif du crédit"
                value={creditForm.reason}
                onChange={(e) => setCreditForm((f) => ({ ...f, reason: e.target.value }))}
                className="h-11 w-full rounded-xl border border-border bg-muted/40 px-4 font-semibold outline-none"
                placeholder="Motif (ex: Provision compte test agent)"
              />
            </div>
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setCreditModal(null)}
                className="flex-1 rounded-xl border border-border py-2.5 font-semibold text-muted-foreground hover:bg-muted/40"
              >
                Annuler
              </button>
              <button
                disabled={actionId === creditModal.id}
                onClick={creditWallet}
                className="flex-1 rounded-xl bg-[#1a7a4a] py-2.5 font-semibold text-white hover:bg-[#156038] disabled:opacity-50"
              >
                {actionId === creditModal.id ? 'En cours...' : `Créditer ${creditForm.currency}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Promote modal */}
      {promoteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-lg bg-card p-7 shadow-2xl">
            <h3 className="text-xl font-semibold text-foreground">
              {promoteModal.role === 'agent' ? 'Ouvrir un dossier agent' : 'Ouvrir un dossier marchand'}
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">{promoteModal.user.name} · {promoteModal.user.phone}</p>
            <div className="mt-5 space-y-3">
              <label className="block text-sm">Nom de l’activité<input value={businessName} maxLength={120} onChange={event => setBusinessName(event.target.value)} placeholder={promoteModal.user.name} className="mt-1 h-11 w-full rounded-xl border border-border bg-muted/40 px-4" /></label>
              <input
                value={promoteForm.location}
                onChange={(e) => setPromoteForm((f) => ({ ...f, location: e.target.value }))}
                className="h-11 w-full rounded-xl border border-border bg-muted/40 px-4 font-semibold outline-none"
                placeholder="Zone / Emplacement"
              />
              <p className="text-sm text-muted-foreground">Étape suivante : joindre les pièces exigées, soumettre le dossier puis valider le KYC. Le code et les plafonds se règlent lors de la validation finale.</p>
            </div>

            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setPromoteModal(null)}
                className="flex-1 rounded-xl border border-border py-2.5 font-semibold text-muted-foreground hover:bg-muted/40"
              >
                Annuler
              </button>
              <button
                disabled={actionId === promoteModal.user.id}
                onClick={promoteUser}
                className={`flex-1 rounded-xl py-2.5 font-semibold text-white disabled:opacity-50 ${promoteModal.role === 'agent' ? 'bg-orange-500 hover:bg-orange-600' : 'bg-emerald-600 hover:bg-emerald-700'}`}
              >
                {actionId === promoteModal.user.id ? 'En cours...' : 'Continuer vers les pièces'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Reset PIN modal */}
      {resetPinModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-lg bg-card p-7 shadow-2xl">
            <h3 className="text-xl font-semibold text-foreground">Réinitialisation PIN</h3>
            <p className="mt-1 text-sm font-semibold text-muted-foreground">{resetPinModal.user.name}</p>
            {!resetPinModal.tempPin ? (
              <p className="mt-5 text-center text-sm text-muted-foreground">Génération du PIN temporaire…</p>
            ) : (
              <div className="mt-5 space-y-3">
                <p className="text-sm text-muted-foreground">PIN temporaire généré. Communiquez-le à l&apos;utilisateur :</p>
                <div className="flex items-center justify-center rounded-xl bg-muted/40 py-5">
                  <span className="font-mono text-5xl font-semibold tracking-[0.3em] text-foreground">
                    {resetPinModal.tempPin}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">L&apos;utilisateur devra modifier ce PIN à sa prochaine connexion.</p>
              </div>
            )}
            <button
              onClick={() => setResetPinModal(null)}
              className="mt-6 w-full rounded-xl bg-[#111111] py-2.5 font-semibold text-white hover:bg-[#222]"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Transactions modal */}
      {txModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="user-details-title" className="w-full max-w-2xl rounded-lg bg-card shadow-lg flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-7 py-5 border-b border-border">
              <div>
                <h3 id="user-details-title" className="text-xl font-semibold">Fiche utilisateur</h3>
                <p className="text-sm font-semibold text-muted-foreground">{txModal.user.name} · {txModal.user.phone}</p>
              </div>
              <button aria-label="Fermer la fiche utilisateur" onClick={() => setTxModal(null)} className="text-muted-foreground hover:text-foreground text-xl font-semibold">✕</button>
            </div>
            <div className="px-5 py-4 space-y-3"><BalancePair wallet={txModal.user.wallet} /><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted-foreground">50 transactions récentes au maximum</p><label className="text-sm">Devise de l’historique <select aria-label="Devise de l’historique" value={txCurrency} onChange={event => setTxCurrency(event.target.value)} className="rounded-md border border-border bg-card p-2"><option value="all">Toutes</option><option value="CDF">CDF</option><option value="USD">USD</option></select></label></div></div>
            <div className="overflow-y-auto flex-1 divide-y divide-border">
              {txModal.loading ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Chargement…</p>
              ) : txModal.error ? (<div role="alert" className="p-5 text-sm text-destructive">{txModal.error}<button className="ml-3 underline" onClick={() => void openTransactions(txModal.user)}>Réessayer</button></div>) : txModal.txs.filter(tx => txCurrency === 'all' || tx.currency === txCurrency).length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Aucune transaction trouvée.</p>
              ) : (
                txModal.txs.filter(tx => txCurrency === 'all' || tx.currency === txCurrency).map((tx) => (
                  <div key={tx.id} className="flex items-center gap-4 px-7 py-4">
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-foreground text-sm truncate">{tx.type}</p>
                      <p className="text-xs text-muted-foreground">{new Date(tx.createdAt).toLocaleString('fr-FR')}</p>
                    </div>
                    <span className={`text-xs font-semibold px-2 py-1 rounded-full ${tx.status === 'SUCCESS' ? 'bg-green-100 text-green-700' : tx.status === 'PENDING' ? 'bg-orange-100 text-orange-700' : 'bg-red-100 text-red-700'}`}>
                      {tx.status}
                    </span>
                    <span className="font-semibold text-foreground text-sm">{formatMoney(tx.amount, tx.currency)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
