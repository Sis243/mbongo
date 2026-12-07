'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, RefreshCw, Users, Wallet, Store, ShieldCheck, ArrowRight } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';
import { formatMoney } from '@/lib/money';
import { apiGet } from '@/lib/api';

type Metric = { id: string; label: string; value: number | string };

type DashboardData = {
  metrics?: Metric[];
  weeklyActivity?: number[];
  summary?: {
    totalUsers?: number;
    totalBalance?: number;
    totalBalanceCDF?: number | null;
    totalBalanceUSD?: number | null;
    cardsBalance?: number;
    virtualCards?: number;
    blockedCards?: number;
    enabledChannels?: number;
    liveChannels?: number;
  };
  channels?: Array<{
    id: string;
    name: string;
    category?: string;
    mode: string;
    health: string;
    enabled?: boolean;
    webhookUrl?: string;
  }>;
  merchant?: {
    merchants?: Array<{ id: string; name: string; category: string; location: string; status: string; terminals: number; dailyVolume: number }>;
    receipts?: Array<{ id: string; merchant: string; method: string; amount: number; currency: string; status: string; createdAt?: string; location?: string }>;
    summary?: { merchants?: number; terminals?: number; receipts?: number; roles?: number };
  };
};

type AgentsSummary = {
  activeAgents?: number;
  registeredAgents?: number;
  commissionBalance?: number;
  cashIn?: number;
  cashOut?: number;
};


