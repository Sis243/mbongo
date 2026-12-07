'use client';

import { useEffect, useState } from 'react';
import { Bell, Plus, X, Send } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { apiGet, apiPost } from '@/lib/api';

type Notification = {
  id: string;
  title: string;
  body: string;
  channel: string;
  audience: string;
  status: string;
  userId?: string | null;
  sentAt?: string | null;
  scheduledAt?: string | null;
  createdAt?: string;
};

type Stats = {
  total: number;
  push: number;
  email: number;
  sms: number;
  inApp: number;
  sent: number;
  failed: number;
};

function channelTone(channel: string): 'green' | 'blue' | 'orange' | 'slate' {
  if (channel === 'PUSH') return 'green';
  if (channel === 'EMAIL') return 'blue';
  if (channel === 'SMS') return 'orange';
  return 'slate';
}

function statusTone(status: string): 'green' | 'red' | 'orange' | 'slate' {
  if (status === 'SENT') return 'green';
  if (status === 'FAILED') return 'red';
  if (status === 'QUEUED') return 'orange';
  return 'slate';
}

function statusLabel(s: string) {
  const m: Record<string, string> = { SENT: 'Envoyée', QUEUED: 'En attente', FAILED: 'Échouée' };
  return m[s] ?? s;
}

function channelLabel(c: string) {
  const m: Record<string, string> = { PUSH: 'Push', EMAIL: 'Email', SMS: 'SMS', IN_APP: 'In-App' };
  return m[c] ?? c;
}

function audienceLabel(a: string) {
  const m: Record<string, string> = { ALL_USERS: 'Tous', SINGLE_USER: 'Individuel', BACKOFFICE: 'Admin' };
  return m[a] ?? a;
}

const CHANNELS = ['PUSH', 'EMAIL', 'SMS', 'IN_APP'];
const AUDIENCES = ['ALL_USERS', 'SINGLE_USER', 'BACKOFFICE'];

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [stats, setStats] = useState<Stats>({ total: 0, push: 0, email: 0, sms: 0, inApp: 0, sent: 0, failed: 0 });
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ title: '', message: '', channel: 'PUSH', audience: 'ALL_USERS', userId: '' });
  const [saving, setSaving] = useState(false);

  const load = () => {
    apiGet('/backoffice/notifications')
      .then((res: { stats?: Stats; notifications?: Notification[] }) => {
        setNotifications(res.notifications ?? []);
        setStats(res.stats ?? { total: 0, push: 0, email: 0, sms: 0, inApp: 0, sent: 0, failed: 0 });
      })
      .catch(() => {});
  };

  useEffect(() => { load(); }, []);

  const handleSend = async () => {
    if (!form.title || !form.message) return;
    setSaving(true);
    try {
      await apiPost('/backoffice/notifications', {
        title: form.title,
        message: form.message,
        channel: form.channel,
        audience: form.audience,
        userId: form.audience === 'SINGLE_USER' ? form.userId : undefined,
      });
      setShowModal(false);
      setForm({ title: '', message: '', channel: 'PUSH', audience: 'ALL_USERS', userId: '' });
      load();
    } catch { /* ignore */ } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell title="Notifications" breadcrumb="Notifications">
      <div className="space-y-5">
        {/* Stats */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            ['Push', stats.push],
            ['Email', stats.email],
            ['SMS', stats.sms],
            ['In-App', stats.inApp],
          ].map(([label, val]) => (
            <div key={label as string} className="rounded-xl border bg-card p-4 space-y-1">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="text-xl font-bold">{val}</p>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex items-center gap-3">
          <p className="text-sm text-muted-foreground">{stats.total} notification(s) · {stats.sent} envoyées · {stats.failed} échouées</p>
          <Button size="sm" className="ml-auto gap-1" onClick={() => setShowModal(true)}>
            <Plus className="h-4 w-4" /> Envoyer
          </Button>
        </div>

        {/* Table */}
        <div className="rounded-xl border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/40">
              <tr>
                {['Titre', 'Canal', 'Audience', 'Statut', 'Date'].map((h) => (
                  <th key={h} className="px-4 py-2 text-left font-medium text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y">
              {notifications.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    Aucune notification envoyée
                  </td>
                </tr>
              ) : (
                notifications.map((n) => (
                  <tr key={n.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Bell className="h-4 w-4 text-muted-foreground shrink-0" />
                        <div>
                          <p className="font-medium">{n.title}</p>
                          <p className="text-xs text-muted-foreground truncate max-w-xs">{n.body}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={channelTone(n.channel)}>{channelLabel(n.channel)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">{audienceLabel(n.audience)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={statusTone(n.status)}>{statusLabel(n.status)}</Badge>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground text-xs">
                      {n.sentAt ? new Date(n.sentAt).toLocaleString('fr-CD') : n.scheduledAt ? `Planifié: ${new Date(n.scheduledAt).toLocaleDateString('fr-CD')}` : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Send modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-background rounded-2xl shadow-xl p-6 w-full max-w-md space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Envoyer une notification</h2>
              <button onClick={() => setShowModal(false)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Titre *</label>
                <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="Ex: Mise à jour disponible" />
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Message *</label>
                <textarea
                  className="w-full rounded-md border bg-background px-3 py-2 text-sm resize-none"
                  rows={3}
                  value={form.message}
                  onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                  placeholder="Contenu de la notification..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Canal</label>
                  <select
                    className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                    value={form.channel}
                    onChange={(e) => setForm((f) => ({ ...f, channel: e.target.value }))}
                  >
                    {CHANNELS.map((c) => <option key={c} value={c}>{channelLabel(c)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Audience</label>
                  <select
                    className="w-full h-9 rounded-md border bg-background px-3 text-sm"
                    value={form.audience}
                    onChange={(e) => setForm((f) => ({ ...f, audience: e.target.value }))}
                  >
                    {AUDIENCES.map((a) => <option key={a} value={a}>{audienceLabel(a)}</option>)}
                  </select>
                </div>
              </div>
              {form.audience === 'SINGLE_USER' && (
                <div>
                  <label className="text-xs font-medium text-muted-foreground">User ID *</label>
                  <Input value={form.userId} onChange={(e) => setForm((f) => ({ ...f, userId: e.target.value }))} placeholder="UUID de l'utilisateur" />
                </div>
              )}
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="ghost" size="sm" onClick={() => setShowModal(false)}>Annuler</Button>
              <Button size="sm" onClick={handleSend} disabled={saving || !form.title || !form.message} className="gap-1">
                <Send className="h-3.5 w-3.5" />
                {saving ? 'Envoi…' : 'Envoyer'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
