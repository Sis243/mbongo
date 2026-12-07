'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { apiGet, apiDelete } from '@/lib/api';

type ErrorLogEntry = {
  id: string | number;
  level: string;
  message: string;
  stack?: string | null;
  createdAt?: string;
};

function levelTone(level: string): 'red' | 'orange' | 'blue' | 'slate' {
  const l = level.toLowerCase();
  if (l === 'error' || l === 'critical') return 'red';
  if (l === 'warning' || l === 'warn') return 'orange';
  if (l === 'info') return 'blue';
  return 'slate';
}

export default function ErrorLogsPage() {
  const [logs, setLogs] = useState<ErrorLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<string | number | null>(null);

  function fetchLogs() {
    setLoading(true);
    apiGet('/backoffice/error-logs')
      .then((res: { logs?: ErrorLogEntry[] }) => setLogs(res.logs ?? []))
      .catch(() => setLogs([]))
      .finally(() => setLoading(false));
  }

  function clearLogs() {
    apiDelete('/backoffice/error-logs').catch(() => {});
    setLogs([]);
  }

  useEffect(() => { fetchLogs(); }, []);

  return (
    <AdminShell title="Journaux d'erreurs" breadcrumb="Journaux d'erreurs">
      <div className="space-y-5">
        {/* Header */}
        <section className="flex flex-col gap-3 rounded-xl border border-border bg-card px-5 py-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-destructive/10 text-destructive">
              <AlertTriangle size={20} />
            </div>
            <div>
              <p className="font-black text-foreground">Journaux d&apos;erreurs système</p>
              <p className="text-xs text-muted-foreground">{logs.length} entrée{logs.length !== 1 ? 's' : ''}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={fetchLogs} disabled={loading}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </Button>
            <Button variant="danger" size="sm" onClick={clearLogs}>
              <Trash2 size={13} />
              Vider les logs
            </Button>
          </div>
        </section>

        {/* Logs */}
        <section className="rounded-xl border border-border bg-card shadow-sm">
          {loading && (
            <div className="px-5 py-12 text-center text-sm text-muted-foreground">Chargement des logs...</div>
          )}
          {!loading && logs.length === 0 && (
            <div className="flex flex-col items-center gap-3 px-5 py-14">
              <div className="grid h-14 w-14 place-items-center rounded-full bg-muted text-muted-foreground">
                <AlertTriangle size={24} />
              </div>
              <p className="font-bold text-foreground">Aucune erreur enregistrée</p>
              <p className="text-sm text-muted-foreground">Le système fonctionne normalement.</p>
            </div>
          )}
          {!loading && logs.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-5 py-3 text-left text-[11px] font-black uppercase tracking-wider text-primary">#</th>
                  <th className="px-5 py-3 text-left text-[11px] font-black uppercase tracking-wider text-primary">Niveau</th>
                  <th className="px-5 py-3 text-left text-[11px] font-black uppercase tracking-wider text-primary">Message</th>
                  <th className="px-5 py-3 text-left text-[11px] font-black uppercase tracking-wider text-primary">Date</th>
                  <th className="px-5 py-3 text-right text-[11px] font-black uppercase tracking-wider text-primary">Stack</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log, i) => (
                  <>
                    <tr
                      key={log.id}
                      className={`border-b border-border ${i % 2 ? 'bg-muted/40' : ''}`}
                    >
                      <td className="px-5 py-3 font-mono text-xs text-muted-foreground">{i + 1}</td>
                      <td className="px-5 py-3">
                        <Badge tone={levelTone(log.level)}>{log.level.toUpperCase()}</Badge>
                      </td>
                      <td className="max-w-[400px] truncate px-5 py-3 font-medium text-foreground">{log.message}</td>
                      <td className="px-5 py-3 text-muted-foreground">
                        {log.createdAt ? new Date(log.createdAt).toLocaleString('fr-FR') : '—'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {log.stack && (
                          <button
                            className="text-xs font-bold text-primary underline-offset-2 hover:underline"
                            onClick={() => setExpanded(expanded === log.id ? null : log.id)}
                          >
                            {expanded === log.id ? 'Masquer' : 'Voir'}
                          </button>
                        )}
                      </td>
                    </tr>
                    {expanded === log.id && log.stack && (
                      <tr key={`${log.id}-stack`} className="bg-muted/60">
                        <td colSpan={5} className="px-5 py-3">
                          <pre className="overflow-x-auto rounded-lg border border-border bg-card p-4 text-xs leading-5 text-muted-foreground">
                            {log.stack}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </AdminShell>
  );
}
