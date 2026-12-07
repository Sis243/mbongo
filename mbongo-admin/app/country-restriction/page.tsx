'use client';

import { useState } from 'react';
import { Flag, Search, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { useAppSetting } from '@/lib/use-app-setting';

type Country = { code: string; name: string; allowed: boolean };

const ALL_COUNTRIES: Country[] = [
  { code: 'CD', name: 'République Démocratique du Congo', allowed: true },
  { code: 'CG', name: 'République du Congo', allowed: true },
  { code: 'CM', name: 'Cameroun', allowed: true },
  { code: 'CI', name: "Côte d'Ivoire", allowed: true },
  { code: 'SN', name: 'Sénégal', allowed: true },
  { code: 'ML', name: 'Mali', allowed: true },
  { code: 'BF', name: 'Burkina Faso', allowed: true },
  { code: 'GN', name: 'Guinée', allowed: true },
  { code: 'FR', name: 'France', allowed: true },
  { code: 'BE', name: 'Belgique', allowed: true },
  { code: 'US', name: 'États-Unis', allowed: false },
  { code: 'RU', name: 'Russie', allowed: false },
  { code: 'IR', name: 'Iran', allowed: false },
  { code: 'KP', name: 'Corée du Nord', allowed: false },
];

export default function CountryRestrictionPage() {
  const { data: countries, setData, loading, save, saveLabel, error } = useAppSetting<Country[]>('country_restriction', ALL_COUNTRIES);
  const [query, setQuery] = useState('');

  const filtered = countries.filter((c) =>
    c.name.toLowerCase().includes(query.toLowerCase()) || c.code.toLowerCase().includes(query.toLowerCase()),
  );

  const toggle = (code: string) => {
    setData((prev) => prev.map((c) => c.code === code ? { ...c, allowed: !c.allowed } : c));
  };

  const allowed = countries.filter((c) => c.allowed).length;
  const blocked = countries.filter((c) => !c.allowed).length;

  return (
    <AdminShell title="Restriction par pays" breadcrumb="Sécurité / Pays">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <div className="flex gap-3">
            <Badge tone="green">{allowed} pays autorisés</Badge>
            <Badge tone="red">{blocked} pays bloqués</Badge>
          </div>
          <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
            <Save className="h-4 w-4" />
            {saveLabel}
          </Button>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Rechercher un pays..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9"
          />
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Flag className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Contrôle d&apos;accès par pays</span>
          </div>
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Chargement...</div>
          ) : (
            <div className="divide-y max-h-[480px] overflow-y-auto">
              {filtered.map((c) => (
                <div key={c.code} className="flex items-center justify-between px-4 py-3 hover:bg-muted/20">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-xs font-bold bg-muted rounded px-1.5 py-0.5">{c.code}</span>
                    <span className="text-sm">{c.name}</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input type="checkbox" checked={c.allowed} onChange={() => toggle(c.code)} className="sr-only peer" />
                    <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                  </label>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
