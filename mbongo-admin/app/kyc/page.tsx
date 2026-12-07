'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  FileText,
  Loader2,
  Search,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Badge, Button, Card, CardContent, CardHeader, Dialog, IconButton, Input, Textarea } from '../components/ui';
import { apiGet, apiPatch } from '@/lib/api';

type KycSubmission = {
  id: string;
  userId: string;
  status: string;
  documentType?: string | null;
  rejectionReason?: string | null;
  submittedAt?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  createdAt?: string;
  documents?: Array<{
    id: string;
    side: string;
    fileUrl: string;
    fileMimeType?: string | null;
    reviewStatus?: string;
    reviewReason?: string | null;
    verifiedForReviewer?: boolean;
  }>;
  user?: {
    id: string;
    name: string;
    phone: string;
  };
};

type KycDocument = NonNullable<KycSubmission['documents']>[number];
type KycStatusFilter = 'ALL' | 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'DRAFT';
type BadgeTone = 'blue' | 'green' | 'orange' | 'red' | 'slate';

const kycStatusFilters: Array<{ label: string; value: KycStatusFilter }> = [
  { label: 'Tous', value: 'ALL' },
  { label: 'À vérifier', value: 'SUBMITTED' },
  { label: 'Approuvés', value: 'APPROVED' },
  { label: 'Rejetés', value: 'REJECTED' },
  { label: 'Brouillons', value: 'DRAFT' },
];

