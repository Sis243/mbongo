'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';
import { apiGet } from '@/lib/api';

type AuditActor = {
  type: string;
  id?: string | null;
  name?: string | null;
  phone?: string | null;
};

type AuditLog = {
  id: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
  actor?: AuditActor;
};

type PaginatedResponse = {
  data: AuditLog[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

const LIMIT = 100;

function formatDate(value: string) {
  return new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
}

function actionTone(action: string): 'green' | 'orange' | 'red' | 'blue' {
  if (action.includes('APPROVED')) return 'green';
  if (action.includes('REJECTED') || action.includes('FAILED')) return 'red';
  if (action.includes('SUBMITTED') || action.includes('PENDING')) return 'orange';
  return 'blue';
}

function actorLabel(actor?: AuditActor) {
  if (!actor) return '-';
  if (actor.type === 'user') return actor.name ? `${actor.name} - ${actor.phone}` : actor.phone ?? '-';
  return actor.phone ? `Admin ${actor.phone}` : 'Admin';
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  const load = useCallback((p: number) => {
    setLoading(true);
    setMessage('');
    apiGet(`/backoffice/audit-logs?page=${p}&limit=${LIMIT}`)
      .then((res: PaginatedResponse) => {
        setLogs(res.data ?? []);
        setTotal(res.total ?? 0);
        setTotalPages(res.totalPages ?? 1);
        setPage(res.page ?? p);
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : 'Chargement impossible');
        setLogs([]);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(1); }, [load]);

  const filteredLogs = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return logs;
    return logs.filter((log) =>
      [log.id, log.action, log.entityType, log.entityId, actorLabel(log.actor), JSON.stringify(log.metadata ?? {})]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(normalized)),
    );
  }, [logs, query]);

  const stats = useMemo(() => [
    ['Total en DB', total.toString()],
    ['KYC (page)', logs.filter((l) => l.entityType === 'KycSubmission').length.toString()],
    ['Admin (page)', logs.filter((l) => l.actor?.type === 'admin').length.toString()],
    ['Client (page)', logs.filter((l) => l.actor?.type === 'user').length.toString()],
  ], [logs, total]);

  return (
    <AdminShell title="Journaux d'audit" breadcrumb="Audit">
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-2xl font-black">Journaux d’audit</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#5B6C83]">
                Historique des actions sensibles, soumissions KYC, validations admin et changements opérationnels.
              </p>
              {message && <p className="mt-3 text-sm font-black text-red-600">{message}</p>}
            </div>
            <label className="flex min-h-12 items-center gap-3 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 text-[#7C8CA3] xl:w-[430px]">
              <span className="text-lg">Q</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full bg-transparent outline-none placeholder:text-[#9CA3AF]"
                placeholder="Rechercher une action"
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
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#D8D8DC] text-sm font-black uppercase text-[#111111]">
                  <th className="py-4">Date</th>
                  <th>Action</th>
                  <th>Acteur</th>
                  <th>Entite</th>
                  <th>Reference</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log, index) => (
                  <tr key={log.id} className={`border-b border-[#E7EEF8] ${index % 2 ? 'bg-[#F5F5F7]' : 'bg-white'}`}>
                    <td className="py-5 font-semibold text-[#5B6C83]">{formatDate(log.createdAt)}</td>
                    <td><Pill tone={actionTone(log.action)}>{log.action}</Pill></td>
                    <td className="font-semibold text-[#5B6C83]">{actorLabel(log.actor)}</td>
                    <td className="font-black text-[#111111]">{log.entityType}</td>
                    <td className="font-bold text-[#5B6C83]">{log.entityId?.slice(0, 12) ?? '-'}</td>
                    <td className="max-w-[360px] truncate font-semibold text-[#5B6C83]">
                      {JSON.stringify(log.metadata ?? {})}
                    </td>
                  </tr>
                ))}
                {!loading && !filteredLogs.length && (
                  <tr><td colSpan={6} className="py-8 text-center font-semibold text-[#5B6C83]">Aucun log à afficher.</td></tr>
                )}
                {loading && (
                  <tr><td colSpan={6} className="py-8 text-center font-semibold text-[#5B6C83]">Chargement des logs...</td></tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination controls */}
          <div className="mt-6 flex items-center justify-between gap-4">
            <p className="text-sm font-semibold text-[#5B6C83]">
              Page {page} / {totalPages} - {total} logs au total
            </p>
            <div className="flex gap-2">
              <button
                disabled={page <= 1 || loading}
                onClick={() => load(page - 1)}
                className="rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-5 py-2 font-black text-[#111111] disabled:cursor-not-allowed disabled:text-[#9CA3AF]"
              >
                ← Précédent
              </button>
              <button
                disabled={page >= totalPages || loading}
                onClick={() => load(page + 1)}
                className="rounded-xl bg-[#111111] px-5 py-2 font-black text-white disabled:cursor-not-allowed disabled:bg-[#9CA3AF]"
              >
                Suivant →
              </button>
            </div>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
