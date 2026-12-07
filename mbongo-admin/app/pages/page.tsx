'use client';

import { FileText, Plus, Trash2, Edit3, Save, AlertCircle } from 'lucide-react';
import { useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { useAppSetting } from '@/lib/use-app-setting';

type ContentPage = {
  id: number; slug: string; title: string; status: 'publiée' | 'brouillon'; updatedAt: string; system: boolean; content: string;
};

const DEFAULT_PAGES: ContentPage[] = [
  { id: 1, slug: 'terms', title: "Conditions d'utilisation", status: 'publiée', updatedAt: '2026-04-10', system: true, content: "# Conditions d'utilisation\n\nContenu..." },
  { id: 2, slug: 'privacy', title: 'Politique de confidentialité', status: 'publiée', updatedAt: '2026-04-10', system: true, content: '# Politique de confidentialité\n\nContenu...' },
  { id: 3, slug: 'aml', title: 'Politique AML/KYC', status: 'publiée', updatedAt: '2026-03-15', system: true, content: '# Politique AML/KYC\n\nContenu...' },
  { id: 4, slug: 'faq', title: 'Questions fréquentes', status: 'publiée', updatedAt: '2026-05-01', system: false, content: '# FAQ\n\nContenu...' },
  { id: 5, slug: 'about', title: 'À propos de Mbongo', status: 'brouillon', updatedAt: '2026-05-10', system: false, content: '# À propos\n\nContenu...' },
];

export default function PagesPage() {
  const { data: pages, setData, loading, save, saveLabel, error } = useAppSetting<ContentPage[]>('content_pages', DEFAULT_PAGES);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftContent, setDraftContent] = useState('');

  const editingPage = pages.find((p) => p.id === editingId);

  const openEditor = (p: ContentPage) => {
    setEditingId(p.id);
    setDraftContent(p.content);
  };

  const saveEditorContent = () => {
    if (editingId === null) return;
    const today = new Date().toISOString().slice(0, 10);
    setData((prev) => prev.map((p) => p.id === editingId ? { ...p, content: draftContent, updatedAt: today, status: 'publiée' } : p));
    setEditingId(null);
  };

  const remove = (id: number) => setData((prev) => prev.filter((p) => p.id !== id));

  const addPage = () => {
    const nextId = Math.max(0, ...pages.map((p) => p.id)) + 1;
    const today = new Date().toISOString().slice(0, 10);
    const newPage: ContentPage = { id: nextId, slug: `page-${nextId}`, title: 'Nouvelle page', status: 'brouillon', updatedAt: today, system: false, content: '# Nouvelle page\n\nContenu...' };
    setData((prev) => [...prev, newPage]);
    openEditor(newPage);
  };

  const updateMeta = (id: number, patch: Partial<ContentPage>) =>
    setData((prev) => prev.map((p) => p.id === id ? { ...p, ...patch } : p));

  return (
    <AdminShell title="Pages de contenu" breadcrumb="Paramètres / Pages">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Gérez les pages statiques : CGU, confidentialité, FAQ et pages personnalisées.
          </p>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="gap-1" onClick={addPage} disabled={loading}>
              <Plus className="h-4 w-4" /> Nouvelle page
            </Button>
            <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
              <Save className="h-4 w-4" />
              {saveLabel}
            </Button>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <FileText className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Pages ({pages.length})</span>
          </div>
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Chargement...</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/20">
                  {['Titre', 'Slug', 'Statut', 'Type', 'Modifié le', 'Actions'].map((h) => (
                    <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {pages.map((p) => (
                  <tr key={p.id} className={`hover:bg-muted/20 ${editingId === p.id ? 'bg-muted/30' : ''}`}>
                    <td className="px-4 py-3">
                      {!p.system ? (
                        <Input value={p.title} onChange={(e) => updateMeta(p.id, { title: e.target.value })} className="h-7 text-sm w-48" />
                      ) : (
                        <span className="font-medium">{p.title}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {!p.system ? (
                        <Input value={p.slug} onChange={(e) => updateMeta(p.id, { slug: e.target.value })} className="h-7 text-sm w-32 font-mono text-xs" />
                      ) : (
                        <span className="font-mono text-xs text-muted-foreground">/{p.slug}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={p.status === 'publiée' ? 'green' : 'orange'}>{p.status}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={p.system ? 'blue' : 'slate'}>{p.system ? 'Système' : 'Personnalisée'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{p.updatedAt}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => openEditor(p)}>
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        {!p.system && (
                          <button type="button" onClick={() => remove(p.id)} className="text-red-400 hover:text-red-600 px-2">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {editingId !== null && editingPage && (
          <div className="rounded-xl border overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between">
              <span className="text-sm font-medium">Modifier : {editingPage.title}</span>
              <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setEditingId(null)}>Fermer</button>
            </div>
            <div className="p-4">
              <textarea
                rows={12}
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-mono resize-y focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <div className="flex items-center justify-between mt-3">
                <select
                  value={editingPage.status}
                  onChange={(e) => updateMeta(editingId, { status: e.target.value as ContentPage['status'] })}
                  className="h-8 rounded-md border border-border bg-background px-2 text-sm"
                >
                  <option value="publiée">Publiée</option>
                  <option value="brouillon">Brouillon</option>
                </select>
                <Button size="sm" onClick={saveEditorContent}>Enregistrer</Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
