'use client';

import { useEffect, useRef, useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { apiGet, apiPost, apiPut, apiPatch } from '@/lib/api';
import { DocumentViewer, type ProfessionalDocument } from './DocumentViewer';

type Policy = { role: string; enabled: boolean; conditions: string; documents: { id: string; label: string }[] };
type Application = { agent?: { id: string; code: string } | null; id: string; userId?: string; role: string; status: string; businessName: string; location: string; legacyApproval: boolean; policySnapshot: string; reviewReason?: string; user: { id?: string; name: string; phone: string; status?: string; kycSubmissions?: { status: string }[] }; documents: ProfessionalDocument[] };

export default function BusinessApplicationsPage() {
  const [applications, setApplications] = useState<Application[]>([]);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [selected, setSelected] = useState<Application | null>(null);
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const [documentReasons, setDocumentReasons] = useState<Record<string,string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [policyError, setPolicyError] = useState('');
  const [filter, setFilter] = useState('SUBMITTED');
  const [accepted, setAccepted] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const loadSequence = useRef(0);
  const selectedIdRef = useRef<string | null>(null);
  useEffect(() => { selectedIdRef.current = selected?.id ?? null; }, [selected?.id]);
  const feedbackRef = useRef<HTMLDivElement>(null);
  const [outcome, setOutcome] = useState<'success' | 'error' | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  function report(text: string, success = false) {
    setMessage(text); setOutcome(success ? 'success' : 'error');
    if (!previewId) requestAnimationFrame(() => { feedbackRef.current?.focus({ preventScroll: true }); feedbackRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
  }
  function beginAction() {
    ++loadSequence.current; setRefreshing(false); setBusy(true); setMessage(''); setOutcome(null);
  }
  function selectApplication(app: Application) {
    ++loadSequence.current; setRefreshing(false); selectedIdRef.current = app.id;
    window.history.replaceState(null, '', `/business-applications?application=${encodeURIComponent(app.id)}`);
    setSelected(app); setAgentSettings({ agentCode: '', dailyCashInLimit: '', dailyCashOutLimit: '' });
    setAccepted(false); setChecked(false); setReason(''); setMessage(''); setOutcome(null);
  }
  const [agentSettings, setAgentSettings] = useState({ agentCode: '', dailyCashInLimit: '', dailyCashOutLimit: '' });
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('application')) setFilter('ALL');
  }, []);
  async function load() {
    const sequence = ++loadSequence.current;
    setRefreshing(true);
    const requested = selectedIdRef.current ?? new URLSearchParams(window.location.search).get('application');
    const [apps, rules, detail] = await Promise.allSettled([
      apiGet(`/backoffice/business-applications?status=${filter}`),
      apiGet('/backoffice/business-applications/policies'),
      requested ? apiGet(`/backoffice/business-applications/${encodeURIComponent(requested)}`) : Promise.resolve(null),
    ]);
    if (sequence !== loadSequence.current) return;
    setRefreshing(false);
    if (apps.status === 'fulfilled') {
      setApplications(apps.value);
      setSelected(current => {
        const id = current?.id ?? requested;
        return (detail.status === 'fulfilled' && detail.value?.id === id ? detail.value : null) ?? apps.value.find((app: Application) => app.id === id) ?? current;
      });
    } else report(apps.reason instanceof Error ? apps.reason.message : 'Dossiers indisponibles');
    if (rules.status === 'fulfilled') setPolicies(rules.value); else setPolicyError(rules.reason instanceof Error ? rules.reason.message : 'Conditions indisponibles');
    if (detail.status === 'rejected') report(detail.reason instanceof Error ? detail.reason.message : 'Actualisation du dossier impossible');
  }
  useEffect(() => { void load(); }, [filter]);
  useEffect(() => {
    const refresh = () => { if (!busy && document.visibilityState === 'visible') void load(); };
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [busy, filter]);

  async function attach(requirementId: string, file?: File) {
    if (!selected || !file || busy) return;
    if (file.size > 2 * 1024 * 1024) { report('Pièce trop volumineuse : 2 Mo maximum.'); return; }
    beginAction();
    try {
      const body = new FormData(); body.append('file', file);
      const response = await fetch(`/api/proxy/backoffice/business-applications/${selected.id}/documents/${encodeURIComponent(requirementId)}`, { method: 'POST', body });
      const document = await response.json();
      if (!response.ok) throw new Error(Array.isArray(document.message) ? document.message.join(', ') : document.message || 'Pièce non enregistrée');
      const updated = { ...selected, documents: [...selected.documents.filter(item => item.requirementId !== requirementId), document] };
      setSelected(updated); setApplications(rows => rows.map(app => app.id === updated.id ? updated : app)); report('Pièce jointe enregistrée.', true);
    } catch (error) { report(error instanceof Error ? error.message : 'Envoi impossible'); }
    finally { setBusy(false); }
  }

  async function submitDraft() {
    if (!selected || busy) return;
    if (draftBlockers.length) { report(`Dossier incomplet : ${draftBlockers.join(' ')}`); return; }
    beginAction();
    try {
      const result = await apiPost(`/backoffice/business-applications/${selected.id}/submit`, { accepted });
      if (result.status !== 'SUBMITTED') throw new Error('La soumission n’a pas été confirmée. Actualisez le dossier avant de réessayer.');
      const submitted = { ...selected, status: 'SUBMITTED' };
      setSelected(submitted); setApplications(rows => rows.map(app => app.id === submitted.id ? submitted : app));
      setAccepted(false); setFilter('SUBMITTED');
      report('Dossier transmis pour vérification des pièces et décision finale.', true);
    } catch (error) { report(error instanceof Error ? error.message : 'Soumission impossible'); }
    finally { setBusy(false); }
  }

  async function decide(decision: 'APPROVE' | 'REJECT') {
    if (!selected || busy) return;
    if (decision === 'APPROVE' && activationBlockers.length) { report(`Activation impossible : ${activationBlockers.join(' ')}`); return; }
    if (!reason.trim()) { report('Le motif de la décision est obligatoire.'); return; }
    beginAction();
    try {
      const result = await apiPost(`/backoffice/business-applications/${selected.id}/review`, { decision, reason: reason.trim(), documentsReviewed: checked,
        ...(selected.role === 'AGENT' && decision === 'APPROVE' ? {
          ...(agentSettings.dailyCashInLimit !== '' ? { dailyCashInLimit: Number(agentSettings.dailyCashInLimit.replace(',', '.')) } : {}),
          ...(agentSettings.dailyCashOutLimit !== '' ? { dailyCashOutLimit: Number(agentSettings.dailyCashOutLimit.replace(',', '.')) } : {}),
        } : {}),
      });
      const status = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
      if (result.status !== status) throw new Error('La décision n’a pas été confirmée. Actualisez le dossier avant de réessayer.');
      const reviewed = { ...selected, status, reviewReason: reason.trim() };
      setSelected(reviewed); setApplications(rows => rows.map(app => app.id === reviewed.id ? reviewed : app));
      setReason(''); setChecked(false); setFilter(status);
      report(decision === 'APPROVE' ? 'Dossier approuvé et accès professionnel activé.' : 'Dossier refusé. Le compte reste client.', true);
    } catch (error) { report(error instanceof Error ? error.message : 'Décision impossible'); }
    finally { setBusy(false); }
  }
  async function markDocument(documentId: string, status: 'VERIFIED' | 'REJECTED') {
    if (!selected || busy) return false;
    const reason = documentReasons[documentId]?.trim() ?? '';
    if (status === 'REJECTED' && reason.length < 10) { report('Décrivez précisément la correction à apporter à cette pièce.'); return false; }
    beginAction();
    try {
      const updated = await apiPatch(`/backoffice/business-applications/${selected.id}/documents/${documentId}/review`, { status, ...(status === 'REJECTED' ? { reason } : {}) });
      const merge = (app: Application) => ({ ...app, documents: app.documents.map(doc => doc.id === documentId ? { ...doc, ...updated } : doc) });
      setApplications(rows => rows.map(app => app.id === selected.id ? merge(app) : app)); setSelected(merge(selected));
      report(status === 'VERIFIED' ? 'Pièce vérifiée.' : 'Correction enregistrée pour cette pièce.', true);
      return true;
    } catch (error) { report(error instanceof Error ? error.message : 'Vérification impossible'); return false; }
    finally { setBusy(false); }
  }
  function openDocument(id: string) { setMessage(''); setOutcome(null); setPreviewId(id); }

  let snapshot: { conditions?: string; documents?: { id: string; label: string }[] } = {};
  try { snapshot = selected ? JSON.parse(selected.policySnapshot) : {}; } catch { /* Legacy approvals have no applicant attachments. */ }
  const missingDocuments = snapshot.documents?.filter(requirement => !selected?.documents.some(doc => doc.requirementId === requirement.id)) ?? [];
  const draftBlockers = [
    ...(!snapshot.documents?.length ? ['Les pièces exigées par la direction sont indisponibles.'] : []),
    ...missingDocuments.map(requirement => `Joignez « ${requirement.label} ».`),
    ...(!accepted ? ['Attestez avoir recueilli l’accord du client aux conditions.'] : []),
  ];
  const activationBlockers = [
    ...(selected?.user.status && selected.user.status !== 'ACTIVE' ? ['Le compte client doit être actif.'] : []),
    ...(selected?.user.kycSubmissions?.[0]?.status !== 'APPROVED' ? ['Faites approuver le KYC personnel du client, puis actualisez ce dossier.'] : []),
    ...(!snapshot.documents?.length ? ['Les pièces exigées par la direction sont indisponibles.'] : []),
    ...missingDocuments.map(requirement => `Pièce obligatoire absente : ${requirement.label}.`),
    ...(selected?.documents.filter(doc => !doc.verifiedForReviewer).map(doc => `Vérifiez la pièce « ${snapshot.documents?.find(requirement => requirement.id === doc.requirementId)?.label ?? doc.fileName} » avec votre compte administrateur.`) ?? []),
    ...(!reason.trim() ? ['Renseignez le motif de la décision.'] : []),
    ...(!checked ? ['Cochez la confirmation de vérification des pièces et de l’identité.'] : []),
    ...(['dailyCashInLimit', 'dailyCashOutLimit'] as const).filter(field => agentSettings[field] !== '' && !/^\d+(?:[.,]\d{1,2})?$/.test(agentSettings[field])).map(field => `${field === 'dailyCashInLimit' ? 'Le plafond des dépôts' : 'Le plafond des retraits'} doit être un nombre positif ou nul avec deux décimales maximum.`),
  ];
  const feedback = <div ref={feedbackRef} tabIndex={-1} aria-label="Résultat du dossier" role={outcome === 'error' ? 'alert' : 'status'} aria-live="polite" className={message ? `my-4 rounded-xl border p-4 text-sm font-medium ${outcome === 'error' ? 'border-red-300 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100' : 'border-green-300 bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100'}` : ''}>{message}</div>;
  const returnPath = selected ? `/business-applications?application=${encodeURIComponent(selected.id)}` : '/business-applications';
  const kycLink = selected ? `/kyc?userId=${encodeURIComponent(selected.userId ?? selected.user.id ?? '')}&returnTo=${encodeURIComponent(returnPath)}` : '/kyc';
  return <AdminShell title="Accès agent et marchand" breadcrumb="Sécurité / Dossiers professionnels">
    <div className="space-y-6">
      <section className="rounded-xl border border-border bg-card p-6">
        <h2 className="text-xl font-bold">Client par défaut, accès professionnel sur validation</h2>
        <p className="mt-2 text-sm text-muted-foreground">La soumission d’un dossier ne crée aucun droit agent ou marchand. L’activation exige une décision de la direction, des pièces complètes et un KYC approuvé.</p>
        {!selected && feedback}
        <button type="button" disabled={busy || refreshing} onClick={() => void load()} className="mt-3 rounded-lg border px-4 py-2">{refreshing ? 'Actualisation…' : 'Actualiser les dossiers'}</button>
      </section>
      <section className="grid gap-5 xl:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-lg font-semibold">Demandes récentes</h2>
          <label className="mt-3 block text-sm">Statut des dossiers<select value={filter} disabled={busy} onChange={event => { window.history.replaceState(null, '', '/business-applications'); setFilter(event.target.value); setSelected(null); setMessage(''); }} className="ml-2 rounded-lg border bg-background p-2"><option value="SUBMITTED">En attente, les plus anciens d’abord</option><option value="DRAFT">Brouillons</option><option value="ALL">Historique récent</option><option value="APPROVED">Approuvés</option><option value="REJECTED">Refusés</option></select></label>
          <p className="mt-2 text-xs text-muted-foreground">100 dossiers maximum par liste. Après traitement, les demandes suivantes deviennent visibles.</p>
          {!applications.length && <p className="py-4 text-sm">Aucun dossier disponible.</p>}
          <div className="mt-4 space-y-3">{applications.map(app => <button key={app.id} disabled={busy} type="button" onClick={() => selectApplication(app)} className="block w-full rounded-lg border border-border p-3 text-left">
            <strong>{app.user.name} · {app.role === 'AGENT' ? 'Agent' : 'Marchand'}</strong>
            <span className="block text-sm">{app.businessName} · {app.status}</span>
            {app.legacyApproval && <span className="block text-xs text-muted-foreground">Activation administrative antérieure conservée</span>}
          </button>)}</div>
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          {!selected ? <p>Sélectionnez un dossier pour examiner les pièces.</p> : <>
            <h2 className="text-lg font-semibold">{selected.businessName}</h2>
            <p>{selected.user.name} · {selected.user.phone}</p><p>{selected.location}</p>
            <p className="mt-3 rounded-lg bg-muted p-3 text-sm">KYC personnel : <strong>{selected.user.kycSubmissions?.[0]?.status === 'APPROVED' ? 'Approuvé' : 'À finaliser'}</strong> · <a className="underline" href={kycLink}>Ouvrir la vérification KYC</a></p>
            {selected.status === 'APPROVED' && <div role="status" className="mt-4 rounded-xl border border-green-300 bg-green-50 p-4 text-green-900 dark:bg-green-950 dark:text-green-100"><h3 className="font-bold">{selected.role === 'AGENT' ? 'Accès agent activé' : 'Accès marchand activé'}</h3><p className="mt-2 text-sm">La validation est enregistrée. Le client retrouve cet accès dans « Mon statut et mon activité » après actualisation de son application.</p>{selected.agent && <p className="mt-2 text-sm font-bold">Code agent : {selected.agent.code}</p>}<a className="mt-2 inline-block text-sm underline" href={selected.role === 'AGENT' ? '/agents' : '/merchants'}>Consulter les comptes {selected.role === 'AGENT' ? 'agents' : 'marchands'}</a></div>}
            <p className="mt-4 whitespace-pre-wrap text-sm">{snapshot.conditions}</p>
            <ol className="my-5 grid grid-cols-3 gap-2 text-center text-xs"><li className="rounded-lg bg-muted p-3">1 · Pièces jointes</li><li className="rounded-lg bg-muted p-3">2 · Vérification KYC</li><li className="rounded-lg bg-muted p-3">3 · Validation et accès</li></ol>
            {selected.status === 'DRAFT' && <div className="space-y-4 rounded-xl border p-4">
              <h3 className="font-semibold">Compléter le dossier</h3>
              <p className="text-xs text-muted-foreground">PDF, JPEG ou PNG · 2 Mo maximum par pièce. Le client peut aussi compléter ce même dossier depuis son application.</p>
              {snapshot.documents?.map(requirement => <label key={requirement.id} className="block text-sm font-medium">{requirement.label}
                <span className="ml-2 text-xs text-muted-foreground">{selected.documents.some(doc => doc.requirementId === requirement.id) ? 'Jointe ✓' : 'Obligatoire'}</span>
                <input type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy} onChange={event => { void attach(requirement.id, event.target.files?.[0]); event.target.value = ''; }} className="mt-2 block w-full rounded-lg border p-2 text-xs" />
              </label>)}
              <label className="flex gap-2 text-sm"><input type="checkbox" checked={accepted} disabled={busy} onChange={event => setAccepted(event.target.checked)} />J’atteste avoir recueilli l’accord du client aux conditions affichées.</label>
              {draftBlockers.length > 0 && <ul aria-label="Étapes avant soumission" className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">{draftBlockers.map(item => <li key={item}>{item}</li>)}</ul>}
              <button type="button" disabled={busy} onClick={() => void submitDraft()} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">{busy ? 'Enregistrement…' : 'Soumettre pour validation'}</button>
            </div>}
            <ul className="my-4 space-y-2">{selected.documents.map(doc => <li key={doc.id}>
              <button type="button" className="rounded-lg border px-3 py-2 text-sm" onClick={() => openDocument(doc.id)}>Visualiser · {snapshot.documents?.find(item => item.id === doc.requirementId)?.label ?? 'Pièce jointe'} : {doc.fileName}</button>
              {doc.verifiedForReviewer && <span className="ml-2 font-semibold text-green-600">✓ Vérifié</span>}
              {doc.reviewStatus === 'REJECTED' && <p className="text-sm text-red-600">À corriger : {doc.reviewReason}</p>}
              {selected.status === 'SUBMITTED' && <div className="my-2 space-y-2">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(doc.verifiedForReviewer)} onChange={() => openDocument(doc.id)} disabled={busy} />Visualiser et vérifier cette pièce</label>
                <label className="block text-sm">Correction demandée pour {snapshot.documents?.find(item => item.id === doc.requirementId)?.label ?? doc.fileName}<input maxLength={500} value={documentReasons[doc.id] ?? ''} onChange={event => setDocumentReasons(previous => ({ ...previous, [doc.id]: event.target.value }))} className="mt-1 block w-full rounded-lg border bg-background p-2" /></label>
                <button type="button" disabled={busy || (documentReasons[doc.id]?.trim().length ?? 0) < 10} onClick={() => void markDocument(doc.id, 'REJECTED')} className="rounded-lg border px-3 py-2 text-sm">Marquer à corriger</button>
              </div>}

            </li>)}</ul>
            {selected.status === 'SUBMITTED' && !selected.legacyApproval ? <>
              {selected.role === 'AGENT' && <fieldset className="my-4 space-y-3 rounded-xl border p-4"><legend className="px-2 text-sm font-semibold">Configuration à l’activation</legend>
                <p className="text-xs text-muted-foreground">Un champ vide conserve les plafonds existants. Pour un nouvel agent : plafonds de 5 000 000 CDF.</p>
                <p className="rounded-lg bg-muted p-3 text-sm">Code agent attribué automatiquement : <strong>CDC-MBG-AGT-000001</strong>, puis le numéro suivant. La fiche existante conserve son code.</p>
                {(['dailyCashInLimit', 'dailyCashOutLimit'] as const).map(field => <label key={field} className="block text-sm">{field === 'dailyCashInLimit' ? 'Plafond dépôts / jour (CDF)' : 'Plafond retraits / jour (CDF)'}<input type="number" min="0" step="0.01" value={agentSettings[field]} onChange={event => setAgentSettings(settings => ({ ...settings, [field]: event.target.value }))} className="mt-1 block w-full rounded-lg border bg-background p-2" /></label>)}
              </fieldset>}
              <label className="block text-sm font-medium">Motif de la décision<textarea maxLength={1000} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} className="mt-2 block w-full rounded-lg border bg-background p-3" /></label>
              <label className="my-4 flex gap-2 text-sm"><input type="checkbox" checked={checked} disabled={busy} onChange={event => setChecked(event.target.checked)} />J’ai vérifié toutes les pièces et l’identité du demandeur.</label>
              {activationBlockers.length > 0 ? <div className="my-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950 dark:text-amber-100"><h3 className="text-sm font-bold">À terminer avant l’activation</h3><ul aria-label="Étapes avant activation" className="mt-2 list-disc space-y-2 pl-5 text-sm">{activationBlockers.map(item => <li key={item}>{item}</li>)}</ul></div> : <p className="my-4 text-sm font-semibold text-green-700 dark:text-green-300">Dossier prêt : vous pouvez valider et activer l’accès.</p>}
              <div className="flex flex-wrap gap-3">
                <button type="button" disabled={busy} onClick={() => void decide('APPROVE')} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">{busy ? 'Enregistrement…' : 'Valider et activer'}</button>
                <button type="button" disabled={busy || !reason.trim()} onClick={() => void decide('REJECT')} className="rounded-lg border px-4 py-2 disabled:opacity-50">Refuser le dossier</button>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Le serveur contrôle les documents, les conditions actuelles, le KYC et vos droits. La validation de son propre dossier est interdite.</p>
            </> : <p className="text-sm">{selected.reviewReason ?? 'Le dossier n’est pas en attente de décision.'}</p>}
            {feedback}
          </>}
        </div>
      </section>
      <section className="rounded-xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">Conditions exigées par la direction</h2>
        <p className="mt-2 text-sm text-muted-foreground">Les demandes restent fermées sans conditions publiées. Modifier les conditions impose un nouveau dossier aux demandes non encore validées.</p>
        {policyError && <p role="alert">{policyError}</p>}
        <div className="mt-4 grid gap-5 lg:grid-cols-2">{policies.map(policy => <PolicyEditor key={policy.role} policy={policy} onSaved={updated => setPolicies(current => current.map(item => item.role === updated.role ? updated : item))} />)}</div>
      </section>
    </div>
    {selected && <DocumentViewer documents={selected.documents} activeId={previewId} label={doc => snapshot.documents?.find(item => item.id === doc.requirementId)?.label ?? doc.fileName} onSelect={openDocument} onClose={() => setPreviewId(null)} onVerify={id => markDocument(id, 'VERIFIED')} canReview={selected.status === 'SUBMITTED'} busy={busy} message={message} />}
  </AdminShell>;
}

