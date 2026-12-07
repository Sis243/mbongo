'use client';

import { Search, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAppSetting } from '@/lib/use-app-setting';

interface SeoConfig {
  meta_title: string;
  meta_description: string;
  meta_keywords: string;
  og_title: string;
  og_description: string;
  og_image_url: string;
  canonical_url: string;
  indexable: boolean;
  sitemap_url: string;
  ga_id: string;
  gtm_id: string;
}

const DEFAULT: SeoConfig = {
  meta_title: 'Mbongo - Votre appli fintech RDC',
  meta_description: 'Envoyez, recevez et gérez votre argent avec Mbongo.',
  meta_keywords: 'mbongo, fintech, RDC, mobile money, transfert',
  og_title: 'Mbongo',
  og_description: 'La super-app financière de la RDC',
  og_image_url: '',
  canonical_url: 'https://mbongo.app',
  indexable: true,
  sitemap_url: '/sitemap.xml',
  ga_id: '',
  gtm_id: '',
};

const META_FIELDS: { key: keyof SeoConfig; label: string; placeholder: string }[] = [
  { key: 'meta_title', label: 'Titre (meta title)', placeholder: 'Mbongo - Votre appli fintech RDC' },
  { key: 'meta_description', label: 'Description (meta)', placeholder: 'Envoyez, recevez et gérez votre argent avec Mbongo.' },
  { key: 'meta_keywords', label: 'Mots-clés', placeholder: 'mbongo, fintech, RDC, mobile money, transfert' },
  { key: 'og_title', label: 'Open Graph title', placeholder: 'Mbongo' },
  { key: 'og_description', label: 'Open Graph description', placeholder: 'La super-app financière de la RDC' },
  { key: 'og_image_url', label: 'Open Graph image URL', placeholder: 'https://mbongo.app/og-image.png' },
  { key: 'canonical_url', label: 'URL canonique', placeholder: 'https://mbongo.app' },
];

export default function SeoPage() {
  const { data, setData, loading, save, saveLabel, error } = useAppSetting<SeoConfig>('seo_config', DEFAULT);

  const set = (patch: Partial<SeoConfig>) => setData((d) => ({ ...d, ...patch }));

  return (
    <AdminShell title="Paramètres SEO" breadcrumb="Paramètres / SEO">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Méta-données globales</span>
          </div>
          <div className="divide-y">
            {META_FIELDS.map((f) => (
              <div key={f.key} className="px-4 py-3 flex items-center gap-4">
                <label className="text-sm font-medium w-56 shrink-0">{f.label}</label>
                <Input
                  value={data[f.key] as string}
                  onChange={(e) => set({ [f.key]: e.target.value })}
                  placeholder={f.placeholder}
                  className="flex-1 max-w-lg"
                  disabled={loading}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-medium">Robots & Sitemap</span>
          </div>
          <div className="divide-y">
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-56 shrink-0">Indexation moteurs de recherche</label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={data.indexable}
                  onChange={(e) => set({ indexable: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
              </label>
            </div>
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-56 shrink-0">Sitemap XML</label>
              <Input value={data.sitemap_url} onChange={(e) => set({ sitemap_url: e.target.value })} className="max-w-xs" disabled={loading} />
            </div>
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-56 shrink-0">Google Analytics ID</label>
              <Input value={data.ga_id} onChange={(e) => set({ ga_id: e.target.value })} placeholder="G-XXXXXXXXXX" className="max-w-xs" disabled={loading} />
            </div>
            <div className="px-4 py-3 flex items-center gap-4">
              <label className="text-sm font-medium w-56 shrink-0">Google Tag Manager ID</label>
              <Input value={data.gtm_id} onChange={(e) => set({ gtm_id: e.target.value })} placeholder="GTM-XXXXXXX" className="max-w-xs" disabled={loading} />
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
