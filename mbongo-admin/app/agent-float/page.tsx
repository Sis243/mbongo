'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle, RefreshCw, TrendingDown } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { apiGet, apiPost } from '@/lib/api';

type AgentFloat = {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  location: string | null;
  status: string;
  commissionBalance: number;
  dailyCashInLimit: number | null;
  dailyCashOutLimit: number | null;
  totalTransactions: number;
  alert: boolean;
};

type FloatData = {
  threshold: number;
  totalAgents: number;
  lowBalanceCount: number;
  agents: AgentFloat[];
};

function fmt(v: number) {
  return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v) + ' CDF';
}

export default function AgentFloatPage() {
  const [data, setData] = useState<FloatData | null>(null);
  const [loading, setLoading] = useState(true);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    apiGet('/backoffice/agents/float-status')
      .then(setData)
      .catch(() => setMsg('Erreur chargement'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const settle = async (agentId: string) => {
    setPayingId(agentId);
    setMsg('');
    try {
      await apiPost(`/backoffice/agents/${agentId}/commission-payout`, { reason: 'Versement manuel admin' });
      setMsg('Versement effectué.');
      load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Erreur versement');
    } finally {
      setPayingId(null);
    }
  };

  const agents = data?.agents ?? [];
  const alertAgents = agents.filter((a) => a.alert);

  return (
    <AdminShell title="Float agents" breadcrumb="Services / Float agents">
      <div className="space-y-5">
        {msg && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 px-4 py-2 text-sm text-amber-700 dark:text-amber-300">
            {msg}
          </div>
        )}

        {/* KPI */}
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { label: 'Total agents', value: data?.totalAgents ?? 0, icon: <CheckCircle size={18} className="text-green-500" /> },
            { label: 'Solde bas', value: data?.lowBalanceCount ?? 0, icon: <AlertTriangle size={18} className="text-orange-500" /> },
            { label: 'Seuil alerte', value: fmt(data?.threshold ?? 50000), icon: <TrendingDown size={18} className="text-amber-500" /> },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-xl border border-border bg-card px-4 py-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">{kpi.label}</p>
                {kpi.icon}
              </div>
              <p className="mt-1 text-xl font-black">{kpi.value}</p>
            </div>
          ))}
        </div>

        {alertAgents.length > 0 && (
          <div className="rounded-xl border border-orange-200 bg-orange-50 dark:bg-orange-950/20 p-4">
            <div className="flex items-center gap-2 mb-3">
              <AlertTriangle size={15} className="text-orange-500" />
              <span className="text-sm font-bold text-orange-700 dark:text-orange-300">
                {alertAgents.length} agent(s) sous le seuil — versement recommandé
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {alertAgents.map((a) => (
                <span key={a.id} className="rounded-full bg-orange-100 dark:bg-orange-900/40 border border-orange-200 px-3 py-1 text-xs font-bold text-orange-700 dark:text-orange-300">
                  {a.name} — {fmt(a.commissionBalance)}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Table */}
        <div className="rounded-xl border border-border overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-semibold">Agents ({agents.length})</span>
            <button
              type="button"
              onClick={load}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
          {loading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Chargement…</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[800px]">
                <thead>
                  <tr className="border-b bg-muted/20">
                    {['Code', 'Nom', 'Téléphone', 'Zone', 'Commission', 'Transactions', 'Statut', 'Action'].map((h) => (
                      <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {agents.map((a) => (
                    <tr key={a.id} className={`hover:bg-muted/20 ${a.alert ? 'bg-orange-50/40 dark:bg-orange-950/10' : ''}`}>
                      <td className="px-4 py-2.5 font-mono text-xs font-bold">{a.code}</td>
                      <td className="px-4 py-2.5 font-medium">{a.name}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{a.phone ?? '—'}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{a.location ?? '—'}</td>
                      <td className="px-4 py-2.5">
                        <span className={`font-bold ${a.alert ? 'text-orange-600' : 'text-green-600'}`}>
                          {fmt(a.commissionBalance)}
                        </span>
                        {a.alert && <AlertTriangle size={12} className="inline ml-1 text-orange-500" />}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">{a.totalTransactions}</td>
                      <td className="px-4 py-2.5">
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${a.status === 'ACTIVE' ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'}`}>
                          {a.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        {a.commissionBalance > 0 && (
                          <button
                            type="button"
                            disabled={payingId === a.id}
                            onClick={() => settle(a.id)}
                            className="rounded-md bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground hover:opacity-80 disabled:opacity-50"
                          >
                            {payingId === a.id ? '…' : 'Verser'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
