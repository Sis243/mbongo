'use client';

import { Send, Plus, Save, Trash2, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAppSetting } from '@/lib/use-app-setting';

type Corridor = { id: number; from: string; to: string; provider: string; feePercent: string; minAmount: string; maxAmount: string; enabled: boolean };

interface RemittanceConfig {
  corridors: Corridor[];
  worldremitKey: string;
  remitlyKey: string;
  webhookUrl: string;
}

const DEFAULT: RemittanceConfig = {
  corridors: [
    { id: 1, from: 'CD', to: 'FR', provider: 'WorldRemit', feePercent: '2.5', minAmount: '10', maxAmount: '5000', enabled: true },
    { id: 2, from: 'CD', to: 'BE', provider: 'WorldRemit', feePercent: '2.5', minAmount: '10', maxAmount: '5000', enabled: true },
    { id: 3, from: 'CD', to: 'US', provider: 'Remitly', feePercent: '3.0', minAmount: '20', maxAmount: '2999', enabled: false },
    { id: 4, from: 'FR', to: 'CD', provider: 'WorldRemit', feePercent: '2.0', minAmount: '10', maxAmount: '5000', enabled: true },
  ],
  worldremitKey: '',
  remitlyKey: '',
  webhookUrl: 'https://api.mbongo.app/webhooks/remittance',
};

export default function RemittancePage() {
  const { data, setData, loading, save, saveLabel, error } = useAppSetting<RemittanceConfig>('remittance_config', DEFAULT);

  const corridors = data.corridors ?? [];

  const toggle = (id: number) =>
    setData((d) => ({ ...d, corridors: d.corridors.map((c) => c.id === id ? { ...c, enabled: !c.enabled } : c) }));

  const update = (id: number, patch: Partial<Corridor>) =>
    setData((d) => ({ ...d, corridors: d.corridors.map((c) => c.id === id ? { ...c, ...patch } : c) }));

  const remove = (id: number) =>
    setData((d) => ({ ...d, corridors: d.corridors.filter((c) => c.id !== id) }));

  const add = () => {
    const nextId = Math.max(0, ...corridors.map((c) => c.id)) + 1;
    setData((d) => ({ ...d, corridors: [...d.corridors, { id: nextId, from: 'CD', to: '', provider: '', feePercent: '2.0', minAmount: '10', maxAmount: '5000', enabled: false }] }));
  };

  const set = (patch: Partial<RemittanceConfig>) => setData((d) => ({ ...d, ...patch }));

  return (
    <AdminShell title="Transfert international" breadcrumb="Services / Remittance">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Configurez les corridors de transfert international, fournisseurs API et frais par corridor.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="gap-1" onClick={add}><Plus className="h-4 w-4" /> Corridor</Button>
            <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
              <Save className="h-4 w-4" />
              {saveLabel}
            </Button>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Send className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Corridors actifs ({corridors.filter((c) => c.enabled).length}/{corridors.length})</span>
          </div>
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Chargement...</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/20">
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">De → Vers</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Fournisseur</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Frais %</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Min</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Max</th>
                  <th className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">Statut</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {corridors.map((c) => (
                  <tr key={c.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono font-bold">{c.from} → {c.to}</td>
                    <td className="px-4 py-3"><Input value={c.provider} onChange={(e) => update(c.id, { provider: e.target.value })} className="w-28 h-7 text-sm" /></td>
                    <td className="px-4 py-3"><Input value={c.feePercent} onChange={(e) => update(c.id, { feePercent: e.target.value })} className="w-20 h-7 text-sm" /></td>
                    <td className="px-4 py-3"><Input value={c.minAmount} onChange={(e) => update(c.id, { minAmount: e.target.value })} className="w-20 h-7 text-sm" /></td>
                    <td className="px-4 py-3"><Input value={c.maxAmount} onChange={(e) => update(c.id, { maxAmount: e.target.value })} className="w-24 h-7 text-sm" /></td>
                    <td className="px-4 py-3">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" checked={c.enabled} onChange={() => toggle(c.id)} className="sr-only peer" />
                        <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                      </label>
                    </td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => remove(c.id)} className="text-red-400 hover:text-red-600">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-medium">Configuration API remittance</span>
          </div>
          <div className="p-4 space-y-3">
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">WorldRemit API Key</label>
              <Input value={data.worldremitKey} onChange={(e) => set({ worldremitKey: e.target.value })} type="password" placeholder="••••••••" className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">Remitly API Key</label>
              <Input value={data.remitlyKey} onChange={(e) => set({ remitlyKey: e.target.value })} type="password" placeholder="••••••••" className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-48 shrink-0">Webhook URL</label>
              <Input value={data.webhookUrl} onChange={(e) => set({ webhookUrl: e.target.value })} className="max-w-sm" disabled={loading} />
            </div>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
