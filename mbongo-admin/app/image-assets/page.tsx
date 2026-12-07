'use client';
import { Image as ImageIcon, Save } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { BrandImage, BrandImageField, validBrandImage } from '../components/BrandImageField';
import { useAppSetting } from '@/lib/use-app-setting';
import { IMAGE_ASSETS, imageAssets, type ImageAssets } from '@/lib/branding-defaults';

const ASSETS = [
  ['logo_light', 'Logo MBONGO — fond clair', 'Identité'], ['logo_dark', 'Logo MBONGO — fond sombre', 'Identité'],
  ['cadeco_light', 'CADECO SA — bleu', 'Identité'], ['cadeco_dark', 'CADECO SA — blanc', 'Identité'],
  ['app_icon', 'Icône application', 'Identité'], ['favicon', 'Icône navigateur', 'Identité'],
  ['og_image', 'Visuel de partage', 'Identité'], ['splash_logo', 'Logo au démarrage', 'Démarrage'],
  ['splash_bg', 'Fond de démarrage', 'Démarrage'],
  ['onboard_1', 'Introduction 1 — Bienvenue', 'Introduction'], ['onboard_2', 'Introduction 2 — Inscription', 'Introduction'],
  ['onboard_3', 'Introduction 3 — Transferts', 'Introduction'], ['onboard_4', 'Introduction 4 — Paiements', 'Introduction'],
  ['onboard_5', 'Introduction 5 — Sécurité', 'Introduction'],
] as const;

export default function ImageAssetsPage() {
  const { data, setData, loading, saving, save, saveLabel, error } = useAppSetting<ImageAssets>('image_assets', IMAGE_ASSETS);
  const assets = imageAssets(data);
  const valid = ASSETS.every(([key]) => validBrandImage(assets[key]));
  return <AdminShell title="Actifs images" breadcrumb="Paramètres / Images"><fieldset disabled={loading || saving} className="min-w-0 space-y-5">
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-semibold">Les visuels de MBONGO et CADECO SA</h2><p className="text-sm text-muted-foreground">Logos, écran de démarrage et cinq illustrations d’introduction.</p></div>
      <Button size="sm" className="gap-2" disabled={loading || saving || !valid} onClick={() => save(assets)}><Save className="h-4 w-4" />{saveLabel}</Button>
    </div>
    <p className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground">Les visuels intégrés sont disponibles même sans configuration enregistrée. Les remplacements sauvegardés restent dans la bibliothèque ; leur intégration dans l’APK nécessite une mise à jour de l’application.</p>
    {['Identité', 'Démarrage', 'Introduction'].map(group => <section key={group} className="overflow-hidden rounded-xl border">
      <h3 className="flex items-center gap-2 border-b bg-muted/30 px-4 py-3 text-sm font-semibold"><ImageIcon className="h-4 w-4" />{group}</h3>
      <div className="divide-y">{ASSETS.filter(([, , category]) => category === group).map(([key, label]) => <div key={key} className="grid gap-4 p-4 md:grid-cols-[120px_220px_1fr] md:items-center">
        <div className={`flex h-24 items-center justify-center overflow-hidden rounded-lg border ${key.endsWith('dark') || group !== 'Identité' ? 'bg-[#071D48]' : 'bg-slate-50'}`}><BrandImage key={assets[key]} src={assets[key]} alt={label} className="h-full w-full object-contain p-3" /></div>
        <div><p className="text-sm font-medium">{label}</p><p className="text-xs text-muted-foreground">{assets[key] === IMAGE_ASSETS[key] ? 'Visuel intégré à MBONGO' : 'Visuel personnalisé'}</p></div>
        <BrandImageField value={assets[key]} label={label} fallback={IMAGE_ASSETS[key]} onChange={url => setData(previous => ({ ...imageAssets(previous), [key]: url }))} />
      </div>)}</div>
    </section>)}
    {!valid && <p role="alert" className="text-sm text-red-600">Corrigez les URL invalides avant de sauvegarder.</p>}
  </fieldset></AdminShell>;
}