function PolicyEditor({ policy, onSaved }: { policy: Policy; onSaved: (policy: Policy) => void }) {
  const [enabled, setEnabled] = useState(policy.enabled);
  const [conditions, setConditions] = useState(policy.conditions);
  const [documents, setDocuments] = useState(policy.documents.map(doc => doc.label).join('\n'));
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  async function save(event: React.FormEvent) {
    event.preventDefault(); if (busy) return;
    const labels = documents.split('\n').map(label => label.trim()).filter(Boolean);
    if (conditions.trim().length < 10 || labels.length < 1 || labels.length > 8) { setMessage('Définissez les conditions et entre 1 et 8 pièces obligatoires.'); return; }
    setBusy(true); setMessage('');
    try {
      const used = new Set<string>();
      const requirements = labels.map(label => {
        const existing = policy.documents.find(doc => doc.label === label && !used.has(doc.id));
        const id = existing?.id ?? crypto.randomUUID(); used.add(id);
        return { id, label };
      });
      const updated = await apiPut(`/backoffice/business-applications/policies/${policy.role}`, { enabled, conditions: conditions.trim(), documents: requirements });
      onSaved(updated);
      setMessage('Conditions enregistrées. Aucun compte n’a été activé automatiquement.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Enregistrement impossible'); }
    finally { setBusy(false); }
  }
  return <form onSubmit={save} className="space-y-3 rounded-lg border border-border p-4">
    <h3 className="font-bold">{policy.role === 'AGENT' ? 'Agent' : 'Marchand'}</h3>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={enabled} disabled={busy} onChange={event => setEnabled(event.target.checked)} />Ouvrir les demandes pour ce statut</label>
    <label className="block text-sm">Conditions de la direction<textarea required maxLength={4000} value={conditions} disabled={busy} onChange={event => setConditions(event.target.value)} className="mt-2 block min-h-28 w-full rounded-lg border bg-background p-2" /></label>
    <label className="block text-sm">Pièces obligatoires, une par ligne<textarea required value={documents} disabled={busy} onChange={event => setDocuments(event.target.value)} className="mt-2 block min-h-28 w-full rounded-lg border bg-background p-2" /></label>
    <p role="status" className="text-sm">{message}</p>
    <button type="submit" disabled={busy} className="rounded-lg border px-4 py-2">{busy ? 'Enregistrement…' : 'Enregistrer les conditions'}</button>
  </form>;
}
