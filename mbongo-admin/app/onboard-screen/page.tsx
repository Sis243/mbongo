'use client';
import { Save, Plus, Trash2, ArrowUp, ArrowDown } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { BrandImage, BrandImageField, validBrandImage } from '../components/BrandImageField';
import { useAppSetting } from '@/lib/use-app-setting';
import { IMAGE_ASSETS, ONBOARD_CONFIG, onboardConfig, type IntroSlide, type OnboardConfig } from '@/lib/branding-defaults';

export default function OnboardScreenPage() {
  const { data, setData, loading, saving, save, saveLabel, error } = useAppSetting<OnboardConfig>('onboard_config', ONBOARD_CONFIG);
  const config = onboardConfig(data);
  const edit = (id: number, patch: Partial<IntroSlide>) => setData(previous => { const current = onboardConfig(previous); return { ...current, slides: current.slides.map(slide => slide.id === id ? { ...slide, ...patch } : slide) }; });
  const move = (index: number, delta: number) => setData(previous => { const current = onboardConfig(previous); const slides = [...current.slides]; [slides[index], slides[index + delta]] = [slides[index + delta], slides[index]]; return { ...current, slides: slides.map((slide, order) => ({ ...slide, order: order + 1 })) }; });
  const valid = config.slides.length > 0 && config.slides.every(slide => slide.title.trim() && validBrandImage(slide.imageUrl));
  return <AdminShell title="Écrans d’introduction" breadcrumb="Paramètres / Introduction"><fieldset disabled={loading || saving} className="min-w-0 space-y-5">
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-muted-foreground">Les cinq pages livrées avec MBONGO, avec leurs textes et illustrations. Les changements sauvegardés préparent une prochaine version de l’application.</p><div className="flex gap-2">
      <Button variant="outline" size="sm" disabled={config.slides.length >= 10} onClick={() => setData(previous => { const current = onboardConfig(previous); return { ...current, slides: [...current.slides, { id: Math.max(0, ...current.slides.map(slide => slide.id)) + 1, title: 'Nouvelle page', subtitle: '', imageUrl: IMAGE_ASSETS.onboard_1, order: current.slides.length + 1 }] }; })}><Plus className="mr-1 h-4 w-4" />Ajouter</Button>
      <Button size="sm" disabled={loading || saving || !valid} onClick={() => save(config)}><Save className="mr-1 h-4 w-4" />{saveLabel}</Button>
    </div></div>
    {config.slides.map((slide, index) => <section key={slide.id} className="rounded-xl border p-4">
      <div className="mb-4 flex items-center gap-2"><h2 className="mr-auto text-sm font-semibold">Page {index + 1} — {slide.title}</h2>
        <button type="button" aria-label={`Monter la page ${index + 1}`} disabled={index === 0} className="p-2 disabled:opacity-30" onClick={() => move(index, -1)}><ArrowUp className="h-4 w-4" /></button>
        <button type="button" aria-label={`Descendre la page ${index + 1}`} disabled={index === config.slides.length - 1} className="p-2 disabled:opacity-30" onClick={() => move(index, 1)}><ArrowDown className="h-4 w-4" /></button>
        <button type="button" aria-label={`Supprimer la page ${index + 1}`} disabled={config.slides.length === 1} className="p-2 text-red-600 disabled:opacity-30" onClick={() => setData(previous => { const current = onboardConfig(previous); return { ...current, slides: current.slides.filter(item => item.id !== slide.id).map((item, order) => ({ ...item, order: order + 1 })) }; })}><Trash2 className="h-4 w-4" /></button>
      </div>
      <div className="grid gap-5 md:grid-cols-[180px_1fr]">
        <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl bg-[#071D48] p-4 text-white"><BrandImage key={slide.imageUrl} src={slide.imageUrl} alt={`Illustration de la page ${index + 1}`} className="h-28 w-32 object-contain" /><p className="my-3 text-center text-sm font-bold">{slide.title}</p><BrandImage src={IMAGE_ASSETS.cadeco_dark} alt="CADECO SA" className="mt-auto h-8 w-28 object-contain" /><p className="mt-1 text-center text-[9px]">Votre banque de proximité</p></div>
        <div className="space-y-4">
          <label className="block space-y-1 text-sm font-medium"><span>Titre</span><Input value={slide.title} onChange={e => edit(slide.id, { title: e.target.value })} /></label>
          <label className="block space-y-1 text-sm font-medium"><span>Description</span><textarea className="min-h-20 w-full rounded-md border bg-background p-3 text-sm" value={slide.subtitle} onChange={e => edit(slide.id, { subtitle: e.target.value })} /></label>
          <BrandImageField value={slide.imageUrl} label={`Illustration ${index + 1}`} fallback={ONBOARD_CONFIG.slides[index % 5].imageUrl} onChange={imageUrl => edit(slide.id, { imageUrl })} />
        </div>
      </div>
    </section>)}
    <div className="flex flex-wrap gap-5 rounded-xl border p-4 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={config.showOnEveryLaunch} onChange={e => setData({ ...config, showOnEveryLaunch: e.target.checked })} />Afficher à chaque lancement</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={config.showSkipButton} onChange={e => setData({ ...config, showSkipButton: e.target.checked })} />Afficher le bouton Passer</label>
    </div>
  </fieldset></AdminShell>;
}
