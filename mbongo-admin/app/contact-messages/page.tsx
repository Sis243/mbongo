'use client';

import { useEffect, useState } from 'react';
import { Mail, Search, Trash2, Eye, Clock } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Badge } from '../components/ui/badge';
import { apiGet, apiPatch, apiDelete } from '@/lib/api';

type ContactMessage = {
  id: string;
  name: string;
  subject: string;
  email: string;
  phone?: string | null;
  message?: string | null;
  status?: string;
  createdAt?: string;
};

function statusTone(status?: string): 'green' | 'orange' | 'blue' | 'slate' {
  if (status === 'REPLIED') return 'green';
  if (status === 'READ') return 'blue';
  if (status === 'NEW') return 'orange';
  return 'slate';
}

function statusLabel(status?: string) {
  if (status === 'REPLIED') return 'Répondu';
  if (status === 'READ') return 'Lu';
  if (status === 'NEW') return 'Nouveau';
  return status ?? 'Inconnu';
}

export default function ContactMessagesPage() {
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ContactMessage | null>(null);

  useEffect(() => {
    apiGet('/backoffice/contact-messages')
      .then((res: { messages?: ContactMessage[] }) => setMessages(res.messages ?? []))
      .catch(() => setMessages([]));
  }, []);

  const markAsRead = (id: string) => {
    apiPatch(`/backoffice/contact-messages/${id}`, { status: 'READ' }).catch(() => {});
    setMessages((prev) => prev.map((m) => m.id === id && m.status === 'NEW' ? { ...m, status: 'READ' } : m));
    if (selected?.id === id) setSelected((s) => s ? { ...s, status: 'READ' } : s);
  };

  const deleteMessage = (id: string) => {
    apiDelete(`/backoffice/contact-messages/${id}`).catch(() => {});
    setMessages((prev) => prev.filter((m) => m.id !== id));
    if (selected?.id === id) setSelected(null);
  };

  const filtered = messages.filter(
    (m) =>
      m.name.toLowerCase().includes(search.toLowerCase()) ||
      m.email.toLowerCase().includes(search.toLowerCase()) ||
      m.subject.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <AdminShell title="Messages de contact" breadcrumb="Contact">
      <div className="space-y-5">
        {/* Stats */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            ['Total', messages.length],
            ['Nouveaux', messages.filter((m) => m.status === 'NEW').length],
            ['Lus', messages.filter((m) => m.status === 'READ').length],
            ['Répondus', messages.filter((m) => m.status === 'REPLIED').length],
          ].map(([label, value]) => (
            <article key={label as string} className="rounded-xl border border-border bg-card p-4 shadow-sm">
              <p className="text-[11px] font-black uppercase tracking-wider text-primary">{label}</p>
              <p className="mt-2 text-3xl font-black text-foreground">{value}</p>
            </article>
          ))}
        </div>

        {/* Header + search */}
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-black text-foreground">Tous les messages</h2>
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              className="h-9 w-56 rounded-lg border border-border bg-muted pl-8 pr-3 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
              placeholder="Recherche..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Table */}
        <section className="rounded-xl border border-border bg-card shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  {['Nom', 'Sujet', 'E-mail', 'Téléphone', 'Date', 'Statut', 'Action'].map((h) => (
                    <th key={h} className="px-4 py-3 text-left text-[11px] font-black uppercase tracking-wider text-primary last:text-right">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-sm text-muted-foreground">
                      Aucun message trouvé.
                    </td>
                  </tr>
                )}
                {filtered.map((msg, i) => (
                  <tr key={msg.id} className={`border-b border-border ${i % 2 ? 'bg-muted/40' : ''}`}>
                    <td className="px-4 py-3 font-bold text-foreground">{msg.name}</td>
                    <td className="max-w-[200px] truncate px-4 py-3 text-muted-foreground">{msg.subject}</td>
                    <td className="px-4 py-3 text-muted-foreground">{msg.email}</td>
                    <td className="px-4 py-3 text-muted-foreground">{msg.phone ?? '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {msg.createdAt ? new Date(msg.createdAt).toLocaleDateString('fr-FR') : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={statusTone(msg.status)}>{statusLabel(msg.status)}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-accent transition-colors"
                          onClick={() => setSelected(msg)}
                          aria-label="Voir"
                        >
                          <Eye size={13} />
                        </button>
                        <button
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-accent transition-colors"
                          aria-label="Marquer lu"
                          onClick={() => markAsRead(msg.id)}
                        >
                          <Clock size={13} />
                        </button>
                        <button
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors"
                          aria-label="Supprimer"
                          onClick={() => deleteMessage(msg.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Detail modal */}
      {selected && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 px-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <Badge tone={statusTone(selected.status)}>{statusLabel(selected.status)}</Badge>
                <h3 className="mt-2 text-lg font-black text-foreground">{selected.subject}</h3>
                <p className="text-sm text-muted-foreground">{selected.name} · {selected.email}</p>
              </div>
              <button
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-accent"
                onClick={() => setSelected(null)}
              >
                ×
              </button>
            </div>
            <div className="min-h-[80px] rounded-lg border border-border bg-muted p-4 text-sm text-foreground">
              {selected.message ?? 'Aucun contenu.'}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-bold hover:bg-accent transition-colors"
                onClick={() => setSelected(null)}
              >
                Fermer
              </button>
              <button
                className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground hover:bg-primary/90 transition-colors"
                onClick={() => { if (selected) { apiPatch(`/backoffice/contact-messages/${selected.id}`, { status: 'REPLIED' }).catch(() => {}); setMessages((prev) => prev.map((m) => m.id === selected.id ? { ...m, status: 'REPLIED' } : m)); setSelected(null); } }}
              >
                <Mail size={14} /> Répondre
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
