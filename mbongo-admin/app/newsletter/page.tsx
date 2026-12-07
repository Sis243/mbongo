'use client';

import { useEffect, useState } from 'react';
import { Mail, Search, Trash2, Send, X } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { apiGet, apiDelete, apiPost } from '@/lib/api';

type Subscriber = {
  id: string;
  name?: string | null;
  email: string;
  createdAt?: string;
};

export default function NewsletterPage() {
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [search, setSearch] = useState('');
  const [showSendModal, setShowSendModal] = useState(false);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');

  useEffect(() => {
    apiGet('/backoffice/newsletter/subscribers')
      .then((res: { subscribers?: Subscriber[] }) => setSubscribers(res.subscribers ?? []))
      .catch(() => setSubscribers([]));
  }, []);

  const deleteSub = (id: string) => {
    apiDelete(`/backoffice/newsletter/subscribers/${id}`).catch(() => {});
    setSubscribers((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSend = async () => {
    if (!subject.trim() || !body.trim()) return;
    setSending(true);
    setSendError('');
    try {
      await apiPost('/backoffice/newsletter/send', { subject, body });
      setShowSendModal(false);
      setSubject('');
      setBody('');
    } catch (e) {
      setSendError(e instanceof Error ? e.message : 'Erreur d\'envoi');
    } finally {
      setSending(false);
    }
  };

  const filtered = subscribers.filter(
    (s) =>
      s.email.toLowerCase().includes(search.toLowerCase()) ||
      (s.name ?? '').toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <AdminShell title="Bulletins d'information" breadcrumb="Newsletter">
      <div className="space-y-5">
        {/* Header */}
        <section className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-black text-foreground">Abonnés newsletter</h2>
              <p className="mt-1 text-sm text-muted-foreground">{subscribers.length} abonné{subscribers.length !== 1 ? 's' : ''} au total</p>
            </div>
            <div className="flex gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  className="h-9 w-56 rounded-lg border border-border bg-muted pl-8 pr-3 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring"
                  placeholder="Recherche..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Button size="sm" onClick={() => setShowSendModal(true)}>
                <Mail size={14} />
                Envoyer un e-mail
              </Button>
            </div>
          </div>
        </section>

        {/* Table */}
        <section className="rounded-xl border border-border bg-card shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-5 py-3 text-left text-[11px] font-black uppercase tracking-wider text-primary">Nom</th>
                  <th className="px-5 py-3 text-left text-[11px] font-black uppercase tracking-wider text-primary">E-mail</th>
                  <th className="px-5 py-3 text-left text-[11px] font-black uppercase tracking-wider text-primary">Date d&apos;inscription</th>
                  <th className="px-5 py-3 text-right text-[11px] font-black uppercase tracking-wider text-primary">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-5 py-10 text-center text-sm text-muted-foreground">
                      Aucun abonné trouvé.
                    </td>
                  </tr>
                )}
                {filtered.map((sub, i) => (
                  <tr key={sub.id} className={`border-b border-border ${i % 2 ? 'bg-muted/40' : ''}`}>
                    <td className="px-5 py-3 font-semibold text-foreground">{sub.name ?? '—'}</td>
                    <td className="px-5 py-3 font-medium text-muted-foreground">{sub.email}</td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {sub.createdAt ? new Date(sub.createdAt).toLocaleDateString('fr-FR') : '—'}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors"
                        aria-label="Supprimer"
                        onClick={() => deleteSub(sub.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Send email modal */}
      {showSendModal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 px-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-black text-foreground">Envoyer un e-mail</h3>
                <p className="text-sm text-muted-foreground">à {subscribers.length} abonné{subscribers.length !== 1 ? 's' : ''}</p>
              </div>
              <button
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border hover:bg-accent"
                onClick={() => setShowSendModal(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-sm font-bold text-foreground">Sujet*</label>
                <Input
                  placeholder="Objet de l'e-mail..."
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-bold text-foreground">Corps du message*</label>
                <textarea
                  className="flex min-h-[160px] w-full resize-none rounded-md border border-input bg-card px-3 py-2 text-sm text-card-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  placeholder="Rédigez votre message..."
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </div>
            </div>

            {sendError && (
              <p className="mt-3 text-xs text-red-500">{sendError}</p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="outline" onClick={() => { setShowSendModal(false); setSendError(''); }}>Annuler</Button>
              <Button disabled={!subject.trim() || !body.trim() || sending} onClick={handleSend}>
                <Send size={14} />
                {sending ? 'Envoi...' : 'Envoyer'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
