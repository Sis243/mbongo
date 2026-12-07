'use client';

import { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../components/ui/dialog';
import { PdfPreview } from './PdfPreview';

export type ProfessionalDocument = { id: string; requirementId: string; fileName: string; mimeType?: string; size: number; reviewStatus?: string; reviewReason?: string; verifiedForReviewer?: boolean };

export function DocumentViewer({ documents, activeId, label, onSelect, onClose, onVerify, canReview, busy, message }: {
  documents: ProfessionalDocument[]; activeId: string | null; label: (document: ProfessionalDocument) => string;
  onSelect: (id: string) => void; onClose: () => void; onVerify: (id: string) => Promise<boolean>;
  canReview: boolean; busy: boolean; message: string;
}) {
  const [preview, setPreview] = useState<{ id: string; url: string; type: string } | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(100);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const index = documents.findIndex(document => document.id === activeId);
  const document = documents[index];
  useEffect(() => {
    setPreview(null); setReady(false); setError(''); setZoom(100);
    if (!activeId) return;
    const abort = new AbortController(); let objectUrl: string | undefined;
    void (async () => {
      try {
        const response = await fetch(`/api/proxy/backoffice/business-applications/documents/${encodeURIComponent(activeId)}`, { cache: 'no-store', signal: abort.signal });
        if (!response.ok) throw new Error('Pièce inaccessible. Vérifiez vos droits ou réessayez.');
        const blob = await response.blob();
        const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
        const type = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46 && head[4] === 0x2d ? 'application/pdf'
          : head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 ? 'image/png'
          : head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff ? 'image/jpeg' : null;
        if (!type) throw new Error('Aperçu indisponible : cette pièce doit être un PDF, une image PNG ou JPEG.');
        if (abort.signal.aborted) return;
        objectUrl = URL.createObjectURL(new Blob([blob], { type }));
        setPreview({ id: activeId, url: objectUrl, type });
      } catch (failure) { if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : 'Aperçu indisponible.'); }
    })();
    return () => { abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [activeId]);

  async function verifyAndContinue() {
    if (!document || !ready || busy) return;
    if (!document.verifiedForReviewer && !(await onVerify(document.id))) return;
    const next = documents.slice(index + 1).find(item => !item.verifiedForReviewer);
    if (next) onSelect(next.id); else onClose();
  }
  return <Dialog open={Boolean(document)} onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="flex max-h-[94vh] max-w-5xl flex-col gap-3 p-4 sm:p-6">
      <DialogTitle>{document ? label(document) : 'Pièce jointe'}</DialogTitle>
      <DialogDescription>{document ? `Pièce ${index + 1} sur ${documents.length} · ${document.fileName}` : ''}</DialogDescription>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || index <= 0} onClick={() => onSelect(documents[index - 1].id)} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Précédente</button>
        <button type="button" disabled={busy || index >= documents.length - 1} onClick={() => onSelect(documents[index + 1].id)} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">Suivante</button>
        {preview?.type.startsWith('image/') && <><button type="button" aria-label="Réduire l’image" onClick={() => setZoom(value => Math.max(50, value - 25))} className="rounded-lg border px-3 py-2">−</button><span className="text-xs">{zoom} %</span><button type="button" aria-label="Agrandir l’image" onClick={() => setZoom(value => Math.min(300, value + 25))} className="rounded-lg border px-3 py-2">+</button></>}
      </div>
      <div className="h-[55vh] min-h-56 overflow-auto rounded-xl border bg-muted">
        {error ? <p role="alert" className="p-6 text-sm text-red-700">{error}</p> : !preview || preview.id !== activeId ? <p role="status" className="p-6 text-sm">Chargement de la pièce…</p> : preview.type === 'application/pdf' ?
          <PdfPreview url={preview.url} onReady={setReady} /> :
          /* eslint-disable-next-line @next/next/no-img-element */
          <img alt={`Pièce professionnelle ${document ? label(document) : ''}`} src={preview.url} onLoad={() => setReady(true)} onError={() => { setReady(false); setError('L’image ne peut pas être affichée.'); }} style={{ width: `${zoom}%`, maxWidth: 'none' }} className="mx-auto h-auto object-contain" />}
      </div>
      {canReview && document && <div className="space-y-3 border-t pt-3">
        <label className="flex items-center gap-3 text-sm font-medium"><input type="checkbox" checked={Boolean(document.verifiedForReviewer) || checkingId === document.id} disabled={busy || !ready || Boolean(document.verifiedForReviewer) || checkingId === document.id} onChange={event => { if (event.target.checked) { setCheckingId(document.id); void onVerify(document.id).finally(() => setCheckingId(null)); } }} />J’ai visualisé et vérifié cette pièce</label>
        <button type="button" disabled={busy || !ready} onClick={() => void verifyAndContinue()} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-40">{busy ? 'Enregistrement…' : index < documents.length - 1 ? 'Vérifier et passer à la suivante' : 'Vérifier et terminer'}</button>
      </div>}
      {message && <p role="status" className="text-sm">{message}</p>}
    </DialogContent>
  </Dialog>;
}
