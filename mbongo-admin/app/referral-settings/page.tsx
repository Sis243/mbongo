'use client';

import { Share2, Save, Plus, Trash2, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAppSetting } from '@/lib/use-app-setting';

type ReferralLevel = { id: number; level: number; name: string; minReferrals: number; bonus: string; currency: string };

interface ReferralConfig {
  enabled: boolean;
  sponsorBonus: string;
  refereeBonus: string;
  condition: string;
  expiryDays: string;
  levels: ReferralLevel[];
}

const DEFAULT: ReferralConfig = {
  enabled: true,
  sponsorBonus: '500',
  refereeBonus: '250',
  condition: 'first_deposit',
  expiryDays: '30',
  levels: [
    { id: 1, level: 1, name: 'Bronze', minReferrals: 0, bonus: '500', currency: 'CDF' },
    { id: 2, level: 2, name: 'Argent', minReferrals: 5, bonus: '1000', currency: 'CDF' },
    { id: 3, level: 3, name: 'Or', minReferrals: 20, bonus: '2500', currency: 'CDF' },
    { id: 4, level: 4, name: 'Platine', minReferrals: 50, bonus: '5000', currency: 'CDF' },
  ],
};

const CONDITIONS = [
  { value: 'first_deposit', label: 'Premier dépôt effectué' },
  { value: 'kyc_validated', label: 'KYC validé' },
  { value: 'first_transaction', label: 'Première transaction' },
  { value: 'registration', label: 'Inscription seule' },
];

export default function ReferralSettingsPage() {
  const { data, setData, loading, save, saveLabel, error } = useAppSetting<ReferralConfig>('referral_settings', DEFAULT);

  const set = (patch: Partial<ReferralConfig>) => setData((d) => ({ ...d, ...patch }));

  const addLevel = () => {
    const next = (data.levels?.length ?? 0) + 1;
    set({ levels: [...(data.levels ?? []), { id: next, level: next, name: `Niveau ${next}`, minReferrals: 100, bonus: '10000', currency: 'CDF' }] });
  };

  const removeLevel = (id: number) => set({ levels: data.levels.filter((l) => l.id !== id) });

  const updateLevel = (id: number, patch: Partial<ReferralLevel>) =>
    set({ levels: data.levels.map((l) => l.id === id ? { ...l, ...patch } : l) });

  return (
    <AdminShell title="Paramètres parrainage" breadcrumb="Paramètres / Parrainage">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Share2 className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Configuration générale</span>
          </div>
          <div className="p-4 space-y-3">
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Activer le parrainage</label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input type="checkbox" checked={data.enabled} onChange={(e) => set({ enabled: e.target.checked })} className="sr-only peer" />
                <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
              </label>
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Bonus parrain (CDF)</label>
              <Input value={data.sponsorBonus} onChange={(e) => set({ sponsorBonus: e.target.value })} type="number" className="max-w-xs" />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Bonus filleul (CDF)</label>
              <Input value={data.refereeBonus} onChange={(e) => set({ refereeBonus: e.target.value })} type="number" className="max-w-xs" />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Condition d&apos;activation</label>
              <select
                value={data.condition}
                onChange={(e) => set({ condition: e.target.value })}
                className="h-9 rounded-md border border-border bg-background px-3 text-sm max-w-xs w-full"
              >
                {CONDITIONS.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Expiration bonus (jours)</label>
              <Input value={data.expiryDays} onChange={(e) => set({ expiryDays: e.target.value })} type="number" className="max-w-xs" />
            </div>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between">
            <span className="text-sm font-medium">Niveaux de parrainage</span>
            <Button size="sm" variant="outline" className="h-7 gap-1" onClick={addLevel}>
              <Plus className="h-3.5 w-3.5" /> Niveau
            </Button>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/20">
                {['Niveau', 'Nom', 'Min. filleuls', 'Bonus (CDF)', ''].map((h) => (
                  <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {(data.levels ?? []).map((l) => (
                <tr key={l.id} className="hover:bg-muted/20">
                  <td className="px-4 py-2.5 font-bold text-primary">#{l.level}</td>
                  <td className="px-4 py-2.5"><Input value={l.name} onChange={(e) => updateLevel(l.id, { name: e.target.value })} className="w-28 h-7 text-sm" /></td>
                  <td className="px-4 py-2.5"><Input value={l.minReferrals} onChange={(e) => updateLevel(l.id, { minReferrals: parseInt(e.target.value) || 0 })} type="number" className="w-24 h-7 text-sm" /></td>
                  <td className="px-4 py-2.5"><Input value={l.bonus} onChange={(e) => updateLevel(l.id, { bonus: e.target.value })} type="number" className="w-28 h-7 text-sm" /></td>
                  <td className="px-4 py-2.5">
                    <button type="button" onClick={() => removeLevel(l.id)} className="text-red-400 hover:text-red-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex justify-end">
          <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
            <Save className="h-4 w-4" />
            {saveLabel}
          </Button>
        </div>
      </div>
    </AdminShell>
  );
}
