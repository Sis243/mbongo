'use client';

import { useEffect, useMemo, useState } from 'react';
import { apiGet, apiPatch, apiPost } from '@/lib/api';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';

type AgentCashOperation = {
  id: string;
  reference?: string | null;
  type: 'CASH_IN' | 'CASH_OUT';
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'REVERSED';
  amount: number;
  agentCommission: number;
  agentId?: string | null;
  agentName: string;
  channel: string;
  createdAt: string;
  user?: {
    name?: string | null;
    phone?: string | null;
  };
};

type AgentSummary = {
  id?: string | null;
  code?: string | null;
  name: string;
  phone?: string | null;
  location?: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'LEGACY';
  dailyCashInLimit?: number | null;
  dailyCashOutLimit?: number | null;
  commissionBalance: number;
  commissionEarned: number;
  commissionPayouts?: Array<{
    id: string;
    amount: number;
    reference?: string | null;
    createdAt: string;
  }>;
  operations: number;
  cashIn: number;
  cashOut: number;
  pending: number;
  failed: number;
  lastOperationAt?: string | null;
};

type AgentsResponse = {
  summary: {
    activeAgents: number;
    registeredAgents: number;
    operations: number;
    cashIn: number;
    cashOut: number;
    commissionEarned: number;
    commissionBalance: number;
    pending: number;
  };
  agents: AgentSummary[];
  operations: AgentCashOperation[];
};

const emptyResponse: AgentsResponse = {
  summary: {
    activeAgents: 0,
    registeredAgents: 0,
    operations: 0,
    cashIn: 0,
    cashOut: 0,
    commissionEarned: 0,
    commissionBalance: 0,
    pending: 0,
  },
  agents: [],
  operations: [],
};

function formatMoney(value?: number | null) {
  return `${new Intl.NumberFormat('fr-FR', {
    maximumFractionDigits: Number(value ?? 0) % 1 === 0 ? 0 : 2,
  }).format(Number(value ?? 0))} CDF`;
}

