'use client';

import { useEffect, useState } from 'react';
import { Settings, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { apiGet } from '@/lib/api';
import { useAppSetting } from '@/lib/use-app-setting';

type ServerInfoItem = { key: string; label: string; value: string; tone?: 'green' | 'blue' | 'orange' | 'red' | 'slate' };

const SETTING_GROUPS = [
  {
    group: 'Identité application',
    settings: [
      { key: 'app_name', label: 'Nom application', type: 'text' },
      { key: 'app_locale', label: 'Locale par défaut', type: 'text' },
      { key: 'app_timezone', label: 'Fuseau horaire', type: 'text' },
      { key: 'app_currency', label: 'Devise principale', type: 'text' },
    ],
  },
  {
    group: 'Sécurité & OTP',
    settings: [
      { key: 'otp_expiry_min', label: 'Expiration OTP (minutes)', type: 'number' },
      { key: 'pin_length', label: 'Longueur PIN', type: 'number' },
      { key: 'max_login_attempts', label: 'Tentatives max avant blocage', type: 'number' },
      { key: 'session_days', label: 'Durée session (jours)', type: 'number' },
    ],
  },
  {
    group: 'Stockage fichiers',
    settings: [
      { key: 'storage_driver', label: 'Driver de stockage', type: 'text' },
      { key: 'kyc_max_size_mb', label: 'Taille max KYC (MB)', type: 'number' },
    ],
  },
];

const DEFAULTS: Record<string, string> = {
  app_name: 'Mbongo', app_locale: 'fr-CD', app_timezone: 'Africa/Kinshasa', app_currency: 'CDF',
  otp_expiry_min: '5', pin_length: '6', max_login_attempts: '5', session_days: '30',
  storage_driver: 'local', kyc_max_size_mb: '10',
};

export default function SystemSettingsPage() {
  const [serverInfo, setServerInfo] = useState<ServerInfoItem[]>([]);
  const { data: values, setData, loading, save, saveLabel, error } = useAppSetting<Record<string, string>>('system_config', DEFAULTS);

  useEffect(() => {
    apiGet('/backoffice/server-info')
      .then((res: { items?: ServerInfoItem[] }) => setServerInfo(res.items ?? []))
      .catch(() => {});
  }, []);

  return (
    <AdminShell title="Paramètres système" breadcrumb="Système">
      <div className="space-y-6">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        {serverInfo.length > 0 && (
          <div className="rounded-xl border overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
              <Settings className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">État du serveur (temps réel)</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-0 divide-x divide-y">
              {serverInfo.map((item) => (
                <div key={item.key} className="px-4 py-3">
                  <p className="text-xs text-muted-foreground">{item.label}</p>
                  <div className="mt-1"><Badge tone={item.tone ?? 'slate'}>{item.value}</Badge></div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-start gap-3 rounded-xl border border-orange-200 bg-orange-50 dark:bg-orange-950/30 dark:border-orange-800 p-4">
          <AlertCircle className="h-5 w-5 text-orange-500 shrink-0 mt-0.5" />
          <p className="text-sm text-orange-700 dark:text-orange-300">
            Les paramètres ci-dessous sont gérés via les variables d&apos;environnement du serveur. Les modifications ici sont présentées à titre indicatif et nécessitent un redémarrage du backend pour être effectives.
          </p>
        </div>

        {SETTING_GROUPS.map((group) => (
          <div key={group.group} className="rounded-xl border overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/30">
              <span className="text-sm font-medium">{group.group}</span>
            </div>
            <div className="divide-y">
              {group.settings.map((setting) => (
                <div key={setting.key} className="px-4 py-3 flex items-center gap-4">
                  <label className="text-sm font-medium w-64 shrink-0">{setting.label}</label>
                  <Input
                    type={setting.type}
                    value={values[setting.key] ?? DEFAULTS[setting.key] ?? ''}
                    onChange={(e) => setData((v) => ({ ...v, [setting.key]: e.target.value }))}
                    className="max-w-xs"
                    disabled={loading}
                  />
                </div>
              ))}
            </div>
          </div>
        ))}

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
