'use client';

import { RefreshCw, CheckCircle, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { useAppSetting } from '@/lib/use-app-setting';

type Extension = { id: string; name: string; description: string; version: string; category: string; installed: boolean; enabled: boolean };

const DEFAULT_EXTENSIONS: Extension[] = [
  { id: 'google-auth', name: 'Google Sign-In', description: 'Connexion via compte Google', version: '1.2.0', category: 'Authentification', installed: true, enabled: true },
  { id: 'facebook-auth', name: 'Facebook Sign-In', description: 'Connexion via compte Facebook', version: '1.1.0', category: 'Authentification', installed: false, enabled: false },
  { id: 'intercom', name: 'Intercom Chat', description: 'Support client en temps réel', version: '3.0.1', category: 'Support', installed: false, enabled: false },
  { id: 'bugsnag', name: 'Bugsnag', description: "Surveillance et reporting d'erreurs", version: '2.1.0', category: 'Monitoring', installed: true, enabled: true },
  { id: 'mixpanel', name: 'Mixpanel Analytics', description: 'Analytics comportementaux', version: '2.5.0', category: 'Analytics', installed: false, enabled: false },
  { id: 'cloudinary', name: 'Cloudinary', description: "Gestion et CDN d'images", version: '1.8.0', category: 'Stockage', installed: true, enabled: false },
  { id: 'twilio', name: 'Twilio SMS', description: 'Envoi de SMS transactionnels', version: '4.0.0', category: 'Communication', installed: false, enabled: false },
  { id: 'pusher', name: 'Pusher Channels', description: 'Notifications temps réel WebSocket', version: '7.2.0', category: 'Communication', installed: false, enabled: false },
];

const CATEGORY_TONE: Record<string, 'blue' | 'green' | 'orange' | 'slate'> = {
  Authentification: 'blue', Support: 'orange', Analytics: 'green', Stockage: 'slate', Communication: 'blue', Monitoring: 'orange',
};

export default function ExtensionsPage() {
  const { data: extensions, setData, loading, save, saveLabel, error } = useAppSetting<Extension[]>('extensions_config', DEFAULT_EXTENSIONS);

  const toggle = (id: string, field: 'installed' | 'enabled') =>
    setData((prev) => prev.map((e) => e.id === id ? { ...e, [field]: !e[field] } : e));

  const categories = [...new Set(DEFAULT_EXTENSIONS.map((e) => e.category))];

  return (
    <AdminShell title="Extensions" breadcrumb="Paramètres / Extensions">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Activez des intégrations tierces pour enrichir les fonctionnalités de votre plateforme.
          </p>
          <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
            <Save className="h-4 w-4" />
            {saveLabel}
          </Button>
        </div>

        {categories.map((cat) => (
          <div key={cat} className="rounded-xl border overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">{cat}</span>
            </div>
            <div className="divide-y">
              {extensions.filter((e) => e.category === cat).map((ext) => (
                <div key={ext.id} className="px-4 py-3 flex items-center gap-4">
                  <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center font-black text-sm text-primary shrink-0">
                    {ext.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{ext.name}</span>
                      <Badge tone={CATEGORY_TONE[cat] ?? 'slate'} className="text-[10px]">v{ext.version}</Badge>
                      {ext.installed && ext.enabled && <CheckCircle className="h-3.5 w-3.5 text-green-500" />}
                    </div>
                    <p className="text-xs text-muted-foreground">{ext.description}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {!ext.installed ? (
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => toggle(ext.id, 'installed')}>
                        Installer
                      </Button>
                    ) : (
                      <>
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input type="checkbox" checked={ext.enabled} onChange={() => toggle(ext.id, 'enabled')} className="sr-only peer" />
                          <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                        </label>
                        <button type="button" onClick={() => toggle(ext.id, 'installed')} className="text-xs text-muted-foreground hover:text-red-500">
                          Désinstaller
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}
