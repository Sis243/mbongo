'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist';

export function PdfPreview({ url, onReady }: { url: string; onReady: (ready: boolean) => void }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [error, setError] = useState('');
  const [rendering, setRendering] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false; let task: PDFDocumentLoadingTask | undefined;
    setPdf(null); setPage(1); setError(''); onReady(false);
    void (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        if (cancelled) return;
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.5.5.207.min.mjs';
        const bytes = await (await fetch(url)).arrayBuffer();
        if (cancelled) return;
        task = pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, enableXfa: false,
          standardFontDataUrl: '/pdfjs/standard_fonts/', cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, wasmUrl: '/pdfjs/wasm/' });
        const document = await task.promise;
        if (!cancelled) setPdf(document);
      } catch { if (!cancelled) setError('Le PDF ne peut pas être affiché. Vérifiez le fichier puis réessayez.'); }
    })();
    return () => { cancelled = true; if (task) void task.destroy(); };
  }, [url, onReady]);

  useEffect(() => {
    if (!pdf) return;
    let cancelled = false; let renderingTask: RenderTask | undefined;
    onReady(false); setRendering(true); setError('');
    void (async () => {
      try {
        const documentPage = await pdf.getPage(page);
        if (cancelled || !canvasRef.current) return;
        const canvas = canvasRef.current; const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas unavailable');
        const natural = documentPage.getViewport({ scale: 1 });
        const width = Math.max(200, (containerRef.current?.clientWidth ?? 600) - 24);
        const viewport = documentPage.getViewport({ scale: width / natural.width * zoom / 100 });
        const resolution = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.ceil(viewport.width * resolution); canvas.height = Math.ceil(viewport.height * resolution);
        canvas.style.width = `${viewport.width}px`; canvas.style.height = `${viewport.height}px`;
        renderingTask = documentPage.render({ canvas, canvasContext: context, viewport, transform: resolution === 1 ? undefined : [resolution, 0, 0, resolution, 0, 0] });
        await renderingTask.promise;
        if (!cancelled) { setRendering(false); onReady(true); }
      } catch { if (!cancelled) { setRendering(false); setError('Cette page du PDF ne peut pas être affichée.'); onReady(false); } }
    })();
    return () => { cancelled = true; renderingTask?.cancel(); };
  }, [pdf, page, zoom, onReady]);

  return <div ref={containerRef} className="h-full overflow-auto">
    <div className="sticky top-0 z-10 flex flex-wrap items-center justify-center gap-2 border-b bg-card p-2 text-xs">
      <button type="button" aria-label="Page PDF précédente" disabled={!pdf || page <= 1} onClick={() => setPage(value => value - 1)} className="rounded border p-2 disabled:opacity-40">←</button>
      <span>Page {page} / {pdf?.numPages ?? '…'}</span>
      <button type="button" aria-label="Page PDF suivante" disabled={!pdf || page >= pdf.numPages} onClick={() => setPage(value => value + 1)} className="rounded border p-2 disabled:opacity-40">→</button>
      <button type="button" aria-label="Réduire le PDF" onClick={() => setZoom(value => Math.max(50, value - 25))} className="rounded border p-2">−</button><span>{zoom} %</span><button type="button" aria-label="Agrandir le PDF" onClick={() => setZoom(value => Math.min(250, value + 25))} className="rounded border p-2">+</button>
    </div>
    {error ? <p role="alert" className="p-4 text-sm text-red-700">{error}</p> : (rendering || !pdf) && <p role="status" className="p-4 text-sm">Affichage du PDF…</p>}
    <canvas ref={canvasRef} role="img" aria-label={`Aperçu PDF, page ${page}`} className="mx-auto my-3 bg-white" />
  </div>;
}