function formatDate(value?: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleString('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function agentStatusLabel(status: string) {
  if (status === 'ACTIVE') return 'Actif';
  if (status === 'SUSPENDED') return 'Suspendu';
  if (status === 'LEGACY') return 'Héritage';
  return status;
}

function operationStatusLabel(status: string) {
  const m: Record<string, string> = { SUCCESS: 'Succès', PENDING: 'En attente', FAILED: 'Échec', REVERSED: 'Renversé' };
  return m[status] ?? status;
}

function statusTone(status: AgentCashOperation['status']): 'green' | 'orange' | 'red' | 'blue' {
  if (status === 'SUCCESS') return 'green';
  if (status === 'PENDING') return 'orange';
  if (status === 'FAILED' || status === 'REVERSED') return 'red';
  return 'blue';
}

export default function AgentsPage() {
  const [data, setData] = useState<AgentsResponse>(emptyResponse);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState<'api' | 'local'>('local');
  const [message, setMessage] = useState('');
  const [actionId, setActionId] = useState<string | null>(null);
  const [payoutReference, setPayoutReference] = useState('');
  const [agentForm, setAgentForm] = useState({
    code: '',
    name: '',
    phone: '',
    location: '',
    dailyCashInLimit: '5000000',
    dailyCashOutLimit: '5000000',
  });

  function loadAgents() {
    setLoading(true);
    return apiGet('/backoffice/agents')
      .then((response: AgentsResponse) => {
        setData(response);
        setSource('api');
      })
      .catch(() => {
        setData(emptyResponse);
        setSource('local');
      })
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    loadAgents();
  }, []);

  const filteredAgents = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return data.agents;

    return data.agents.filter((agent) =>
      [agent.name, agent.code, agent.phone, agent.location, agent.status]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalized)),
    );
  }, [data.agents, query]);

  const filteredOperations = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return data.operations;

    return data.operations.filter((operation) =>
      [
        operation.reference,
        operation.agentName,
        operation.channel,
        operation.status,
        operation.type,
        operation.user?.name,
        operation.user?.phone,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalized)),
    );
  }, [data.operations, query]);

  const stats = [
    ['Agents actifs', data.summary.activeAgents.toString()],
    ['Agents créés', data.summary.registeredAgents.toString()],
    ['Commissions', formatMoney(data.summary.commissionBalance)],
    ['À payer', formatMoney(data.summary.commissionEarned)],
  ];

  const latestPayouts = useMemo(
    () =>
      data.agents
        .flatMap((agent) =>
          (agent.commissionPayouts ?? []).map((payout) => ({
            ...payout,
            agentName: agent.name,
            agentCode: agent.code,
          })),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 12),
    [data.agents],
  );

  async function createAgent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');

    try {
      const created = await apiPost('/backoffice/agents', {
        name: agentForm.name,
        phone: agentForm.phone || undefined,
        location: agentForm.location || undefined,
        dailyCashInLimit: Number(agentForm.dailyCashInLimit || 0),
        dailyCashOutLimit: Number(agentForm.dailyCashOutLimit || 0),
      });
      setAgentForm({
        code: '',
        name: '',
        phone: '',
        location: '',
        dailyCashInLimit: '5000000',
        dailyCashOutLimit: '5000000',
      });
      setMessage(`Agent créé. Code attribué : ${created.code}.`);
      await loadAgents();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Creation agent impossible');
    }
  }

  async function toggleAgent(agent: AgentSummary) {
    if (!agent.id) return;

    setActionId(agent.id);
    setMessage('');

    try {
      await apiPatch(`/backoffice/agents/${agent.id}/status`, {
        status: agent.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
      });
      setMessage(agent.status === 'ACTIVE' ? 'Agent suspendu.' : 'Agent réactivé.');
      await loadAgents();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action impossible');
    } finally {
      setActionId(null);
    }
  }

  async function settleCommission(agent: AgentSummary) {
    if (!agent.id || agent.commissionBalance <= 0) return;

    setActionId(agent.id);
    setMessage('');

    try {
      await apiPost(`/backoffice/agents/${agent.id}/commission-payout`, {
        reference: payoutReference || undefined,
        note: 'Règlement commission depuis le backoffice',
      });
      setPayoutReference('');
      setMessage('Commission agent marquée comme payée.');
      await loadAgents();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Paiement commission impossible');
    } finally {
      setActionId(null);
    }
  }

  return (
    <AdminShell title="Agents" breadcrumb="Agents">
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-2xl font-black">Agents cash-in / cash-out</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#5B6C83]">
                Suivi des agents cash, plafonds journaliers et opérations guichet rattachées aux transactions.
              </p>
              <p className="mt-3 text-xs font-black uppercase text-[#7C8CA3]">
                Source: {source === 'api' ? 'API backoffice' : 'données locales de secours'}
              </p>
              {message && <p className="mt-3 text-sm font-black text-[#111111]">{message}</p>}
            </div>
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 text-[#7C8CA3] xl:w-[430px]">
              <span className="text-lg">Q</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="w-full bg-transparent outline-none placeholder:text-[#9CA3AF]"
                placeholder="Rechercher un agent, client ou statut"
              />
            </label>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {stats.map(([label, value]) => (
            <article key={label} className="rounded-2xl border border-[#D8D8DC] bg-white p-5 shadow-sm shadow-slate-200/80">
              <p className="text-sm font-black uppercase text-[#111111]">{label}</p>
              <p className="mt-3 text-3xl font-black text-[#111111]">{value}</p>
            </article>
          ))}
        </section>

        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <h2 className="text-xl font-black">Créer un agent</h2>
          <form onSubmit={createAgent} className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-6">
            <input
              value="Code attribué automatiquement"
              className="h-12 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 font-semibold outline-none"
              aria-label="Code agent automatique"
              readOnly
            />
            <input
              value={agentForm.name}
              onChange={(event) => setAgentForm((current) => ({ ...current, name: event.target.value }))}
              className="h-12 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 font-semibold outline-none lg:col-span-2"
              placeholder="Nom agent"
              required
            />
            <input
              value={agentForm.phone}
              onChange={(event) => setAgentForm((current) => ({ ...current, phone: event.target.value }))}
              className="h-12 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 font-semibold outline-none"
              placeholder="Téléphone"
            />
            <input
              value={agentForm.location}
              onChange={(event) => setAgentForm((current) => ({ ...current, location: event.target.value }))}
              className="h-12 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 font-semibold outline-none"
              placeholder="Localisation"
            />
            <button className="h-12 rounded-xl bg-[#111111] px-5 font-black text-white">Créer</button>
          </form>
        </section>

        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-xl font-black">Règlement commissions</h2>
              <p className="mt-2 text-sm font-semibold text-[#5B6C83]">
                La référence saisie sera appliquée au prochain paiement de commission.
              </p>
            </div>
            <input
              value={payoutReference}
              onChange={(event) => setPayoutReference(event.target.value)}
              className="h-12 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 font-semibold outline-none xl:w-[360px]"
              placeholder="Reference paiement"
            />
          </div>
        </section>

        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="text-xl font-black">Performance agents</h2>
            <Pill tone="orange">{data.summary.pending} en attente</Pill>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1160px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#D8D8DC] text-sm font-black uppercase text-[#111111]">
                  <th className="py-4">Agent</th>
                  <th>Code</th>
                  <th>Operations</th>
                  <th>Cash-in</th>
                  <th>Cash-out</th>
                  <th>Commission</th>
                  <th>Statut</th>
                  <th>Derniere activite</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredAgents.map((agent, index) => (
                  <tr key={agent.id ?? agent.name} className={`border-b border-[#E7EEF8] ${index % 2 ? 'bg-[#F5F5F7]' : 'bg-white'}`}>
                    <td className="py-5">
                      <p className="font-black text-[#111111]">{agent.name}</p>
                      <p className="mt-1 text-xs font-semibold text-[#7C8CA3]">{agent.location ?? '-'}</p>
                    </td>
                    <td className="font-semibold text-[#5B6C83]">{agent.code ?? '-'}</td>
                    <td className="font-semibold text-[#5B6C83]">{agent.operations}</td>
                    <td className="font-black text-emerald-700">{formatMoney(agent.cashIn)}</td>
                    <td className="font-black text-[#111111]">{formatMoney(agent.cashOut)}</td>
                    <td className="font-black text-[#F0B90B]">{formatMoney(agent.commissionBalance)}</td>
                    <td>
                      <Pill tone={agent.status === 'ACTIVE' ? 'green' : agent.status === 'SUSPENDED' ? 'red' : 'blue'}>
                        {agentStatusLabel(agent.status)}
                      </Pill>
                    </td>
                    <td className="font-semibold text-[#5B6C83]">{formatDate(agent.lastOperationAt)}</td>
                    <td className="text-right">
                      {agent.id ? (
                        <div className="flex justify-end gap-2">
                          <button
                            disabled={actionId === agent.id || agent.commissionBalance <= 0}
                            onClick={() => settleCommission(agent)}
                            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 font-black text-emerald-700 disabled:cursor-not-allowed disabled:text-[#9CA3AF]"
                          >
                            Payée
                          </button>
                          <button
                            disabled={actionId === agent.id}
                            onClick={() => toggleAgent(agent)}
                            className={`rounded-xl px-4 py-2 font-black text-white disabled:opacity-60 ${
                              agent.status === 'ACTIVE' ? 'bg-red-600' : 'bg-[#111111]'
                            }`}
                          >
                            {agent.status === 'ACTIVE' ? 'Suspendre' : 'Réactiver'}
                          </button>
                        </div>
                      ) : (
                        <Pill tone="blue">Historique</Pill>
                      )}
                    </td>
                  </tr>
                ))}

                {!loading && !filteredAgents.length && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center font-semibold text-[#5B6C83]">
                      Aucun agent cash à afficher.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <h2 className="mb-5 text-xl font-black">Dernières opérations cash</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#D8D8DC] text-sm font-black uppercase text-[#111111]">
                  <th className="py-4">Reference</th>
                  <th>Agent</th>
                  <th>Client</th>
                  <th>Operation</th>
                  <th>Montant</th>
                  <th>Commission</th>
                  <th>Date</th>
                  <th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {filteredOperations.map((operation, index) => (
                  <tr key={operation.id} className={`border-b border-[#E7EEF8] ${index % 2 ? 'bg-[#F5F5F7]' : 'bg-white'}`}>
                    <td className="py-5 font-bold text-[#5B6C83]">
                      {operation.reference ?? operation.id.slice(0, 8).toUpperCase()}
                    </td>
                    <td className="font-black text-[#111111]">{operation.agentName}</td>
                    <td className="font-semibold text-[#5B6C83]">
                      {operation.user?.name ?? '-'} - {operation.user?.phone ?? '-'}
                    </td>
                    <td className="font-black text-[#111111]">{operation.type}</td>
                    <td className="font-black text-[#111111]">{formatMoney(operation.amount)}</td>
                    <td className="font-black text-[#F0B90B]">{formatMoney(operation.agentCommission)}</td>
                    <td className="font-semibold text-[#5B6C83]">{formatDate(operation.createdAt)}</td>
                    <td>
                      <Pill tone={statusTone(operation.status)}>{operationStatusLabel(operation.status)}</Pill>
                    </td>
                  </tr>
                ))}

                {!loading && !filteredOperations.length && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center font-semibold text-[#5B6C83]">
                      Aucune opération cash à afficher.
                    </td>
                  </tr>
                )}

                {loading && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center font-semibold text-[#5B6C83]">
                      Chargement des agents...
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <h2 className="mb-5 text-xl font-black">Derniers paiements de commissions</h2>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#D8D8DC] text-sm font-black uppercase text-[#111111]">
                  <th className="py-4">Date</th>
                  <th>Agent</th>
                  <th>Reference</th>
                  <th>Montant</th>
                </tr>
              </thead>
              <tbody>
                {latestPayouts.map((payout) => (
                  <tr key={payout.id} className="border-b border-[#E7EEF8]">
                    <td className="py-4 font-semibold text-[#5B6C83]">{formatDate(payout.createdAt)}</td>
                    <td>
                      <p className="font-black text-[#111111]">{payout.agentName}</p>
                      <p className="mt-1 text-xs font-semibold text-[#7C8CA3]">{payout.agentCode ?? '-'}</p>
                    </td>
                    <td className="font-semibold text-[#5B6C83]">{payout.reference ?? '-'}</td>
                    <td className="font-black text-[#F0B90B]">{formatMoney(payout.amount)}</td>
                  </tr>
                ))}

                {!latestPayouts.length && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center font-semibold text-[#5B6C83]">
                      Aucun paiement de commission à afficher.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
