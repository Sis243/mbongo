'use client';

import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { apiGet, apiPatch } from '@/lib/api';

type CookieSettings = {
  policyUrl?: string;
  description?: string;
  enabled?: boolean;
};

export default function CookieRgpdPage() {
  const [settings, setSettings] = useState<CookieSettings>({ policyUrl: '', description: '', enabled: false });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiGet('/backoffice/cookie-rgpd')
      .then((res: CookieSettings) => setSettings(res))
      .catch(() => {});
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      await apiPatch('/backoffice/cookie-rgpd', settings);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch { /* ignore */ } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell title="Cookie RGPD" breadcrumb="Cookie RGPD">
      <div className="mx-auto max-w-2xl space-y-5">
        <section className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h2 className="mb-5 text-lg font-black text-foreground">Paramètres Cookie RGPD</h2>

          {/* Status toggle */}
          <div className="mb-5 flex items-center justify-between gap-4 rounded-lg border border-border bg-muted p-4">
            <div>
              <p className="text-sm font-bold text-foreground">Statut</p>
              <p className="text-xs text-muted-foreground">Activer ou désactiver la bannière cookie sur le site.</p>
            </div>
            <div className="flex overflow-hidden rounded-lg border border-border">
              <button
                className={`px-4 py-1.5 text-sm font-bold transition-colors ${settings.enabled ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-accent'}`}
                onClick={() => setSettings((s) => ({ ...s, enabled: true }))}
              >
                Activer
              </button>
              <button
                className={`border-l border-border px-4 py-1.5 text-sm font-bold transition-colors ${!settings.enabled ? 'bg-destructive/10 text-destructive' : 'bg-card text-muted-foreground hover:bg-accent'}`}
                onClick={() => setSettings((s) => ({ ...s, enabled: false }))}
              >
                Désactiver
              </button>
            </div>
          </div>

          {/* Policy URL */}
          <div className="mb-5">
            <label className="mb-2 block text-sm font-bold text-foreground">Lien vers la politique de confidentialité*</label>
            <div className="flex overflow-hidden rounded-lg border border-border">
              <span className="flex items-center border-r border-border bg-muted px-3 text-xs font-bold text-muted-foreground whitespace-nowrap">
                https://
              </span>
              <input
                className="flex-1 bg-card px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground"
                placeholder="votre-domaine.com/page/privacy-policy"
                value={settings.policyUrl ?? ''}
                onChange={(e) => setSettings((s) => ({ ...s, policyUrl: e.target.value }))}
              />
            </div>
          </div>

          {/* Description */}
          <div className="mb-6">
            <label className="mb-2 block text-sm font-bold text-foreground">Description*</label>
            <textarea
              className="flex min-h-[120px] w-full resize-none rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Décrivez l'utilisation des cookies sur votre plateforme..."
              value={settings.description ?? ''}
              onChange={(e) => setSettings((s) => ({ ...s, description: e.target.value }))}
            />
          </div>

          <Button className="w-full" onClick={handleSave} disabled={saving}>
            <Save size={15} />
            {saving ? 'Sauvegarde...' : saved ? 'Sauvegardé ✓' : 'Soumettre'}
          </Button>
        </section>
      </div>
    </AdminShell>
  );
}
