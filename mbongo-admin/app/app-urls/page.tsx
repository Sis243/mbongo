'use client';

import { Link2, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAppSetting } from '@/lib/use-app-setting';

const URL_GROUPS = [
  {
    group: 'Stores application',
    fields: [
      { key: 'playstore_url', label: 'Google Play Store', placeholder: 'https://play.google.com/store/apps/details?id=...' },
      { key: 'appstore_url', label: 'Apple App Store', placeholder: 'https://apps.apple.com/app/...' },
      { key: 'apk_download_url', label: 'Lien APK direct', placeholder: 'https://mbongo.app/download/mbongo.apk' },
    ],
  },
  {
    group: 'Site web',
    fields: [
      { key: 'website_url', label: 'Site officiel', placeholder: 'https://mbongo.app' },
      { key: 'admin_url', label: 'URL backoffice', placeholder: 'https://admin.mbongo.app' },
      { key: 'api_url', label: 'URL API backend', placeholder: 'https://api.mbongo.app' },
    ],
  },
  {
    group: 'Légal & conformité',
    fields: [
      { key: 'terms_url', label: "Conditions d'utilisation", placeholder: 'https://mbongo.app/terms' },
      { key: 'privacy_url', label: 'Politique de confidentialité', placeholder: 'https://mbongo.app/privacy' },
      { key: 'aml_url', label: 'Politique AML/KYC', placeholder: 'https://mbongo.app/aml' },
    ],
  },
  {
    group: 'Réseaux sociaux',
    fields: [
      { key: 'facebook_url', label: 'Facebook', placeholder: 'https://facebook.com/mbongo' },
      { key: 'twitter_url', label: 'Twitter/X', placeholder: 'https://twitter.com/mbongo' },
      { key: 'instagram_url', label: 'Instagram', placeholder: 'https://instagram.com/mbongo' },
      { key: 'whatsapp_url', label: 'WhatsApp', placeholder: 'https://wa.me/243...' },
    ],
  },
];

export default function AppUrlsPage() {
  const { data, setData, loading, save, saveLabel, error } = useAppSetting<Record<string, string>>('app_urls', {});

  return (
    <AdminShell title="URLs application" breadcrumb="Paramètres / URLs">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        {URL_GROUPS.map((group) => (
          <div key={group.group} className="rounded-xl border overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
              <Link2 className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">{group.group}</span>
            </div>
            <div className="divide-y">
              {group.fields.map((f) => (
                <div key={f.key} className="px-4 py-3 flex items-center gap-4">
                  <label className="text-sm font-medium w-56 shrink-0">{f.label}</label>
                  <Input
                    placeholder={f.placeholder}
                    value={data[f.key] ?? ''}
                    onChange={(e) => setData((v) => ({ ...v, [f.key]: e.target.value }))}
                    className="flex-1"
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
