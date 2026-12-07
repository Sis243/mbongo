'use client';

import { useEffect, useMemo, useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';
import { apiGet, apiPatch, apiPost } from '@/lib/api';

type UserOption = {
  id: string;
  name: string;
  phone: string;
};

type TransactionOption = {
  id: string;
  type: string;
  status: string;
  amount: number;
  reference?: string | null;
};

type Dispute = {
  id: string;
  subject: string;
  description: string;
  status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'REJECTED';
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  resolution?: string | null;
  createdAt: string;
  user?: UserOption | null;
  transaction?: TransactionOption | null;
};

function labelForStatus(status: Dispute['status']) {
  const m: Record<string, string> = { OPEN: 'Ouvert', IN_REVIEW: 'En revue', RESOLVED: 'Résolu', REJECTED: 'Rejeté' };
  return m[status] ?? status;
}

function labelForPriority(priority: Dispute['priority']) {
  const m: Record<string, string> = { HIGH: 'Élevé', MEDIUM: 'Moyen', LOW: 'Faible' };
  return m[priority] ?? priority;
}

function toneForStatus(status: Dispute['status']): 'green' | 'orange' | 'red' | 'blue' {
  if (status === 'RESOLVED') return 'green';
  if (status === 'REJECTED') return 'red';
  if (status === 'IN_REVIEW') return 'orange';
  return 'blue';
}

function toneForPriority(priority: Dispute['priority']): 'green' | 'orange' | 'red' | 'blue' {
  if (priority === 'HIGH') return 'red';
  if (priority === 'MEDIUM') return 'orange';
  return 'green';
}

function formatDate(value: string) {
  return new Date(value).toLocaleString('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export default function SupportPage() {
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [transactions, setTransactions] = useState<TransactionOption[]>([]);
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [form, setForm] = useState({
    userId: '',
    transactionId: '',
    subject: '',
    description: '',
    priority: 'MEDIUM',
  });

  const loadData = () =>
    Promise.all([
      apiGet('/backoffice/disputes').then((response: Dispute[]) => setDisputes(response)),
      apiGet('/backoffice/users').then((response: UserOption[]) => setUsers(response)),
      apiGet('/backoffice/transactions').then((response: TransactionOption[]) => setTransactions(response)),
    ]);

  useEffect(() => {
    loadData()
      .catch((error) => setMessage(error instanceof Error ? error.message : 'Chargement impossible'))
      .finally(() => setLoading(false));
  }, []);

  const filteredDisputes = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return disputes;

    return disputes.filter((dispute) =>
      [
        dispute.id,
        dispute.subject,
        dispute.description,
        dispute.status,
        dispute.priority,
        dispute.user?.name,
        dispute.user?.phone,
        dispute.transaction?.reference,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalized)),
    );
  }, [disputes, query]);

  const stats = useMemo(
    () => [
      ['Litiges', disputes.length.toString()],
      ['Ouverts', disputes.filter((item) => item.status === 'OPEN').length.toString()],
      ['En revue', disputes.filter((item) => item.status === 'IN_REVIEW').length.toString()],
      ['Clôturés', disputes.filter((item) => item.status === 'RESOLVED' || item.status === 'REJECTED').length.toString()],
    ],
    [disputes],
  );

  async function createDispute(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setActionId('create');
    setMessage('');

    try {
      await apiPost('/backoffice/disputes', {
        ...form,
        userId: form.userId || undefined,
        transactionId: form.transactionId || undefined,
      });
      setForm({ userId: '', transactionId: '', subject: '', description: '', priority: 'MEDIUM' });
      await loadData();
      setMessage('Litige ouvert.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Creation impossible');
    } finally {
      setActionId(null);
    }
  }

  async function updateDispute(dispute: Dispute, status: Dispute['status']) {
    setActionId(dispute.id);
    setMessage('');

    try {
      await apiPatch(`/backoffice/disputes/${dispute.id}`, {
        status,
        resolution:
          status === 'RESOLVED'
            ? 'Résolution opérationnelle depuis le backoffice'
            : status === 'REJECTED'
              ? 'Réclamation rejetée après revue'
              : undefined,
      });
      await loadData();
      setMessage('Litige mis à jour.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action impossible');
    } finally {
      setActionId(null);
    }
  }

  return (
    <AdminShell title="Support et litiges" breadcrumb="Support">
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-2xl font-black">Support et litiges</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#5B6C83]">
                Suivi des réclamations clients, litiges transactionnels, priorités et résolutions auditées.
              </p>
              {message && <p className="mt-3 text-sm font-black text-[#111111]">{message}</p>}
            </div>
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 text-[#7C8CA3] xl:w-[430px]">
              <span className="text-lg">Q</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="w-full bg-transparent outline-none placeholder:text-[#9CA3AF]"
                placeholder="Rechercher un litige"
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

        <form onSubmit={createDispute} className="rounded-2xl border border-[#D8D8DC] bg-white p-6 shadow-sm shadow-slate-200/80">
          <div className="mb-5 flex items-center justify-between gap-4">
            <h2 className="text-xl font-black">Ouvrir un litige</h2>
            <Pill tone="blue">Audit</Pill>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <select className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" value={form.userId} onChange={(event) => setForm((current) => ({ ...current, userId: event.target.value }))}>
              <option value="">Client optionnel</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>{user.name} - {user.phone}</option>
              ))}
            </select>
            <select className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" value={form.transactionId} onChange={(event) => setForm((current) => ({ ...current, transactionId: event.target.value }))}>
              <option value="">Transaction optionnelle</option>
              {transactions.slice(0, 100).map((transaction) => (
                <option key={transaction.id} value={transaction.id}>{transaction.reference ?? transaction.id.slice(0, 8)} - {transaction.status}</option>
              ))}
            </select>
            <input className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" placeholder="Sujet" value={form.subject} onChange={(event) => setForm((current) => ({ ...current, subject: event.target.value }))} required />
            <select className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" value={form.priority} onChange={(event) => setForm((current) => ({ ...current, priority: event.target.value }))}>
              <option value="LOW">Faible</option>
              <option value="MEDIUM">Moyen</option>
              <option value="HIGH">Élevé</option>
            </select>
          </div>
          <textarea className="mt-4 min-h-24 w-full rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-3 font-semibold outline-none" placeholder="Description" value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} required />
          <button disabled={actionId === 'create'} className="mt-5 rounded-xl bg-[#111111] px-6 py-3 font-black text-white disabled:bg-[#9CA3AF]">
            Ouvrir le litige
          </button>
        </form>

        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#D8D8DC] text-sm font-black uppercase text-[#111111]">
                  <th className="py-4">Litige</th>
                  <th>Client</th>
                  <th>Transaction</th>
                  <th>Priorité</th>
                  <th>Statut</th>
                  <th>Date</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredDisputes.map((dispute, index) => (
                  <tr key={dispute.id} className={`border-b border-[#E7EEF8] ${index % 2 ? 'bg-[#F5F5F7]' : 'bg-white'}`}>
                    <td className="py-5">
                      <div className="font-bold text-[#111111]">{dispute.subject}</div>
                      <div className="mt-1 max-w-[340px] truncate text-xs font-semibold text-[#7C8CA3]">{dispute.description}</div>
                    </td>
                    <td className="font-semibold text-[#5B6C83]">{dispute.user ? `${dispute.user.name} - ${dispute.user.phone}` : '-'}</td>
                    <td className="font-bold text-[#5B6C83]">{dispute.transaction?.reference ?? '-'}</td>
                    <td><Pill tone={toneForPriority(dispute.priority)}>{labelForPriority(dispute.priority)}</Pill></td>
                    <td><Pill tone={toneForStatus(dispute.status)}>{labelForStatus(dispute.status)}</Pill></td>
                    <td className="font-semibold text-[#5B6C83]">{formatDate(dispute.createdAt)}</td>
                    <td className="text-right">
                      <div className="flex justify-end gap-2">
                        <button disabled={actionId === dispute.id || dispute.status === 'IN_REVIEW'} onClick={() => updateDispute(dispute, 'IN_REVIEW')} className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 py-2 font-black text-[#111111] disabled:text-[#9CA3AF]">Revue</button>
                        <button disabled={actionId === dispute.id || dispute.status === 'RESOLVED'} onClick={() => updateDispute(dispute, 'RESOLVED')} className="rounded-xl bg-[#111111] px-4 py-2 font-black text-white disabled:bg-[#9CA3AF]">Résoudre</button>
                        <button disabled={actionId === dispute.id || dispute.status === 'REJECTED'} onClick={() => updateDispute(dispute, 'REJECTED')} className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 font-black text-red-700 disabled:text-[#9CA3AF]">Rejeter</button>
                      </div>
                    </td>
                  </tr>
                ))}

                {!loading && !filteredDisputes.length && (
                  <tr><td colSpan={7} className="py-8 text-center font-semibold text-[#5B6C83]">Aucun litige à afficher.</td></tr>
                )}
                {loading && (
                  <tr><td colSpan={7} className="py-8 text-center font-semibold text-[#5B6C83]">Chargement des litiges...</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
