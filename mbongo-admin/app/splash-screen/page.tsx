'use client';
import { Save } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { BrandImage, BrandImageField, validBrandImage } from '../components/BrandImageField';
import { useAppSetting } from '@/lib/use-app-setting';
import { SPLASH_CONFIG, type SplashConfig } from '@/lib/branding-defaults';

export default function SplashScreenPage() {
  const { data, setData, loading, saving, save, saveLabel, error } = useAppSetting<SplashConfig>('splash_screen', SPLASH_CONFIG);
  const config = { ...SPLASH_CONFIG, ...data, tagline: data.tagline === 'Votre argent, partout.' ? SPLASH_CONFIG.tagline : data.tagline || SPLASH_CONFIG.tagline, logoUrl: data.logoUrl || SPLASH_CONFIG.logoUrl, ownerLogoUrl: data.ownerLogoUrl || SPLASH_CONFIG.ownerLogoUrl };
  const set = (patch: Partial<SplashConfig>) => setData(previous => ({ ...SPLASH_CONFIG, ...previous, ...patch }));
  const valid = /^#[0-9a-f]{6}$/i.test(config.bgColor) && Number(config.duration) >= 1 && Number(config.duration) <= 10 && validBrandImage(config.logoUrl) && validBrandImage(config.ownerLogoUrl);
  return <AdminShell title="Écran de démarrage" breadcrumb="Paramètres / Démarrage"><fieldset disabled={loading || saving} className="min-w-0 space-y-5">
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <p className="text-sm text-muted-foreground">Aperçu avec les logos MBONGO et CADECO SA. Le slogan appartient à CADECO SA. Les changements sauvegardés préparent la prochaine mise à jour de l’application.</p>
    <div className="grid items-start gap-8 lg:grid-cols-[260px_1fr]">
      <section aria-label="Aperçu du démarrage" className="relative flex h-[460px] flex-col items-center justify-center rounded-3xl border-4 border-slate-700 px-5 text-white" style={{ background: /^#[0-9a-f]{6}$/i.test(config.bgColor) ? config.bgColor : SPLASH_CONFIG.bgColor }}>
        <BrandImage key={config.logoUrl} src={config.logoUrl} alt="Logo MBONGO au démarrage" className="h-28 w-28 object-contain" />
        <p className="mt-5 text-2xl font-black tracking-wider">MBONGO</p><p className="mt-1 text-sm text-amber-200">Mobile Banking</p>
        <div className="absolute inset-x-4 bottom-7 flex flex-col items-center gap-2"><BrandImage key={config.ownerLogoUrl} src={config.ownerLogoUrl} alt="CADECO SA" className="h-14 w-48 object-contain" /><p className="text-center text-xs font-semibold">{config.tagline}</p></div>
      </section>
      <section className="space-y-5 rounded-xl border p-5">
        <label className="block space-y-2 text-sm font-medium"><span>Couleur de fond</span><Input value={config.bgColor} onChange={e => set({ bgColor: e.target.value })} /></label>
        <label className="block space-y-2 text-sm font-medium"><span>Durée d’affichage — 1 à 10 secondes</span><Input type="number" min={1} max={10} value={config.duration} onChange={e => set({ duration: e.target.value })} /></label>
        <div className="space-y-2"><p className="text-sm font-medium">Logo MBONGO</p><BrandImageField value={config.logoUrl} label="Logo de démarrage" fallback={SPLASH_CONFIG.logoUrl} onChange={logoUrl => set({ logoUrl })} /></div>
        <div className="space-y-2"><p className="text-sm font-medium">Logo CADECO SA</p><BrandImageField value={config.ownerLogoUrl} label="Logo CADECO SA" fallback={SPLASH_CONFIG.ownerLogoUrl} onChange={ownerLogoUrl => set({ ownerLogoUrl })} /></div>
        <label className="block space-y-2 text-sm font-medium"><span>Slogan CADECO SA</span><Input value={config.tagline} onChange={e => set({ tagline: e.target.value })} /></label>
        <label className="block space-y-2 text-sm font-medium"><span>Animation</span><select className="h-10 w-full rounded-md border bg-background px-3" value={config.animation} onChange={e => set({ animation: e.target.value })}><option value="fade">Fondu</option><option value="zoom">Zoom</option><option value="slide">Glissement</option><option value="none">Aucune</option></select></label>
        <Button className="gap-2" onClick={() => save(config)} disabled={loading || saving || !valid}><Save className="h-4 w-4" />{saveLabel}</Button>
        {!valid && <p role="alert" className="text-sm text-red-600">Vérifiez les images, la couleur et la durée avant de sauvegarder.</p>}
      </section>
    </div>
  </fieldset></AdminShell>;
}
