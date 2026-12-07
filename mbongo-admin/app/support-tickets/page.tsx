'use client';

import { useEffect, useState } from 'react';
import {
  CheckCircle,
  Clock,
  LifeBuoy,
  MessageCircle,
  RefreshCw,
  Send,
  XCircle,
} from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { apiGet, apiPost, apiPatch } from '@/lib/api';

// ── Types ──────────────────────────────────────────────────────────────────────

type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'CLOSED';

type SupportMessage = {
  id: string;
  content: string;
  authorType: 'USER' | 'ADMIN';
  adminId: string | null;
  createdAt: string;
};

type TicketSummary = {
  id: string;
  subject: string;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
  user: { id: string; name: string; phone: string };
  _count?: { messages: number };
};

type TicketDetail = TicketSummary & { messages: SupportMessage[] };

type Stats = { OPEN: number; IN_PROGRESS: number; CLOSED: number; total: number };

// ── Helpers ────────────────────────────────────────────────────────────────────

function fmt(iso: string) {
  return new Date(iso).toLocaleString('fr-FR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

function StatusBadge({ status }: { status: TicketStatus }) {
  const cfg: Record<TicketStatus, { label: string; bg: string; text: string }> = {
    OPEN:        { label: 'Ouvert',    bg: 'bg-emerald-900/40', text: 'text-emerald-400' },
    IN_PROGRESS: { label: 'En cours',  bg: 'bg-yellow-900/40',  text: 'text-yellow-400' },
    CLOSED:      { label: 'Fermé',     bg: 'bg-zinc-800',       text: 'text-zinc-400'   },
  };
  const { label, bg, text } = cfg[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${bg} ${text}`}>
      {label}
    </span>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function SupportTicketsPage() {
  const [tickets, setTickets] = useState<TicketSummary[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Selected ticket for conversation panel
  const [selected, setSelected] = useState<TicketDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Reply
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState<TicketStatus | 'ALL'>('ALL');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [t, s] = await Promise.all([
        apiGet('/backoffice/support-tickets'),
        apiGet('/backoffice/support-tickets/stats'),
      ]);
      setTickets(t.tickets ?? []);
      setStats(s);
    } catch (e: unknown) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const openDetail = async (t: TicketSummary) => {
    setSelected(null);
    setDetailLoading(true);
    setReplyText('');
    try {
      const r = await apiGet(`/backoffice/support-tickets/${t.id}`);
      const msgs: SupportMessage[] = (r.messages ?? []).slice().sort(
        (a: SupportMessage, b: SupportMessage) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );
      setSelected({ ...r, messages: msgs });
    } catch (e: unknown) {
      alert((e as Error).message);
    } finally {
      setDetailLoading(false);
    }
  };

  const sendReply = async () => {
    if (!selected || !replyText.trim()) return;
    setSending(true);
    try {
      await apiPost(`/backoffice/support-tickets/${selected.id}/reply`, { content: replyText });
      setReplyText('');
      await openDetail(selected);
      // refresh list to update updatedAt
      load();
    } catch (e: unknown) {
      alert((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const changeStatus = async (status: TicketStatus) => {
    if (!selected) return;
    try {
      await apiPatch(`/backoffice/support-tickets/${selected.id}/status`, { status });
      setSelected((s) => s ? { ...s, status } : s);
      setTickets((ts) => ts.map((t) => t.id === selected.id ? { ...t, status } : t));
      setStats((s) => {
        if (!s) return s;
        const prev = selected.status;
        return { ...s, [prev]: s[prev] - 1, [status]: s[status] + 1 };
      });
    } catch (e: unknown) {
      alert((e as Error).message);
    }
  };

  const filtered = statusFilter === 'ALL'
    ? tickets
    : tickets.filter((t) => t.status === statusFilter);

  return (
    <AdminShell title="Support Tickets" breadcrumb="Support">
      <div className="flex h-[calc(100vh-64px)] overflow-hidden">

        {/* ── Left panel: list ──────────────────────────────────────────────── */}
        <div className="w-80 flex-shrink-0 flex flex-col border-r border-zinc-800 bg-[#0d0d0d]">
          {/* Header */}
          <div className="px-4 py-3 border-b border-zinc-800">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <LifeBuoy size={16} className="text-[#C9A84C]" />
                <h1 className="text-sm font-bold text-white">Tickets support</h1>
              </div>
              <button
                onClick={load}
                className="text-zinc-500 hover:text-white transition-colors"
                title="Rafraîchir"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>

            {/* Stats row */}
            {stats && (
              <div className="grid grid-cols-3 gap-1.5 mb-3">
                {([
                  ['OPEN', stats.OPEN, 'text-emerald-400'],
                  ['IN_PROGRESS', stats.IN_PROGRESS, 'text-yellow-400'],
                  ['CLOSED', stats.CLOSED, 'text-zinc-400'],
                ] as const).map(([key, count, cls]) => (
                  <div key={key} className="bg-zinc-900 rounded-lg px-2 py-1.5 text-center">
                    <div className={`text-base font-bold ${cls}`}>{count}</div>
                    <div className="text-[10px] text-zinc-500">
                      {key === 'OPEN' ? 'Ouverts' : key === 'IN_PROGRESS' ? 'En cours' : 'Fermés'}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Filter tabs */}
            <div className="flex gap-1">
              {(['ALL', 'OPEN', 'IN_PROGRESS', 'CLOSED'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`flex-1 rounded px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                    statusFilter === s
                      ? 'bg-[#C9A84C] text-black'
                      : 'bg-zinc-800 text-zinc-400 hover:text-white'
                  }`}
                >
                  {s === 'ALL' ? 'Tous' : s === 'OPEN' ? 'Ouverts' : s === 'IN_PROGRESS' ? 'En cours' : 'Fermés'}
                </button>
              ))}
            </div>
          </div>

          {/* Ticket list */}
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center h-32 text-zinc-500 text-sm">
                Chargement…
              </div>
            ) : error ? (
              <div className="p-4 text-red-400 text-sm">{error}</div>
            ) : filtered.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-32 text-zinc-600 text-sm gap-2">
                <LifeBuoy size={24} />
                <span>Aucun ticket</span>
              </div>
            ) : (
              filtered.map((t) => (
                <button
                  key={t.id}
                  onClick={() => openDetail(t)}
                  className={`w-full text-left px-4 py-3 border-b border-zinc-800/60 hover:bg-zinc-800/40 transition-colors ${
                    selected?.id === t.id ? 'bg-zinc-800/60 border-l-2 border-l-[#C9A84C]' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <span className="text-xs font-semibold text-white line-clamp-1 flex-1">
                      {t.subject}
                    </span>
                    <StatusBadge status={t.status} />
                  </div>
                  <div className="text-[11px] text-zinc-500 mb-1">{t.user.name} · {t.user.phone}</div>
                  <div className="flex items-center gap-2 text-[10px] text-zinc-600">
                    <Clock size={10} />
                    <span>{fmt(t.updatedAt)}</span>
                    {t._count && (
                      <>
                        <MessageCircle size={10} />
                        <span>{t._count.messages}</span>
                      </>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* ── Right panel: conversation ─────────────────────────────────────── */}
        <div className="flex-1 flex flex-col bg-[#0a0a0a]">
          {!selected && !detailLoading ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 text-zinc-600">
              <LifeBuoy size={40} />
              <p className="text-sm">Sélectionnez un ticket</p>
            </div>
          ) : detailLoading ? (
            <div className="flex flex-1 items-center justify-center text-zinc-500 text-sm">
              Chargement…
            </div>
          ) : selected ? (
            <>
              {/* Conversation header */}
              <div className="px-6 py-3 border-b border-zinc-800 flex items-center justify-between bg-[#111111]">
                <div>
                  <h2 className="text-sm font-bold text-white">{selected.subject}</h2>
                  <p className="text-xs text-zinc-500">
                    {selected.user.name} · {selected.user.phone} · Ouvert le {fmt(selected.createdAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={selected.status} />
                  {/* Status actions */}
                  {selected.status !== 'IN_PROGRESS' && selected.status !== 'CLOSED' && (
                    <button
                      onClick={() => changeStatus('IN_PROGRESS')}
                      className="flex items-center gap-1 rounded-lg bg-yellow-900/30 px-2.5 py-1.5 text-xs font-semibold text-yellow-400 hover:bg-yellow-900/50 transition-colors"
                    >
                      <Clock size={12} />
                      En cours
                    </button>
                  )}
                  {selected.status !== 'CLOSED' && (
                    <button
                      onClick={() => changeStatus('CLOSED')}
                      className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-zinc-400 hover:bg-zinc-700 transition-colors"
                    >
                      <XCircle size={12} />
                      Fermer
                    </button>
                  )}
                  {selected.status === 'CLOSED' && (
                    <button
                      onClick={() => changeStatus('OPEN')}
                      className="flex items-center gap-1 rounded-lg bg-emerald-900/30 px-2.5 py-1.5 text-xs font-semibold text-emerald-400 hover:bg-emerald-900/50 transition-colors"
                    >
                      <CheckCircle size={12} />
                      Rouvrir
                    </button>
                  )}
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                {selected.messages.length === 0 ? (
                  <p className="text-center text-zinc-600 text-sm mt-8">Aucun message</p>
                ) : (
                  selected.messages.map((msg) => {
                    const isAdmin = msg.authorType === 'ADMIN';
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isAdmin ? 'justify-end' : 'justify-start'}`}
                      >
                        <div className={`max-w-[72%] ${isAdmin ? 'items-end' : 'items-start'} flex flex-col gap-1`}>
                          <div
                            className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                              isAdmin
                                ? 'bg-[#C9A84C] text-black rounded-br-sm'
                                : 'bg-zinc-800 text-zinc-100 rounded-bl-sm'
                            }`}
                          >
                            {msg.content}
                          </div>
                          <span className="text-[10px] text-zinc-600 px-1">
                            {isAdmin ? 'Admin · ' : ''}{fmt(msg.createdAt)}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Reply input */}
              {selected.status !== 'CLOSED' ? (
                <div className="px-6 py-3 border-t border-zinc-800 bg-[#111111] flex gap-3 items-end">
                  <textarea
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) sendReply();
                    }}
                    placeholder="Répondre au client… (Ctrl+Entrée pour envoyer)"
                    rows={3}
                    className="flex-1 bg-zinc-900 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-zinc-600 resize-none focus:outline-none focus:border-[#C9A84C] transition-colors"
                  />
                  <button
                    onClick={sendReply}
                    disabled={sending || !replyText.trim()}
                    className="flex items-center gap-2 rounded-xl bg-[#C9A84C] px-4 py-2.5 text-sm font-bold text-black hover:bg-[#b8943a] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <Send size={14} />
                    {sending ? 'Envoi…' : 'Envoyer'}
                  </button>
                </div>
              ) : (
                <div className="px-6 py-3 border-t border-zinc-800 bg-[#111111] flex items-center gap-2 text-zinc-500 text-sm">
                  <XCircle size={14} />
                  Ticket fermé — rouvrez-le pour répondre
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </AdminShell>
  );
}
