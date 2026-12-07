'use client';

import { useEffect, useState } from 'react';
import { Link2, Plus, X, Clock, CheckCircle2 } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

type PaymentLink = {
  id: string;
  title: string;
  amount: number;
  currency: string;
  status: 'ACTIVE' | 'EXPIRED' | 'CLOSED' | 'PAID';
  userId?: string | null;
  settled?: boolean;
  receiptReference?: string | null;
  paymentUrl?: string;
  publicUrl?: string;
  processing?: boolean;
  description?: string | null;
  expiresAt?: string | null;
  paidAt?: string | null;
  createdAt?: string;
};

type Stats = {
  total: number;
  active: number;
  paid: number;
  expired: number;
  volume: number;
  volumes?: { currency: string; amount: number }[];
};

function statusTone(status: string): 'green' | 'orange' | 'blue' | 'slate' | 'red' {
  if (status === 'ACTIVE') return 'green';
  if (status === 'PAID') return 'blue';
  if (status === 'EXPIRED') return 'orange';
  if (status === 'CLOSED') return 'red';
  return 'slate';
}

function statusLabel(status: string) {
  if (status === 'ACTIVE') return 'Actif';
  if (status === 'PAID') return 'Payé';
  if (status === 'EXPIRED') return 'Expiré';
  if (status === 'CLOSED') return 'Fermé';
  return status;
}

function fmt(n: number, currency = 'CDF') {
  return `${n.toLocaleString('fr-CD')} ${currency}`;
}

