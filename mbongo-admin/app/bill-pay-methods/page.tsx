'use client';

import { useEffect, useState } from 'react';
import { Layers, Plus, Trash2, AlertCircle, Save, X } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { apiGet, apiPost, apiPatch, apiDelete } from '@/lib/api';
import Image from 'next/image';

const brandLogos: Record<string, string> = {
  'canal+': 'canalplus.png', 'easy tv': 'easytv.jpg', easytv: 'easytv.jpg',
  startimes: 'startimes.png', drtv: 'drtv.png', azamtv: 'azamtv.png',
};

type BillPayMethod = {
  id: string;
  category: string;
  name: string;
  description: string;
  logoUrl: string;
  referenceLabel: string;
  currency: string;
  isActive: boolean;
  sortOrder: number;
};

type NewMethod = Omit<BillPayMethod, 'id'>;

const CATEGORIES = ['UTILITY', 'TELECOM', 'TV', 'INTERNET', 'INSURANCE'];
const CATEGORY_LABELS: Record<string, string> = {
  UTILITY: 'Utilités (eau, électricité)',
  TELECOM: 'Télécom (airtime, data)',
  TV: 'TV / Satellite',
  INTERNET: 'Internet',
  INSURANCE: 'Assurance',
};

const BLANK: NewMethod = {
  category: 'UTILITY',
  name: '',
  description: '',
  logoUrl: '',
  referenceLabel: 'Numéro de référence',
  currency: 'CDF',
  isActive: true,
  sortOrder: 0,
};

