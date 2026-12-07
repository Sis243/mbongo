'use client';

import { Wrench, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { useAppSetting } from '@/lib/use-app-setting';

interface MaintenanceConfig {
  enabled: boolean;
  message: string;
  whitelistIps: string;
  scheduledStart: string;
  scheduledEnd: string;
}

const DEFAULT: MaintenanceConfig = {
  enabled: false,
  message: "L'application est en maintenance. Revenez bientôt.",
  whitelistIps: '127.0.0.1',
  scheduledStart: '',
  scheduledEnd: '',
};

export default function MaintenancePage() {
  const { data, setData, loading, save, saveLabel, error } = useAppSetting<MaintenanceConfig>('maintenance', DEFAULT);

  const set = (patch: Partial<MaintenanceConfig>) => setData((d) => ({ ...d, ...patch }));

  return (
    <AdminShell title="Mode maintenance" breadcrumb="Paramètres / Maintenance">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        {data.enabled && (
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-800 p-4">
            <AlertCircle className="h-5 w-5 text-red-500 shrink-0 mt-0.5" />
            <p className="text-sm text-red-700 dark:text-red-300 font-semibold">
              Le mode maintenance est ACTIF. L&apos;application mobile est inaccessible aux utilisateurs.
            </p>
          </div>
        )}

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Wrench className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Contrôle de maintenance</span>
            <div className="ml-auto">
              <Badge tone={data.enabled ? 'red' : 'green'}>
                {loading ? '...' : data.enabled ? 'Maintenance active' : 'Application en ligne'}
              </Badge>
            </div>
          </div>
          <div className="p-4 space-y-4">
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Activer le mode maintenance</label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={data.enabled}
                  onChange={(e) => set({ enabled: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-muted rounded-full peer peer-checked:bg-red-500 transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5" />
              </label>
            </div>

            <div className="flex items-start gap-4">
              <label className="text-sm font-medium w-52 shrink-0 pt-1">Message affiché</label>
              <textarea
                value={data.message}
                onChange={(e) => set({ message: e.target.value })}
                rows={3}
                className="flex-1 max-w-lg rounded-md border border-border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>

            <div className="flex items-start gap-4">
              <label className="text-sm font-medium w-52 shrink-0 pt-1">IPs exemptées</label>
              <textarea
                value={data.whitelistIps}
                onChange={(e) => set({ whitelistIps: e.target.value })}
                rows={3}
                placeholder="Une IP par ligne"
                className="flex-1 max-w-lg rounded-md border border-border bg-background px-3 py-2 text-sm font-mono resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-medium">Planification automatique</span>
          </div>
          <div className="p-4 space-y-3">
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Début planifié</label>
              <Input
                type="datetime-local"
                value={data.scheduledStart}
                onChange={(e) => set({ scheduledStart: e.target.value })}
                className="max-w-xs"
              />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Fin planifiée</label>
              <Input
                type="datetime-local"
                value={data.scheduledEnd}
                onChange={(e) => set({ scheduledEnd: e.target.value })}
                className="max-w-xs"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
            <Save className="h-4 w-4" />
            {saveLabel}
          </Button>
        </div>
      </div>
    </AdminShell>
  );
}
