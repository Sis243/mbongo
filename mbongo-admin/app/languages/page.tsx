'use client';

import { Globe, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { useAppSetting } from '@/lib/use-app-setting';

type Language = { code: string; name: string; nativeName: string; enabled: boolean; default: boolean; completion: number };

const INITIAL: Language[] = [
  { code: 'fr', name: 'Français', nativeName: 'Français', enabled: true, default: true, completion: 100 },
  { code: 'en', name: 'Anglais', nativeName: 'English', enabled: true, default: false, completion: 85 },
  { code: 'ln', name: 'Lingala', nativeName: 'Lingála', enabled: false, default: false, completion: 40 },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', enabled: false, default: false, completion: 20 },
  { code: 'kg', name: 'Kikongo', nativeName: 'Kikongo', enabled: false, default: false, completion: 0 },
];

export default function LanguagesPage() {
  const { data: langs, setData, loading, save, saveLabel, error } = useAppSetting<Language[]>('languages', INITIAL);

  const toggle = (code: string) =>
    setData((prev) => prev.map((l) => l.code === code ? { ...l, enabled: !l.enabled } : l));

  const setDefault = (code: string) =>
    setData((prev) => prev.map((l) => ({ ...l, default: l.code === code })));

  return (
    <AdminShell title="Gestion des langues" breadcrumb="Paramètres / Langues">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Configurez les langues disponibles dans l&apos;application mobile.
          </p>
          <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
            <Save className="h-4 w-4" />
            {saveLabel}
          </Button>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Globe className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Langues disponibles ({langs.length})</span>
          </div>
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Chargement...</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/20">
                  {['Code', 'Nom', 'Natif', 'Complétion', 'Par défaut', 'Activée'].map((h) => (
                    <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {langs.map((l) => (
                  <tr key={l.code} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono font-bold text-xs">{l.code.toUpperCase()}</td>
                    <td className="px-4 py-3 font-medium">{l.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{l.nativeName}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="w-24 bg-muted rounded-full h-1.5">
                          <div className="bg-primary rounded-full h-1.5 transition-all" style={{ width: `${l.completion}%` }} />
                        </div>
                        <span className="text-xs text-muted-foreground">{l.completion}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {l.default ? (
                        <Badge tone="blue">Par défaut</Badge>
                      ) : (
                        <button type="button" onClick={() => setDefault(l.code)} className="text-xs text-primary hover:underline">
                          Définir
                        </button>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={l.enabled}
                          onChange={() => toggle(l.code)}
                          className="sr-only peer"
                          disabled={l.default}
                        />
                        <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5 peer-disabled:opacity-50" />
                      </label>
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
