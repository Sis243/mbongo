'use client';

import { useId, useState } from 'react';
import Image from 'next/image';
import { Input } from './ui/input';

async function importImage(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Choisissez une image PNG, JPEG ou WebP.');
  if (file.size > 4 * 1024 * 1024) throw new Error('L’image doit faire moins de 4 Mo.');
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width * bitmap.height > 25_000_000) throw new Error('Image trop grande : maximum 25 mégapixels.');
    for (const maximum of [1024, 640, 400]) {
      const ratio = Math.min(1, maximum / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio)); canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const context = canvas.getContext('2d'); if (!context) throw new Error('Import indisponible sur ce navigateur.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', .8));
      if (blob && blob.size <= 40_000) return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Lecture de l’image impossible.')); reader.readAsDataURL(blob);
      });
    }
    throw new Error('Image trop détaillée. Choisissez une image plus simple.');
  } finally { bitmap.close(); }
}

export function BrandImage({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return failed || !validBrandImage(src) ? <span role="status" className="p-2 text-xs text-red-600">Image inaccessible ou URL invalide</span> :
    <Image unoptimized src={src} width={240} height={180} alt={alt} className={className} onError={() => setFailed(true)} />;
}

export function validBrandImage(value: string): boolean {
  if (/^\/(?!\/)/.test(value) || /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return true;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; }
}

export function BrandImageField({ value, onChange, label, fallback }: { value: string; onChange: (value: string) => void; label: string; fallback?: string }) {
  const id = useId(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  return <div className="min-w-0 space-y-2">
    <Input aria-label={`URL — ${label}`} value={value.startsWith('data:') ? '' : value} placeholder={value.startsWith('data:') ? 'Image importée' : 'https://… ou /branding/…'} onChange={e => onChange(e.target.value)} />
    <div className="flex flex-wrap items-center gap-3 text-xs">
      <label htmlFor={id} className="cursor-pointer rounded-md border px-3 py-2 font-medium">{busy ? 'Import…' : 'Importer une image'}</label>
      <input id={id} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className="sr-only" onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
        setBusy(true); setError(''); try { onChange(await importImage(file)); } catch (reason) { setError(reason instanceof Error ? reason.message : 'Import impossible'); } finally { setBusy(false); }
      }} />
      {fallback && <button type="button" className="underline" onClick={() => { onChange(fallback); setError(''); }}>Visuel intégré</button>}
      {value.startsWith('data:') && <span>Image importée, à sauvegarder</span>}
    </div>
    {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
  </div>;
}