export default function PaymentLinksPage() {
  const [links, setLinks] = useState<PaymentLink[]>([]);
  const [stats, setStats] = useState<Stats>({ total: 0, active: 0, paid: 0, expired: 0, volume: 0 });
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ recipientPhone: '', title: '', amount: '', currency: 'CDF', description: '', expiresAt: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = () => {
    apiGet('/backoffice/payment-links')
      .then((res: { stats?: Stats; links?: PaymentLink[] }) => {
        setLinks(res.links ?? []);
        setStats(res.stats ?? { total: 0, active: 0, paid: 0, expired: 0, volume: 0 });
      })
      .catch((failure: unknown) => setError(failure instanceof Error ? failure.message : 'Chargement impossible.'));
  };

  useEffect(() => { load(); }, []);

  const filtered = links.filter(
    (l) =>
      l.title.toLowerCase().includes(search.toLowerCase()) ||
      l.id.toLowerCase().includes(search.toLowerCase()),
  );

  const handleCreate = async () => {
    if (!form.title || !form.amount || !form.recipientPhone.trim()) return;
    setSaving(true);
    try {
      setError('');
      await apiPost('/backoffice/payment-links', {
        recipientPhone: form.recipientPhone.trim(),
        title: form.title,
        amount: Number(form.amount),
        currency: form.currency,
        description: form.description || undefined,
        expiresAt: form.expiresAt || undefined,
      });
      setShowModal(false);
      setForm({ recipientPhone: '', title: '', amount: '', currency: 'CDF', description: '', expiresAt: '' });
      load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Création impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleClose = async (id: string) => {
    try {
      await apiPatch(`/backoffice/payment-links/${id}`, { status: 'CLOSED' });
      load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Fermeture impossible.'); }
  };

  return (
    <AdminShell title="Liens de paiement" breadcrumb="Liens de paiement">
      <div className="space-y-5">
        {error && <p role="alert" className="text-red-600">{error}</p>}
        <p className="text-sm text-muted-foreground">Encaissement depuis le wallet MBONGO ou par CinetPay lorsque le paiement externe est activé. Le bénéficiaire reçoit le montant indiqué ; les frais sont ajoutés au payeur. Les volumes payés n’incluent que les règlements comptabilisés.</p>
        {/* Stats */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            ['Liens actifs', stats.active],
            ['Payés', stats.paid],
            ['Expirés', stats.expired],
            ['Volume payé', stats.volumes?.length ? stats.volumes.map(item => fmt(item.amount, item.currency)).join(' · ') : fmt(stats.volume)],
          ].map(([label, val]) => (
            <div key={label as string} className="rounded-xl border bg-card p-4 space-y-1">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-xl font-bold">{val}</p>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-3">
          <Input
            placeholder="Rechercher un lien..."
            className="max-w-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Button size="sm" className="ml-auto gap-1" onClick={() => setShowModal(true)}>
            <Plus className="h-4 w-4" /> Créer un lien
          </Button>
        </div>

        {/* Table */}
        <div className="rounded-xl border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr>
                {['ID', 'Titre', 'Montant', 'Statut', 'Expiration', 'Actions'].map((h) => (
                  <th key={h} className="px-4 py-2 text-left font-medium text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    Aucun lien de paiement
                  </td>
                </tr>
              ) : (
                filtered.map((link) => (
                  <tr key={link.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{link.id.slice(0, 8)}…</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Link2 className="h-4 w-4 text-muted-foreground shrink-0" />
                        <div>
                          <p className="font-medium">{link.title}</p>
                          {link.description && <p className="text-xs text-muted-foreground">{link.description}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold">{fmt(link.amount, link.currency)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={statusTone(link.status)}>{link.status === 'PAID' && link.settled === false ? 'Paiement historique non vérifié' : link.processing ? 'Paiement en cours' : statusLabel(link.status)}</Badge>
                      {link.receiptReference && <p className="text-xs">Réf : {link.receiptReference}</p>}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">
                      {link.status === 'PAID' && link.paidAt ? (
                        <span className="flex items-center gap-1 text-green-600">
                          <CheckCircle2 className="h-3 w-3" />
                          {new Date(link.paidAt).toLocaleDateString('fr-CD')}
                        </span>
                      ) : link.expiresAt ? (
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {new Date(link.expiresAt).toLocaleDateString('fr-CD')}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {link.publicUrl && <a className="text-xs underline mr-3" href={link.publicUrl}>Ouvrir le lien de paiement</a>}
                      {link.paymentUrl && <a className="text-xs underline mr-3" href={link.paymentUrl}>Ouvrir dans MBONGO</a>}
                      {link.status === 'ACTIVE' && !link.processing && (
                        <Button size="sm" variant="ghost" className="text-red-500 h-7 px-2 text-xs" onClick={() => handleClose(link.id)}>
                          Fermer
                        </Button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-background rounded-2xl shadow-xl p-6 w-full max-w-md space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Créer un lien de paiement</h2>
              <button aria-label="Fermer la fenêtre" onClick={() => setShowModal(false)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="space-y-3">
              <div><label htmlFor="link-beneficiary" className="text-xs font-medium">Téléphone MBONGO du bénéficiaire *</label><Input id="link-beneficiary" value={form.recipientPhone} onChange={(e) => setForm((f) => ({...f,recipientPhone:e.target.value}))} placeholder="+243..." /></div>
              <div>
                <label htmlFor="link-title" className="text-xs font-medium text-muted-foreground">Titre *</label>
                <Input id="link-title" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Ex: Facture client #001" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="link-amount" className="text-xs font-medium text-muted-foreground">Montant *</label>
                  <Input id="link-amount" type="number" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} placeholder="25000" />
                </div>
                <div>
                  <label htmlFor="link-currency" className="text-xs font-medium text-muted-foreground">Devise</label>
                  <select id="link-currency"
                    className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                    value={form.currency}
                    onChange={(e) => setForm((f) => ({ ...f, currency: e.target.value }))}
                  >
                    <option value="CDF">CDF</option>
                    <option value="USD">USD</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="link-description" className="text-xs font-medium text-muted-foreground">Description</label>
                <Input id="link-description" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Optionnel" />
              </div>
              <div>
                <label htmlFor="link-expiresAt" className="text-xs font-medium text-muted-foreground">Date d&apos;expiration</label>
                <Input id="link-expiresAt" type="date" value={form.expiresAt} onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="ghost" size="sm" onClick={() => setShowModal(false)}>Annuler</Button>
              <Button size="sm" onClick={handleCreate} disabled={saving || !form.title || !form.amount || !form.recipientPhone.trim()}>
                {saving ? 'Création…' : 'Créer'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
