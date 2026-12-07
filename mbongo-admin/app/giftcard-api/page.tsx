'use client';

import { Package, Save, Plus, Trash2, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAppSetting } from '@/lib/use-app-setting';


type GiftProvider = { id: number; name: string; apiKey: string; country: string; enabled: boolean };

interface GiftcardConfig {
  providers: GiftProvider[];
  profitMargin: string;
  currency: string;
  autoSync: boolean;
}

const DEFAULT: GiftcardConfig = {
  providers: [
    { id: 1, name: 'Reloadly', apiKey: '', country: 'Global', enabled: true },
    { id: 2, name: 'Bitrefill', apiKey: '', country: 'Global', enabled: false },
  ],
  profitMargin: '5',
  currency: 'USD',
  autoSync: true,
};

export default function GiftcardApiPage() {
  const { data, setData, loading, save, saveLabel, error } = useAppSetting<GiftcardConfig>('giftcard_api', DEFAULT);

  const providers = data.providers ?? [];

  const toggle = (id: number) =>
    setData((d) => ({ ...d, providers: d.providers.map((p) => p.id === id ? { ...p, enabled: !p.enabled } : p) }));

  const update = (id: number, patch: Partial<GiftProvider>) =>
    setData((d) => ({ ...d, providers: d.providers.map((p) => p.id === id ? { ...p, ...patch } : p) }));

  const remove = (id: number) =>
    setData((d) => ({ ...d, providers: d.providers.filter((p) => p.id !== id) }));

  const add = () => {
    const nextId = Math.max(0, ...providers.map((p) => p.id)) + 1;
    setData((d) => ({ ...d, providers: [...d.providers, { id: nextId, name: '', apiKey: '', country: 'Global', enabled: false }] }));
  };

  const set = (patch: Partial<GiftcardConfig>) => setData((d) => ({ ...d, ...patch }));

  return (
    <AdminShell title="API Cartes cadeaux" breadcrumb="Services / API Gift Cards">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Connectez un fournisseur de cartes cadeaux (Reloadly, Bitrefill, etc.) pour alimenter le catalogue de votre application.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="gap-1" onClick={add}><Plus className="h-4 w-4" /> Fournisseur</Button>
            <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
              <Save className="h-4 w-4" />
              {saveLabel}
            </Button>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Package className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Fournisseurs API</span>
          </div>
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Chargement...</div>
          ) : (
            <div className="divide-y">
              {providers.map((p) => (
                <div key={p.id} className="px-4 py-3 flex items-center gap-4">
                  <Input value={p.name} onChange={(e) => update(p.id, { name: e.target.value })} placeholder="Nom" className="h-8 text-sm w-36" />
                  <Input value={p.apiKey} onChange={(e) => update(p.id, { apiKey: e.target.value })} type="password" placeholder="API Key" className="h-8 text-sm flex-1" />
                  <Input value={p.country} onChange={(e) => update(p.id, { country: e.target.value })} placeholder="Pays" className="h-8 text-sm w-28" />
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input type="checkbox" checked={p.enabled} onChange={() => toggle(p.id)} className="sr-only peer" />
                    <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                  </label>
                  <button type="button" onClick={() => remove(p.id)} className="text-red-400 hover:text-red-600 shrink-0">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-medium">Paramètres catalogue</span>
          </div>
          <div className="p-4 space-y-3">
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Marge bénéficiaire (%)</label>
              <Input value={data.profitMargin} onChange={(e) => set({ profitMargin: e.target.value })} type="number" className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Devise de tarification</label>
              <Input value={data.currency} onChange={(e) => set({ currency: e.target.value })} className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Sync catalogue auto</label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" checked={data.autoSync} onChange={(e) => set({ autoSync: e.target.checked })} className="sr-only peer" />
                <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
              </label>
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