function formatDate(value?: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleString('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function statusTone(status?: string): BadgeTone {
  if (status === 'APPROVED') return 'green';
  if (status === 'REJECTED') return 'red';
  if (status === 'SUBMITTED') return 'orange';
  return 'blue';
}

function statusLabel(status?: string) {
  if (status === 'APPROVED') return 'Approuvé';
  if (status === 'REJECTED') return 'Rejeté';
  if (status === 'SUBMITTED') return 'À vérifier';
  if (status === 'DRAFT') return 'Brouillon';
  return status ?? '-';
}

function documentSideLabel(side: string) {
  if (side === 'FRONT') return 'Recto';
  if (side === 'BACK') return 'Verso';
  if (side === 'SELFIE') return 'Selfie';
  if (side === 'PROOF') return 'Justificatif';
  return side;
}

function isPdfDocument(document: KycDocument) {
  const mime = document.fileMimeType?.toLowerCase() ?? '';
  return mime.includes('pdf') || document.fileUrl.toLowerCase().split('?')[0].endsWith('.pdf');
}

function isImageDocument(document: KycDocument) {
  const mime = document.fileMimeType?.toLowerCase() ?? '';
  const url = document.fileUrl.toLowerCase().split('?')[0];
  return (
    mime.startsWith('image/') ||
    ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'].some((extension) => url.endsWith(extension))
  );
}

export default function KycPage() {
  const [submissions, setSubmissions] = useState<KycSubmission[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<KycStatusFilter>('SUBMITTED');
  const [focusedUserId, setFocusedUserId] = useState('');
  const [businessReturnPath, setBusinessReturnPath] = useState('');
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const userId = params.get('userId');
    if (userId) { setFocusedUserId(userId); setStatusFilter('ALL'); }
    const returnTo = params.get('returnTo');
    if (returnTo && /^\/business-applications(?:\?application=[a-zA-Z0-9_-]+)?$/.test(returnTo)) setBusinessReturnPath(returnTo);
  }, []);
  const [message, setMessage] = useState('');
  const [actionId, setActionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [source, setSource] = useState<'api' | 'local'>('local');
  const [newCount, setNewCount] = useState(0);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const [rejectingSubmission, setRejectingSubmission] = useState<KycSubmission | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [approvingSubmission, setApprovingSubmission] = useState<KycSubmission | null>(null);
  const [rejectedDocumentIds, setRejectedDocumentIds] = useState<string[]>([]);
  const [documentReason, setDocumentReason] = useState('');
  const [previewDocument, setPreviewDocument] = useState<{
    submission: KycSubmission;
    document: KycDocument;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);

  const playPing = useCallback(() => {
    try {
      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(440, ctx.currentTime + 0.3);
      gain.gain.setValueAtTime(0.4, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.5);
    } catch {}
  }, []);

  const loadSubmissions = useCallback((isPolling = false) =>
    apiGet('/backoffice/kyc')
      .then((response: KycSubmission[]) => {
        const list = Array.isArray(response) ? response : (response as { data?: KycSubmission[] }).data ?? [];
        if (isPolling && knownIdsRef.current.size > 0) {
          const incoming = list.filter((s) => s.status === 'SUBMITTED');
          const newOnes = incoming.filter((s) => !knownIdsRef.current.has(s.id));
          if (newOnes.length > 0) {
            setNewCount((n) => n + newOnes.length);
            playPing();
            if ('Notification' in window && Notification.permission === 'granted') {
              new Notification('Nouvelle demande KYC', {
                body: `${newOnes.length} nouvelle(s) demande(s) en attente de vérification.`,
                icon: '/favicon.ico',
              });
            }
          }
        }
        knownIdsRef.current = new Set(list.map((s) => s.id));
        setSubmissions(list);
        setSource('api');
        setApiError(null);
      })
      .catch((err: unknown) => {
        setSubmissions([]);
        setSource('local');
        setApiError(err instanceof Error ? err.message : 'Impossible de contacter l\'API KYC.');
      }), [playPing]);

  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
    loadSubmissions().finally(() => setLoading(false));
    const interval = setInterval(() => loadSubmissions(true), 30_000);
    return () => clearInterval(interval);
  }, [loadSubmissions]);

  const openRejectModal = (submission: KycSubmission) => {
    setRejectingSubmission(submission);
    setRejectionReason(submission.documents?.filter(doc => doc.reviewStatus === 'REJECTED').map(doc => doc.reviewReason ?? '').join('; ').slice(0,500) ?? '');
    setRejectedDocumentIds(submission.documents?.filter(doc => doc.reviewStatus === 'REJECTED').map(doc => doc.id) ?? []);
    setMessage('');
  };

  const closeRejectModal = () => {
    if (actionId) return;
    setRejectingSubmission(null);
    setRejectionReason('');
  };

  const reviewSubmission = async (
    submission: KycSubmission,
    status: 'APPROVED' | 'REJECTED',
    options?: { reason?: string },
  ) => {
    const normalizedReason = status === 'REJECTED' ? options?.reason?.trim() : undefined;

    if (status === 'REJECTED' && (!normalizedReason || normalizedReason.length < 10 || !rejectedDocumentIds.length)) {
      setMessage('Choisissez les pièces à corriger et donnez un motif précis (10 caractères minimum).');
      return;
    }

    setActionId(submission.id);
    setMessage('');

    try {
      const updated = await apiPatch(`/backoffice/kyc/${submission.id}/review`, {
        status,
        ...(status === 'REJECTED' ? { rejectionReason: normalizedReason, rejectedDocumentIds } : { userType: 'CLIENT' }),
      });
      setSubmissions((current) => current.map((item) => (item.id === submission.id ? updated : item)));
      setRejectingSubmission(null);
      setRejectionReason('');
      setApprovingSubmission(null);

      setMessage(status === 'APPROVED' ? 'KYC approuvé.' : 'KYC rejeté.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Action impossible');
    } finally {
      setActionId(null);
    }
  };

  const allVerified = (submission: KycSubmission) => {
    const required = submission.documentType?.toLowerCase().includes('passeport') || submission.documentType?.toLowerCase().includes('passport') ? ['FRONT','SELFIE'] : ['FRONT','BACK','SELFIE'];
    return Boolean(submission.documents?.length && required.every(side => submission.documents?.some(doc => doc.side === side)) && submission.documents.every(doc => doc.verifiedForReviewer));
  };
  const verifyDocument = async (status: 'VERIFIED' | 'REJECTED') => {
    if (!previewDocument || actionId) return;
    if (status === 'REJECTED' && documentReason.trim().length < 10) { setMessage('Précisez ce qui doit être corrigé sur cette pièce.'); return; }
    const { submission, document } = previewDocument;
    setActionId(submission.id);
    try {
      const updated = await apiPatch(`/backoffice/kyc/${submission.id}/documents/${document.id}/review`, { status, ...(status === 'REJECTED' ? { reason: documentReason.trim() } : {}) });
      const merge = (item: KycSubmission) => ({ ...item, documents: item.documents?.map(doc => doc.id === document.id ? { ...doc, ...updated } : doc) });
      setSubmissions(current => current.map(item => item.id === submission.id ? merge(item) : item));
      setPreviewDocument(previous => previous ? { submission: merge(previous.submission), document: { ...previous.document, ...updated } } : null);
      setMessage(status === 'VERIFIED' ? 'Pièce vérifiée.' : 'Pièce à corriger : motif enregistré.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Vérification impossible'); }
    finally { setActionId(null); }
  };

  const openDocumentPreview = async (submission: KycSubmission, document: KycDocument) => {
    setPreviewReady(false);
    setDocumentReason(document.reviewReason ?? '');
    // Si fileUrl est un placeholder base64, on recharge via l'endpoint détail
    if (document.fileUrl?.startsWith('[base64:')) {
      setPreviewLoading(true);
      try {
        const fullDoc: KycDocument = await apiGet(`/backoffice/kyc/${submission.id}/documents/${document.id}`);
        setPreviewDocument({ submission, document: { ...document, ...fullDoc } });
      } catch {
        setPreviewDocument({ submission, document });
      } finally {
        setPreviewLoading(false);
      }
    } else {
      setPreviewDocument({ submission, document });
    }
  };

  const movePreview = (direction: -1 | 1) => {
    if (!previewDocument?.submission.documents?.length) return;

    const documents = previewDocument.submission.documents;
    const currentIndex = documents.findIndex((document) => document.id === previewDocument.document.id);
    const nextIndex = (currentIndex + direction + documents.length) % documents.length;

    void openDocumentPreview(previewDocument.submission, documents[nextIndex]);
  };

  const filteredSubmissions = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const forUser = focusedUserId ? submissions.filter(submission => submission.userId === focusedUserId || submission.user?.id === focusedUserId) : submissions;
    const byStatus =
      statusFilter === 'ALL'
        ? forUser
        : forUser.filter((submission) => submission.status === statusFilter);

    if (!normalized) return byStatus;

    return byStatus.filter((submission) =>
      [
        submission.id,
        submission.status,
        submission.documentType,
        submission.user?.name,
        submission.user?.phone,
        submission.rejectionReason,
      ]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(normalized)),
    );
  }, [query, statusFilter, submissions, focusedUserId]);

  const stats = useMemo(() => {
    const pending = submissions.filter((item) => item.status === 'SUBMITTED').length;
    const approved = submissions.filter((item) => item.status === 'APPROVED').length;
    const rejected = submissions.filter((item) => item.status === 'REJECTED').length;
    const readyRate = submissions.length ? Math.round((approved / submissions.length) * 100) : 0;

    return [
      { label: 'Soumissions', value: submissions.length.toString(), detail: `${filteredSubmissions.length} visibles` },
      { label: 'À vérifier', value: pending.toString(), detail: 'File d\'attente' },
      { label: 'Approuvées', value: approved.toString(), detail: `${readyRate}% du total` },
      { label: 'Rejetées', value: rejected.toString(), detail: 'Avec motif client' },
    ];
  }, [filteredSubmissions.length, submissions]);

  return (
    <AdminShell title="KYC" breadcrumb="KYC">
      <div className="space-y-5">
        {businessReturnPath && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4 text-sm"><p>Terminez la vérification de l’identité, puis revenez au dossier professionnel pour activer l’accès.</p><a className="font-semibold underline" href={businessReturnPath}>Retour au dossier professionnel</a>{focusedUserId && <button type="button" className="underline" onClick={() => setFocusedUserId('')}>Voir tous les clients</button>}</div>}
        <Card>
          <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
                <ShieldCheck size={22} />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-2xl font-black text-foreground">Revue KYC</h2>
                  <Badge tone={source === 'api' ? 'green' : 'orange'}>
                    {source === 'api' ? 'API connectée' : 'Secours local'}
                  </Badge>
                  {newCount > 0 && (
                    <button
                      onClick={() => { setNewCount(0); setStatusFilter('SUBMITTED'); }}
                      className="animate-pulse rounded-full bg-orange-500 px-3 py-1 text-xs font-black text-white"
                    >
                      +{newCount} nouvelle{newCount > 1 ? 's' : ''}
                    </button>
                  )}
                </div>
                <p className="mt-1 text-sm font-medium leading-6 text-muted-foreground">
                  Contrôle des documents clients, décision rapide et traçabilité des motifs de rejet.
                </p>
                {message && <p className="mt-2 text-sm font-bold text-foreground">{message}</p>}
                {apiError && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2">
                    <span className="mt-0.5 shrink-0 text-red-500">⚠</span>
                    <p className="text-sm font-bold text-red-600 dark:text-red-400">{apiError}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex w-full flex-col gap-3 sm:flex-row lg:w-auto">
              <label className="relative min-w-0 sm:w-80">
                <Search className="pointer-events-none absolute left-3 top-2.5 text-muted-foreground" size={18} />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="pl-10"
                  placeholder="Rechercher client, référence, motif"
                />
              </label>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {kycStatusFilters.map((filter) => {
                const active = statusFilter === filter.value;
                const count =
                  filter.value === 'ALL'
                    ? submissions.length
                    : submissions.filter((submission) => submission.status === filter.value).length;

                return (
                  <Button
                    key={filter.value}
                    type="button"
                    variant={active ? 'primary' : 'outline'}
                    onClick={() => setStatusFilter(filter.value)}
                    className="h-9"
                  >
                    {filter.label}
                    <span className={active ? 'text-primary-foreground/70' : 'text-muted-foreground'}>{count}</span>
                  </Button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {stats.map((stat) => (
            <Card key={stat.label}>
              <CardContent className="p-4">
                <p className="text-xs font-black uppercase text-muted-foreground">{stat.label}</p>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <p className="text-3xl font-black text-foreground">{stat.value}</p>
                  <p className="pb-1 text-xs font-bold text-muted-foreground">{stat.detail}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </section>

        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-xs font-black uppercase text-muted-foreground">
                  <th className="px-5 py-3">Dossier</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Pièces</th>
                  <th className="px-4 py-3">Soumis</th>
                  <th className="px-4 py-3">Révisé</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-4 py-3">Motif</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredSubmissions.map((submission) => (
                  <tr key={submission.id} className="border-b border-border hover:bg-muted/40">
                    <td className="px-5 py-4">
                      <div className="font-black text-foreground">{submission.id.slice(0, 8).toUpperCase()}</div>
                      <div className="mt-1 text-xs font-bold text-muted-foreground">{submission.reviewedBy?.slice(0, 8) ?? 'Non assigné'}</div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <span className="grid h-9 w-9 place-items-center rounded-md bg-muted text-muted-foreground">
                          <UserRound size={17} />
                        </span>
                        <div>
                          <div className="font-bold text-foreground">{submission.user?.name ?? 'Client inconnu'}</div>
                          <div className="mt-1 text-xs font-semibold text-muted-foreground">{submission.user?.phone ?? submission.userId}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <Badge tone="blue">{submission.documentType ?? '-'}</Badge>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-2">
                        {submission.documents?.length
                          ? submission.documents.map((document) => (
                              <Button
                                key={document.id}
                                type="button"
                                variant="secondary"
                                onClick={() => openDocumentPreview(submission, document)}
                                disabled={previewLoading}
                                className="h-8 px-2 text-xs"
                              >
                                {document.verifiedForReviewer ? <Check size={14} className="text-green-600" /> : document.reviewStatus === 'REJECTED' ? <X size={14} className="text-red-600" /> : <FileText size={14} />}
                                {documentSideLabel(document.side)}
                                {document.verifiedForReviewer && <span className="text-green-600">Vérifié</span>}
                              </Button>
                            ))
                          : <span className="text-sm font-semibold text-muted-foreground">-</span>}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-sm font-semibold text-muted-foreground">{formatDate(submission.submittedAt ?? submission.createdAt)}</td>
                    <td className="px-4 py-4 text-sm font-semibold text-muted-foreground">{formatDate(submission.reviewedAt)}</td>
                    <td className="px-4 py-4">
                      <Badge tone={statusTone(submission.status)}>{statusLabel(submission.status)}</Badge>
                    </td>
                    <td className="w-[220px] px-4 py-4">
                      {submission.status === 'REJECTED' ? (
                        <p className="line-clamp-2 text-sm font-semibold leading-5 text-red-700">{submission.rejectionReason ?? '-'}</p>
                      ) : (
                        <span className="text-sm font-semibold text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <Button
                          disabled={actionId === submission.id || submission.status !== 'SUBMITTED' || !allVerified(submission)}
                          onClick={() => { setApprovingSubmission(submission); setMessage(''); }}
                          className="h-9"
                          title="Approuver"
                        >
                          {actionId === submission.id ? <Loader2 className="animate-spin" size={16} /> : <Check size={16} />}
                          Approuver
                        </Button>
                        <Button
                          disabled={actionId === submission.id || submission.status !== 'SUBMITTED'}
                          onClick={() => openRejectModal(submission)}
                          variant="danger"
                          className="h-9"
                          title="Rejeter"
                        >
                          <X size={16} />
                          Rejeter
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}

                {!loading && !filteredSubmissions.length && (
                  <tr>
                    <td colSpan={9} className="py-12 text-center font-semibold text-muted-foreground">
                      {apiError
                        ? 'Erreur API — vérifiez la connexion ou les permissions admin.'
                        : submissions.length
                          ? 'Aucun dossier ne correspond aux filtres.'
                          : 'Aucun dossier KYC reçu. Les envois de l\'app mobile apparaîtront ici.'}
                    </td>
                  </tr>
                )}

                {loading && (
                  <tr>
                    <td colSpan={9} className="py-12 text-center font-semibold text-muted-foreground">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="animate-spin" size={18} />
                        Chargement des dossiers KYC...
                      </span>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Dialog open={Boolean(rejectingSubmission)}>
        {rejectingSubmission && (
          <Card className="w-full max-w-xl">
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <Badge tone="red">Rejet KYC</Badge>
                <h3 className="mt-3 text-xl font-black text-foreground">
                  {rejectingSubmission.user?.name ?? 'Client inconnu'}
                </h3>
                <p className="mt-1 text-sm font-semibold text-muted-foreground">
                  {rejectingSubmission.user?.phone ?? rejectingSubmission.userId} -{' '}
                  {rejectingSubmission.id.slice(0, 8).toUpperCase()}
                </p>
              </div>
              <IconButton type="button" onClick={closeRejectModal} disabled={Boolean(actionId)} aria-label="Fermer">
                <X size={18} />
              </IconButton>
            </CardHeader>
            <CardContent>
              <fieldset className="mb-4 space-y-2"><legend className="mb-2 font-semibold">Pièces à corriger</legend>
                {rejectingSubmission.documents?.map(doc => <label key={doc.id} className="flex gap-2 text-sm"><input type="checkbox" checked={rejectedDocumentIds.includes(doc.id)} onChange={event => setRejectedDocumentIds(ids => event.target.checked ? [...ids, doc.id] : ids.filter(id => id !== doc.id))} />{documentSideLabel(doc.side)}{doc.reviewReason ? ` : ${doc.reviewReason}` : ''}</label>)}
              </fieldset>
              <label className="block">
                <span className="text-sm font-black text-foreground">Motif de rejet</span>
                <Textarea
                  value={rejectionReason}
                  onChange={(event) => setRejectionReason(event.target.value)}
                  rows={6}
                  maxLength={500}
                  autoFocus
                  placeholder="Ex : numéro illisible sur le recto ; nom ou numéro sur la feuille du selfie illisible. Précisez quoi reprendre."
                  className="mt-3 min-h-36"
                />
              </label>
              <div className="mt-3 flex items-center justify-between gap-4 text-xs font-bold text-muted-foreground">
                <span>Le motif sera visible côté client.</span>
                <span>{rejectionReason.length}/500</span>
              </div>
              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={closeRejectModal} disabled={Boolean(actionId)}>
                  Annuler
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => reviewSubmission(rejectingSubmission, 'REJECTED', { reason: rejectionReason })}
                  disabled={actionId === rejectingSubmission.id || rejectionReason.trim().length < 10 || !rejectedDocumentIds.length}
                >
                  {actionId === rejectingSubmission.id && <Loader2 className="animate-spin" size={16} />}
                  Confirmer le rejet
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </Dialog>

      {/* Confirmation de la vérification d’identité */}
      <Dialog open={Boolean(approvingSubmission)}>
        {approvingSubmission && (
          <Card className="w-full max-w-xl">
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <Badge tone="green">Approbation KYC</Badge>
                <h3 className="mt-3 text-xl font-black text-foreground">
                  {approvingSubmission.user?.name ?? 'Client inconnu'}
                </h3>
                <p className="mt-1 text-sm font-semibold text-muted-foreground">
                  {approvingSubmission.user?.phone ?? approvingSubmission.userId} —{' '}
                  {approvingSubmission.id.slice(0, 8).toUpperCase()}
                </p>
              </div>
              <IconButton type="button" onClick={() => setApprovingSubmission(null)} disabled={Boolean(actionId)} aria-label="Fermer">
                <X size={18} />
              </IconButton>
            </CardHeader>
            <CardContent>
              <p className="text-sm">Chaque pièce doit avoir été vérifiée par vous. Cette décision valide uniquement l’identité du client. Les accès agent et marchand exigent un dossier professionnel séparé.</p>
              <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button type="button" variant="outline" onClick={() => setApprovingSubmission(null)} disabled={Boolean(actionId)}>
                  Annuler
                </Button>
                <Button
                  type="button"
                  onClick={() => reviewSubmission(approvingSubmission, 'APPROVED', {})}
                  disabled={actionId === approvingSubmission.id || !allVerified(approvingSubmission)}
                >
                  {actionId === approvingSubmission.id && <Loader2 className="animate-spin" size={16} />}
                  Confirmer l&apos;approbation
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </Dialog>

      <Dialog open={Boolean(previewDocument)}>
        {previewDocument && (
          <Card className="max-h-[92vh] w-full max-w-6xl overflow-y-auto">
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <Badge tone="blue">Pièce {documentSideLabel(previewDocument.document.side)}</Badge>
                <h3 className="mt-3 text-xl font-black text-foreground">
                  {previewDocument.submission.user?.name ?? 'Client inconnu'}
                </h3>
                <p className="mt-1 text-sm font-semibold text-muted-foreground">
                  {previewDocument.submission.documentType ?? 'Document KYC'} -{' '}
                  {previewDocument.submission.id.slice(0, 8).toUpperCase()}
                </p>
              </div>
              <div className="flex gap-2">
                {(previewDocument.submission.documents?.length ?? 0) > 1 && (
                  <>
                    <IconButton type="button" onClick={() => movePreview(-1)} aria-label="Pièce précédente">
                      <ArrowLeft size={18} />
                    </IconButton>
                    <IconButton type="button" onClick={() => movePreview(1)} aria-label="Pièce suivante">
                      <ArrowRight size={18} />
                    </IconButton>
                  </>
                )}
                <a
                  href={previewDocument.document.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-bold text-foreground hover:bg-muted"
                >
                  <ExternalLink size={16} />
                  Ouvrir
                </a>
                <IconButton type="button" onClick={() => setPreviewDocument(null)} aria-label="Fermer">
                  <X size={18} />
                </IconButton>
              </div>
            </CardHeader>

            <div className="h-[42vh] min-h-[220px] bg-muted p-4">
              {isPdfDocument(previewDocument.document) ? (
                <iframe
                  title={`Pièce ${documentSideLabel(previewDocument.document.side)}`}
                  src={previewDocument.document.fileUrl}
                  onLoad={() => setPreviewReady(true)}
                  onError={() => setPreviewReady(false)}
                  className="h-full w-full rounded-lg border border-border bg-card"
                />
              ) : isImageDocument(previewDocument.document) ? (
                <div className="grid h-full place-items-center overflow-auto rounded-lg border border-border bg-card p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={previewDocument.document.fileUrl}
                  onLoad={() => setPreviewReady(true)}
                  onError={() => setPreviewReady(false)}
                    alt={`Pièce KYC ${documentSideLabel(previewDocument.document.side)}`}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
              ) : (
                <div className="grid h-full place-items-center rounded-lg border border-border bg-card p-8 text-center">
                  <div>
                    <p className="text-lg font-black text-foreground">Aperçu indisponible</p>
                    <p className="mt-2 max-w-md text-sm font-semibold leading-6 text-muted-foreground">
                      Ce fichier ne ressemble pas à une image ou un PDF. Ouvrez-le dans un nouvel onglet pour le vérifier.
                    </p>
                  </div>
                </div>
              )}
            </div>
            {previewDocument.submission.status === 'SUBMITTED' && <div className="space-y-3 border-t border-border p-4">
              <p className="text-sm font-semibold">{previewDocument.document.verifiedForReviewer ? '✓ Pièce vérifiée' : 'Vérification manuelle de cette pièce'}</p>
              <Button type="button" disabled={Boolean(actionId) || !previewReady || previewLoading} onClick={() => void verifyDocument('VERIFIED')}><Check size={16} className="text-green-600" />Marquer cette pièce vérifiée</Button>
              <label className="block text-sm">Correction demandée pour cette pièce<Textarea value={documentReason} maxLength={500} onChange={event => setDocumentReason(event.target.value)} placeholder="Décrivez précisément le défaut : numéro illisible, photo floue, nom sur la feuille absent…" /></label>
              <Button type="button" variant="danger" disabled={Boolean(actionId) || documentReason.trim().length < 10} onClick={() => void verifyDocument('REJECTED')}>Marquer cette pièce à corriger</Button>
              <p role="status" className="text-sm">{message}</p>
            </div>}
          </Card>
        )}
      </Dialog>
    </AdminShell>
  );
}
