'use client';

import { AdminShell } from './AdminShell';
import { Pill } from './AdminWidgets';

type Row = {
  id: string;
  name: string;
  detail: string;
  status: string;
  amount?: string;
};

type ModuleScaffoldProps = {
  title: string;
  breadcrumb: string;
  action: string;
  description: string;
  stats: Array<[string, string]>;
  rows: Row[];
};

function statusTone(status: string): 'green' | 'orange' | 'red' {
  const normalized = status.toLowerCase();
  if (['actif', 'succès', 'validé', 'traité', 'approuvé'].some((w) => normalized.includes(w))) return 'green';
  if (['rejeté', 'bloqué', 'annulé', 'erreur'].some((w) => normalized.includes(w))) return 'red';
  return 'orange';
}

export function ModuleScaffold({ title, breadcrumb, action, description, stats, rows }: ModuleScaffoldProps) {
  return (
    <AdminShell title={title} breadcrumb={breadcrumb}>
      <div className="space-y-6">
        {/* Header + search */}
        <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-2xl font-black">{title}</h2>
              <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">{description}</p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <label className="flex min-h-10 items-center gap-2 rounded-lg border border-border bg-muted px-3 text-muted-foreground">
                <span className="text-base">⌕</span>
                <input
                  className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                  placeholder="Recherche"
                />
              </label>
              <button className="rounded-lg bg-primary px-5 py-2 text-sm font-black text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors">
                {action}
              </button>
            </div>
          </div>
        </section>

        {/* Stats */}
        <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
          {stats.map(([label, value]) => (
            <article key={label} className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <p className="text-xs font-black uppercase tracking-wider text-primary">{label}</p>
              <p className="mt-3 text-3xl font-black text-foreground">{value}</p>
            </article>
          ))}
        </section>

        {/* Table */}
        <section className="rounded-xl border border-border bg-card shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border">
                  <th className="px-5 py-3 text-[11px] font-black uppercase tracking-wider text-primary">Référence</th>
                  <th className="px-5 py-3 text-[11px] font-black uppercase tracking-wider text-primary">Nom</th>
                  <th className="px-5 py-3 text-[11px] font-black uppercase tracking-wider text-primary">Détail</th>
                  <th className="px-5 py-3 text-[11px] font-black uppercase tracking-wider text-primary">Montant</th>
                  <th className="px-5 py-3 text-[11px] font-black uppercase tracking-wider text-primary">Statut</th>
                  <th className="px-5 py-3 text-right text-[11px] font-black uppercase tracking-wider text-primary">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={row.id} className={`border-b border-border ${index % 2 ? 'bg-muted/40' : 'bg-card'}`}>
                    <td className="px-5 py-4 font-bold text-muted-foreground">{row.id}</td>
                    <td className="px-5 py-4 font-bold text-foreground">{row.name}</td>
                    <td className="px-5 py-4 font-semibold text-muted-foreground">{row.detail}</td>
                    <td className="px-5 py-4 font-bold text-muted-foreground">{row.amount ?? '-'}</td>
                    <td className="px-5 py-4">
                      <Pill tone={statusTone(row.status)}>{row.status}</Pill>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button className="rounded-lg bg-primary px-3 py-1.5 text-xs font-black text-primary-foreground hover:bg-primary/90 transition-colors">
                        Voir
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
