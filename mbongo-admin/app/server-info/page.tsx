'use client';

import { useEffect, useState } from 'react';
import { Server } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Badge } from '../components/ui/badge';
import { apiGet } from '@/lib/api';

type ServerInfoItem = {
  key: string;
  label: string;
  value: string;
  tone?: 'green' | 'blue' | 'orange' | 'red' | 'slate';
};

const FALLBACK: ServerInfoItem[] = [
  { key: 'app_name',    label: "Nom de l'application",        value: 'MBONGO Admin',      tone: 'blue'   },
  { key: 'env',        label: "Environnement",               value: 'Production',         tone: 'green'  },
  { key: 'debug',      label: "Mode debug",                  value: 'Désactivé',          tone: 'slate'  },
  { key: 'node',       label: 'Version Node.js',             value: process.versions?.node ?? '—', tone: 'blue' },
  { key: 'next',       label: 'Version Next.js',             value: '16.2.4',             tone: 'blue'   },
  { key: 'db_conn',    label: 'Connexion base de données',   value: 'PostgreSQL',         tone: 'green'  },
  { key: 'db_host',    label: "Hôte BDD",                   value: 'localhost',           tone: 'slate'  },
  { key: 'db_port',    label: 'Port BDD',                    value: '5432',               tone: 'slate'  },
  { key: 'orm',        label: 'ORM',                         value: 'Prisma v6',          tone: 'blue'   },
  { key: 'api',        label: 'Framework API',               value: 'NestJS v11',         tone: 'blue'   },
  { key: 'auth',       label: 'Authentification',            value: 'JWT / Passport.js',  tone: 'green'  },
  { key: 'storage',    label: 'Stockage fichiers',           value: 'Local / S3',         tone: 'slate'  },
  { key: 'timezone',   label: 'Fuseau horaire',              value: 'Africa/Kinshasa',    tone: 'slate'  },
  { key: 'locale',     label: 'Locale par défaut',           value: 'fr-CD',              tone: 'slate'  },
];

export default function ServerInfoPage() {
  const [items, setItems] = useState<ServerInfoItem[]>(FALLBACK);

  useEffect(() => {
    apiGet('/backoffice/server-info')
      .then((res: { info?: ServerInfoItem[] }) => {
        if (res.info?.length) setItems(res.info);
      })
      .catch(() => {});
  }, []);

  return (
    <AdminShell title="Informations serveur" breadcrumb="Serveur">
      <div className="space-y-5">
        <section className="flex items-center gap-3 rounded-xl border border-border bg-card px-5 py-4 shadow-sm">
          <div className="grid h-10 w-10 place-items-center rounded-lg bg-primary/10 text-primary">
            <Server size={20} />
          </div>
          <div>
            <p className="font-black text-foreground">Informations système</p>
            <p className="text-xs text-muted-foreground">{items.length} entrées - lecture seule</p>
          </div>
        </section>

        <section className="rounded-xl border border-border bg-card shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="px-5 py-3 text-left text-[11px] font-black uppercase tracking-wider text-primary">Nom</th>
                <th className="px-5 py-3 text-right text-[11px] font-black uppercase tracking-wider text-primary">Valeur</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, i) => (
                <tr key={item.key} className={`border-b border-border ${i % 2 ? 'bg-muted/40' : ''}`}>
                  <td className="px-5 py-3 font-semibold text-foreground">{item.label}</td>
                  <td className="px-5 py-3 text-right">
                    <Badge tone={item.tone ?? 'slate'}>{item.value}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </AdminShell>
  );
}
