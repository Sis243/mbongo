'use client';

import { useState } from 'react';
import { Share2, Search, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { useAppSetting } from '@/lib/use-app-setting';

type Ticket = {
  id: string; merchant: string; subject: string; status: 'ouvert' | 'en_cours' | 'résolu';
  priority: 'haute' | 'normale' | 'basse'; date: string;
};

const DEFAULT: Ticket[] = [
  { id: 'MC-001', merchant: 'Shop Mapendo', subject: 'Commission non reçue depuis 3 jours', status: 'ouvert', priority: 'haute', date: '2026-05-20' },
  { id: 'MC-002', merchant: 'Boutique Elysée', subject: 'Problème QR code de paiement', status: 'en_cours', priority: 'normale', date: '2026-05-19' },
  { id: 'MC-003', merchant: 'Kiosque Liberté', subject: 'Demande augmentation limite journalière', status: 'résolu', priority: 'basse', date: '2026-05-18' },
  { id: 'MC-004', merchant: 'Restaurant Mama', subject: 'Paiement client annulé mais déjà traité', status: 'ouvert', priority: 'haute', date: '2026-05-20' },
];

const PRIORITY_TONE: Record<string, 'red' | 'blue' | 'slate'> = { haute: 'red', normale: 'blue', basse: 'slate' };
const STATUSES: Ticket['status'][] = ['ouvert', 'en_cours', 'résolu'];

export default function MerchantCarePage() {
  const { data: tickets, setData, loading, save, saveLabel, error } = useAppSetting<Ticket[]>('merchant_tickets', DEFAULT);
  const [query, setQuery] = useState('');

  const filtered = tickets.filter((t) =>
    t.merchant.toLowerCase().includes(query.toLowerCase()) || t.subject.toLowerCase().includes(query.toLowerCase()),
  );

  const updateStatus = (id: string, status: Ticket['status']) =>
    setData((prev) => prev.map((t) => t.id === id ? { ...t, status } : t));

  return (
    <AdminShell title="Support marchands" breadcrumb="Services / Support marchands">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Rechercher marchand ou sujet..." value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
          </div>
          <div className="flex gap-2 flex-1">
            <Badge tone="red">{tickets.filter((t) => t.status === 'ouvert').length} ouverts</Badge>
            <Badge tone="orange">{tickets.filter((t) => t.status === 'en_cours').length} en cours</Badge>
            <Badge tone="green">{tickets.filter((t) => t.status === 'résolu').length} résolus</Badge>
          </div>
          <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
            <Save className="h-4 w-4" /> {saveLabel}
          </Button>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Share2 className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Tickets marchands ({filtered.length})</span>
          </div>
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Chargement...</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/20">
                  {['ID', 'Marchand', 'Sujet', 'Statut', 'Priorité', 'Date'].map((h) => (
                    <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {filtered.map((t) => (
                  <tr key={t.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-muted-foreground">{t.id}</td>
                    <td className="px-4 py-3 font-medium">{t.merchant}</td>
                    <td className="px-4 py-3 text-sm text-muted-foreground max-w-xs truncate">{t.subject}</td>
                    <td className="px-4 py-3">
                      <select
                        value={t.status}
                        onChange={(e) => updateStatus(t.id, e.target.value as Ticket['status'])}
                        className="h-7 rounded-md border border-border bg-background px-2 text-xs"
                      >
                        {STATUSES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-3"><Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge></td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{t.date}</td>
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