const fmt = (value: number, currency = 'CDF') => `${new Intl.NumberFormat('fr-CD', { maximumFractionDigits: 2 }).format(value)} ${currency}`;
const number = (value: number) => new Intl.NumberFormat('fr-CD').format(value);
function statusTone(status: string): 'green' | 'orange' | 'red' {
  if (['SUCCESS', 'ACTIVE', 'HEALTHY'].includes(status.toUpperCase())) return 'green';
  if (['FAILED', 'BLOCKED', 'ERROR'].includes(status.toUpperCase())) return 'red';
  return 'orange';
}
const shortcuts = [
  { href: '/users', label: 'Utilisateurs', icon: Users },
  { href: '/kyc', label: 'Dossiers KYC', icon: ShieldCheck },
  { href: '/deposits', label: 'Dépôts', icon: ArrowDownLeft },
  { href: '/withdrawals', label: 'Retraits', icon: ArrowUpRight },
];

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [agents, setAgents] = useState<AgentsSummary | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const load = useCallback(async () => {
    setBusy(true); setError('');
    try {
      const [dashboard, agentResult] = await Promise.allSettled([apiGet('/backoffice/dashboard'), apiGet('/backoffice/agents')]);
      if (dashboard.status === 'rejected') throw dashboard.reason;
      setData(dashboard.value as DashboardData);
      setAgents(agentResult.status === 'fulfilled' ? agentResult.value.summary ?? null : null);
      if (agentResult.status === 'rejected') setError('Le suivi des agents est indisponible. Les autres données ont été actualisées.');
      setUpdatedAt(new Date());
    } catch (e) { setError(e instanceof Error ? e.message : 'Les données ne sont pas disponibles. Réessayez.'); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const summary = data?.summary;
  const receipts = data?.merchant?.receipts ?? [];
  const channels = data?.channels ?? [];
  const activity = data?.weeklyActivity ?? [];
  const max = Math.max(...activity, 1);
  const today = new Intl.DateTimeFormat('fr-CD', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Kinshasa' }).format(new Date());
  const stats = [
    { label: 'Avoirs utilisateurs · CDF', value: formatMoney(summary?.totalBalanceCDF ?? summary?.totalBalance, 'CDF'), detail: 'Soldes réellement détenus · CDF', icon: Wallet },
    { label: 'Avoirs utilisateurs · USD', value: formatMoney(summary?.totalBalanceUSD, 'USD'), detail: 'Soldes réellement détenus · USD', icon: Wallet },
    { label: 'Utilisateurs inscrits', value: summary?.totalUsers == null ? '—' : number(summary.totalUsers), detail: 'Comptes enregistrés', icon: Users },
    { label: 'Marchands', value: data?.merchant?.summary?.merchants == null ? '—' : number(data.merchant.summary.merchants), detail: `${data?.merchant?.summary?.terminals ?? '—'} terminaux enregistrés`, icon: Store },
    { label: 'Agents actifs', value: agents?.activeAgents == null ? '—' : number(agents.activeAgents), detail: `${agents?.registeredAgents ?? '—'} agents enregistrés`, icon: Users },
  ];
  return (
    <AdminShell title="Vue d’ensemble" breadcrumb="Pilotage / Tableau de bord">
      <div className="mx-auto max-w-[1440px] space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-xs text-muted-foreground">{today}</p><h2 className="mt-1 text-2xl font-semibold tracking-tight">Suivi des opérations</h2><p className="mt-1 text-sm text-muted-foreground">Les comptes, les flux et les points de service MBONGO.</p></div>
          <div className="flex items-center gap-3"><span className="text-xs text-muted-foreground">{updatedAt ? `Actualisé à ${updatedAt.toLocaleTimeString('fr-CD', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kinshasa' })}` : 'En attente de données'}</span><button type="button" onClick={() => void load()} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium disabled:opacity-50"><RefreshCw size={14} className={busy ? 'animate-spin' : ''} />Actualiser</button></div>
        </div>
        {error && <div role="alert" className="rounded-md border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">{error}{data && ' Les dernières données disponibles restent affichées.'}</div>}
        {busy && !data ? <div role="status" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{stats.map(stat => <div key={stat.label} className="h-32 animate-pulse rounded-lg border border-border bg-card p-5"><p className="text-sm text-muted-foreground">{stat.label}</p><div className="mt-4 h-7 w-24 rounded bg-muted" /></div>)}</div> : data ? <section aria-label="Indicateurs" className="grid overflow-hidden rounded-lg border border-border bg-card sm:grid-cols-2 xl:grid-cols-6">{stats.map((stat, index) => <article key={stat.label} className={`min-w-0 border-b border-border p-5 last:border-0 sm:border-r ${index < 2 ? "xl:col-span-3" : "xl:col-span-2 xl:border-b-0"}`}><div className="flex justify-between gap-3 text-muted-foreground"><h3 className="text-sm font-medium">{stat.label}</h3><stat.icon size={17} strokeWidth={1.6} /></div><p className="mt-3 break-words text-2xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere]">{stat.value}</p><p className="mt-1 text-xs text-muted-foreground">{stat.detail}</p></article>)}</section> : <div className="rounded-lg border border-border bg-card p-8 text-sm text-muted-foreground">Le tableau de bord est indisponible. Utilisez « Actualiser » pour réessayer.</div>}
        <nav aria-label="Actions fréquentes" className="flex flex-wrap gap-2">{shortcuts.map(item => <Link key={item.href} href={item.href} className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2.5 text-sm font-medium transition-colors hover:border-primary hover:text-primary"><item.icon size={16} strokeWidth={1.7} />{item.label}<ArrowRight size={13} className="ml-2 text-muted-foreground" /></Link>)}</nav>
        {data && <>
          <section className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
            <article className="rounded-lg border border-border bg-card p-5">
              <div className="flex justify-between gap-3"><div><h3 className="font-semibold">Activité des opérations</h3><p className="mt-1 text-xs text-muted-foreground">Répartition hebdomadaire fournie par la plateforme</p></div><Link href="/analytics" className="text-xs font-medium text-primary">Analyser <span aria-hidden="true">↗</span></Link></div>
              {activity.some(v => v > 0) ? <div role="img" aria-label={activity.map((v, i) => `Semaine ${i + 1} : ${v}`).join(', ')} className="mt-6 flex h-40 items-end gap-3 border-b border-border">{activity.map((v, i) => <div key={i} className="flex flex-1 flex-col items-center justify-end gap-2"><span className="text-[10px] tabular-nums text-muted-foreground">{number(v)}</span><div className="w-full max-w-12 rounded-t-sm bg-primary/80" style={{ height: `${v / max * 100}px` }} /><span className="pb-2 text-[10px] text-muted-foreground">S{i + 1}</span></div>)}</div> : <div className="mt-5 grid h-40 place-items-center border-y border-dashed border-border text-sm text-muted-foreground">Aucune activité sur cette période.</div>}
            </article>
            <article className="rounded-lg border border-border bg-card p-5"><div className="flex justify-between gap-3"><h3 className="font-semibold">Canaux de paiement</h3><Link href="/system-settings" className="text-xs font-medium text-primary">Gérer ↗</Link></div><p className="mt-1 text-xs text-muted-foreground">État déclaré des connexions configurées</p><div className="mt-4 divide-y divide-border">{channels.slice(0, 5).map(channel => <div key={channel.id} className="flex items-center justify-between gap-3 py-3"><div><p className="text-sm font-medium">{channel.name}</p><p className="text-xs text-muted-foreground">{channel.mode === 'live' ? 'Production' : channel.mode}</p></div><Pill tone={channel.enabled ? statusTone(channel.health) : 'orange'}>{channel.enabled ? channel.health : 'Désactivé'}</Pill></div>)}{!channels.length && <p className="py-8 text-sm text-muted-foreground">Aucun canal configuré.</p>}</div></article>
          </section>
          <section className="overflow-hidden rounded-lg border border-border bg-card"><div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4"><div><h3 className="font-semibold">Encaissements marchands récents</h3><p className="mt-1 text-xs text-muted-foreground">Montants affichés dans leur devise d’origine</p></div><Link href="/merchants" className="text-sm font-medium text-primary">Voir les marchands ↗</Link></div><div className="overflow-x-auto"><table className="w-full min-w-[650px] text-sm"><thead className="bg-muted/50"><tr>{['Référence', 'Marchand', 'Montant', 'Méthode', 'Statut', 'Date'].map(label => <th scope="col" key={label} className={`px-5 py-3 font-medium text-muted-foreground ${label === 'Montant' ? 'text-right' : 'text-left'}`}>{label}</th>)}</tr></thead><tbody className="divide-y divide-border">{receipts.slice(0, 6).map(receipt => <tr key={receipt.id} className="hover:bg-muted/30"><td className="px-5 py-3.5 font-mono text-xs text-muted-foreground">{receipt.id.slice(0, 8).toUpperCase()}</td><td className="px-5 py-3.5 font-medium">{receipt.merchant}</td><td className="px-5 py-3.5 text-right font-medium tabular-nums">{fmt(receipt.amount, receipt.currency)}</td><td className="px-5 py-3.5 text-muted-foreground">{receipt.method}</td><td className="px-5 py-3.5"><Pill tone={statusTone(receipt.status)}>{receipt.status}</Pill></td><td className="px-5 py-3.5 text-xs text-muted-foreground">{receipt.createdAt ? new Date(receipt.createdAt).toLocaleDateString('fr-CD', { timeZone: 'Africa/Kinshasa' }) : '—'}</td></tr>)}{!receipts.length && <tr><td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">Aucun encaissement récent.</td></tr>}</tbody></table></div></section>
        </>}
        <footer className="flex justify-between border-t border-border pt-4 text-xs text-muted-foreground"><span>MBONGO · Administration</span><span>Kinshasa, RDC</span></footer>
      </div>
    </AdminShell>
  );
}