export default function BillPayMethodsPage() {
  const [methods, setMethods] = useState<BillPayMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newMethod, setNewMethod] = useState<NewMethod>(BLANK);
  const [addError, setAddError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiGet('/backoffice/bill-pay-methods');
      setMethods(Array.isArray(data) ? data : []);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const toggle = async (m: BillPayMethod) => {
    setSaving(m.id);
    try {
      const updated = await apiPatch(`/backoffice/bill-pay-methods/${m.id}`, { isActive: !m.isActive });
      setMethods((prev) => prev.map((x) => x.id === m.id ? { ...x, ...updated } : x));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setSaving(null);
    }
  };

  const remove = async (id: string) => {
    if (!confirm('Supprimer ce biller ?')) return;
    setSaving(id);
    try {
      await apiDelete(`/backoffice/bill-pay-methods/${id}`);
      setMethods((prev) => prev.filter((x) => x.id !== id));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur de suppression');
    } finally {
      setSaving(null);
    }
  };

  const submitNew = async () => {
    if (!newMethod.name.trim()) { setAddError('Le nom est obligatoire'); return; }
    setAddError('');
    setSaving('new');
    try {
      const created = await apiPost('/backoffice/bill-pay-methods', newMethod);
      setMethods((prev) => [...prev, created]);
      setNewMethod(BLANK);
      setAdding(false);
    } catch (e: unknown) {
      setAddError(e instanceof Error ? e.message : 'Erreur de création');
    } finally {
      setSaving(null);
    }
  };

  const byCategory = CATEGORIES.map((cat) => ({
    cat,
    label: CATEGORY_LABELS[cat] ?? cat,
    items: methods.filter((m) => m.category === cat),
  })).filter((g) => g.items.length > 0 || (adding && newMethod.category === g.cat));

  return (
    <AdminShell title="Méthodes paiement factures" breadcrumb="Services / Méthodes factures">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Gérez les billers disponibles dans l&apos;app mobile (SNEL, Airtel, Canal+…).
          </p>
          <Button size="sm" className="gap-1" onClick={() => { setAdding(true); setAddError(''); }}>
            <Plus className="h-4 w-4" /> Ajouter un biller
          </Button>
        </div>

        {/* Add form */}
        {adding && (
          <div className="rounded-xl border bg-muted/20 p-4 space-y-3">
            <p className="text-sm font-medium">Nouveau biller</p>
            {addError && <p className="text-xs text-red-600">{addError}</p>}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Nom *</label>
                <Input value={newMethod.name} onChange={(e) => setNewMethod((p) => ({ ...p, name: e.target.value }))} placeholder="ex: SNEL" className="h-8 text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Catégorie</label>
                <select
                  value={newMethod.category}
                  onChange={(e) => setNewMethod((p) => ({ ...p, category: e.target.value }))}
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-sm"
                >
                  {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c] ?? c}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Description</label>
                <Input value={newMethod.description} onChange={(e) => setNewMethod((p) => ({ ...p, description: e.target.value }))} placeholder="ex: Paiement de la facture électricité" className="h-8 text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Label du champ référence</label>
                <Input value={newMethod.referenceLabel} onChange={(e) => setNewMethod((p) => ({ ...p, referenceLabel: e.target.value }))} placeholder="ex: Numéro de compteur" className="h-8 text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">URL Logo</label>
                <Input value={newMethod.logoUrl} onChange={(e) => setNewMethod((p) => ({ ...p, logoUrl: e.target.value }))} placeholder="https://…" className="h-8 text-sm" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Devise</label>
                <select
                  value={newMethod.currency}
                  onChange={(e) => setNewMethod((p) => ({ ...p, currency: e.target.value }))}
                  className="h-8 w-full rounded-md border border-border bg-background px-2 text-sm"
                >
                  <option value="CDF">CDF</option>
                  <option value="USD">USD</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" size="sm" className="gap-1" onClick={() => { setAdding(false); setNewMethod(BLANK); }}>
                <X className="h-4 w-4" /> Annuler
              </Button>
              <Button size="sm" className="gap-1" onClick={submitNew} disabled={saving === 'new'}>
                <Save className="h-4 w-4" /> {saving === 'new' ? 'Création…' : 'Créer'}
              </Button>
            </div>
          </div>
        )}

        {/* List */}
        {loading ? (
          <div className="rounded-xl border px-4 py-8 text-center text-sm text-muted-foreground">Chargement…</div>
        ) : methods.length === 0 && !adding ? (
          <div className="rounded-xl border px-4 py-8 text-center text-sm text-muted-foreground">
            Aucun biller configuré. Cliquez sur &quot;Ajouter&quot; pour en créer un.
          </div>
        ) : (
          byCategory.map(({ cat, label, items }) => (
            <div key={cat} className="rounded-xl border overflow-hidden">
              <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
                <Layers className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium">{label}</span>
                <Badge tone={items.some((m) => m.isActive) ? 'green' : 'slate'} className="ml-auto">
                  {items.filter((m) => m.isActive).length}/{items.length} actifs
                </Badge>
              </div>
              <div className="divide-y">
                {items.map((m) => (
                  <div key={m.id} className="px-4 py-3 flex items-center gap-4">
                    {brandLogos[m.name.toLowerCase().trim()] && <div className={`flex h-12 w-20 shrink-0 items-center rounded-lg p-2 ${m.name.toLowerCase() === 'startimes' ? 'bg-slate-800' : 'bg-white'}`}><Image src={`/service-brands/${brandLogos[m.name.toLowerCase().trim()]}`} alt={m.name} width={80} height={40} className="max-h-10 object-contain" /></div>}
                    <div className="flex-1 grid grid-cols-3 gap-3 items-center text-sm">
                      <span className="font-medium truncate">{m.name}</span>
                      <span className="text-muted-foreground truncate text-xs">{m.referenceLabel}</span>
                      <span className="text-muted-foreground text-xs">{m.currency}</span>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={m.isActive}
                        disabled={saving === m.id}
                        onChange={() => toggle(m)}
                        className="sr-only peer"
                      />
                      <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                    </label>
                    <button
                      type="button"
                      onClick={() => remove(m.id)}
                      disabled={saving === m.id}
                      className="text-red-400 hover:text-red-600 shrink-0 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </AdminShell>
  );
}
