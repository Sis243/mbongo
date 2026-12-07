'use client';

import { Bookmark, Plus, Save, Trash2, ExternalLink, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAppSetting } from '@/lib/use-app-setting';

type UsefulLink = { id: number; label: string; url: string; category: string; active: boolean };

const CATEGORIES = ['Support', 'Contenu', 'Développeurs', 'Technique', 'Légal', 'Social', 'Autre'];

const INITIAL: UsefulLink[] = [
  { id: 1, label: 'Aide en ligne', url: 'https://help.mbongo.app', category: 'Support', active: true },
  { id: 2, label: 'Blog Mbongo', url: 'https://blog.mbongo.app', category: 'Contenu', active: true },
  { id: 3, label: 'API Documentation', url: 'https://docs.mbongo.app', category: 'Développeurs', active: true },
  { id: 4, label: 'Statut des services', url: 'https://status.mbongo.app', category: 'Technique', active: false },
];

export default function UsefulLinksPage() {
  const { data: links, setData, loading, save, saveLabel, error } = useAppSetting<UsefulLink[]>('useful_links', INITIAL);

  const toggle = (id: number) =>
    setData((prev) => prev.map((l) => l.id === id ? { ...l, active: !l.active } : l));

  const update = (id: number, patch: Partial<UsefulLink>) =>
    setData((prev) => prev.map((l) => l.id === id ? { ...l, ...patch } : l));

  const remove = (id: number) => setData((prev) => prev.filter((l) => l.id !== id));

  const add = () => {
    const nextId = Math.max(0, ...links.map((l) => l.id)) + 1;
    setData((prev) => [...prev, { id: nextId, label: '', url: 'https://', category: 'Autre', active: true }]);
  };

  return (
    <AdminShell title="Liens utiles" breadcrumb="Paramètres / Liens utiles">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Ces liens apparaissent dans le pied de page de l&apos;app et du site web.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="gap-1" onClick={add}><Plus className="h-4 w-4" /> Lien</Button>
            <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
              <Save className="h-4 w-4" />
              {saveLabel}
            </Button>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Bookmark className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Liens ({links.length})</span>
          </div>
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Chargement...</div>
          ) : (
            <div className="divide-y">
              {links.map((l) => (
                <div key={l.id} className="px-4 py-3 flex items-center gap-3">
                  <Input
                    value={l.label}
                    onChange={(e) => update(l.id, { label: e.target.value })}
                    placeholder="Libellé"
                    className="h-8 text-sm w-40 shrink-0"
                  />
                  <Input
                    value={l.url}
                    onChange={(e) => update(l.id, { url: e.target.value })}
                    placeholder="https://"
                    className="h-8 text-sm flex-1"
                  />
                  <select
                    value={l.category}
                    onChange={(e) => update(l.id, { category: e.target.value })}
                    className="h-8 rounded-md border border-border bg-background px-2 text-sm w-36 shrink-0"
                  >
                    {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                  </select>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0">
                    <input type="checkbox" checked={l.active} onChange={() => toggle(l.id)} className="sr-only peer" />
                    <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                  </label>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-muted-foreground hover:text-primary shrink-0">
                    <ExternalLink className="h-4 w-4" />
                  </a>
                  <button type="button" onClick={() => remove(l.id)} className="text-red-400 hover:text-red-600 shrink-0">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
