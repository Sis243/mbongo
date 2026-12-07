'use client';

import { ArrowUpFromLine, Plus, Save, Trash2, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { useAppSetting } from '@/lib/use-app-setting';

type WithdrawMethod = {
  id: number; name: string; type: string; minAmount: string; maxAmount: string;
  feePercent: string; feeFixed: string; enabled: boolean; manual: boolean;
};

const INITIAL: WithdrawMethod[] = [
  { id: 1, name: 'M-Pesa', type: 'Mobile Money', minAmount: '1', maxAmount: '10000', feePercent: '1', feeFixed: '0', enabled: true, manual: false },
  { id: 2, name: 'Airtel Money', type: 'Mobile Money', minAmount: '1', maxAmount: '10000', feePercent: '1', feeFixed: '0', enabled: true, manual: false },
  { id: 3, name: 'Orange Money', type: 'Mobile Money', minAmount: '1', maxAmount: '5000', feePercent: '1', feeFixed: '0', enabled: true, manual: false },
  { id: 4, name: 'Virement bancaire', type: 'Virement', minAmount: '50', maxAmount: '100000', feePercent: '0', feeFixed: '10', enabled: true, manual: true },
  { id: 5, name: 'Retrait agent', type: 'Agent', minAmount: '1', maxAmount: '50000', feePercent: '1.5', feeFixed: '0', enabled: true, manual: true },
];

export default function WithdrawMethodsPage() {
  const { data: methods, setData, loading, save, saveLabel, error } = useAppSetting<WithdrawMethod[]>('withdraw_methods', INITIAL);

  const toggle = (id: number) =>
    setData((prev) => prev.map((m) => m.id === id ? { ...m, enabled: !m.enabled } : m));

  const update = (id: number, patch: Partial<WithdrawMethod>) =>
    setData((prev) => prev.map((m) => m.id === id ? { ...m, ...patch } : m));

  const remove = (id: number) => setData((prev) => prev.filter((m) => m.id !== id));

  const addMethod = () => {
    const nextId = Math.max(0, ...methods.map((m) => m.id)) + 1;
    setData((prev) => [...prev, { id: nextId, name: 'Nouvelle méthode', type: 'Mobile Money', minAmount: '1', maxAmount: '10000', feePercent: '0', feeFixed: '0', enabled: false, manual: false }]);
  };

  return (
    <AdminShell title="Méthodes de retrait" breadcrumb="Services / Méthodes retrait">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            <Badge tone="green">{methods.filter((m) => m.enabled).length} actives</Badge>
            <Badge tone="slate">{methods.filter((m) => !m.enabled).length} désactivées</Badge>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="gap-1" onClick={addMethod}><Plus className="h-4 w-4" /> Ajouter</Button>
            <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
              <Save className="h-4 w-4" />
              {saveLabel}
            </Button>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <ArrowUpFromLine className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Méthodes de retrait configurées</span>
          </div>
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Chargement...</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/20">
                  {['Nom', 'Type', 'Min', 'Max', 'Frais %', 'Frais fixe', 'Traitement', 'Actif', ''].map((h) => (
                    <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {methods.map((m) => (
                  <tr key={m.id} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5 font-medium">{m.name}</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">{m.type}</td>
                    <td className="px-4 py-2.5"><Input value={m.minAmount} onChange={(e) => update(m.id, { minAmount: e.target.value })} className="w-20 h-7 text-sm" /></td>
                    <td className="px-4 py-2.5"><Input value={m.maxAmount} onChange={(e) => update(m.id, { maxAmount: e.target.value })} className="w-24 h-7 text-sm" /></td>
                    <td className="px-4 py-2.5"><Input value={m.feePercent} onChange={(e) => update(m.id, { feePercent: e.target.value })} className="w-16 h-7 text-sm" /></td>
                    <td className="px-4 py-2.5"><Input value={m.feeFixed} onChange={(e) => update(m.id, { feeFixed: e.target.value })} className="w-16 h-7 text-sm" /></td>
                    <td className="px-4 py-2.5">
                      <Badge tone={m.manual ? 'orange' : 'green'}>{m.manual ? 'Manuel' : 'Auto'}</Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input type="checkbox" checked={m.enabled} onChange={() => toggle(m.id)} className="sr-only peer" />
                        <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                      </label>
                    </td>
                    <td className="px-4 py-2.5">
                      <button type="button" onClick={() => remove(m.id)} className="text-red-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
