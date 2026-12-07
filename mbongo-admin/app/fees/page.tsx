'use client';

import { useCallback, useEffect, useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { apiGet, apiPatch } from '@/lib/api';

type Fee = {
  id: string; title: string; fixedFee: number; percentFee: number;
  minAmount: number; maxAmount: number; dailyLimit: number; monthlyLimit: number;
  agentFixedCommission: number; agentPercentCommission: number; currency: string; isActive: boolean;
};
type Coverage = { id: string; operation: string; applied: boolean; agentCommission: boolean; detail: string; configured: boolean; isActive: boolean | null; configuration?: string };
type FeeDraft = Omit<Fee, 'fixedFee' | 'percentFee' | 'agentFixedCommission' | 'agentPercentCommission'> & {
  fixedFee: number | string; percentFee: number | string; agentFixedCommission: number | string; agentPercentCommission: number | string;
};
type FeesResponse = {
  fees: Fee[]; coverage?: Coverage[];
  collectedFees?: { currency: string; _sum: { fee: number | string | null }; _count: number }[];
};
const format = (value: number | string) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(Number(value));

function FeeSection({ fee, coverage, onSaved }: { fee: Fee; coverage?: Coverage; onSaved: (updated: Fee) => void }) {
  const [draft, setDraft] = useState<FeeDraft>(fee);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const community = ['tontine', 'money-request'].includes(fee.id);
  const disabled = busy || coverage?.applied === false;
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (disabled) return;
    setBusy(true); setMessage(''); setError('');
    try {
      const result = await apiPatch('/backoffice/fees/' + fee.id, {
        fixedFee: Number(draft.fixedFee), percentFee: Number(draft.percentFee), isActive: draft.isActive,
        ...(coverage?.agentCommission ? { agentFixedCommission: Number(draft.agentFixedCommission), agentPercentCommission: Number(draft.agentPercentCommission) } : {}),
      });
      if (!result.updated) throw new Error('La sauvegarde du tarif n’a pas été confirmée.');
      setDraft(result.updated); onSaved(result.updated as Fee); setMessage('Tarif enregistré.');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Enregistrement impossible.'); }
    finally { setBusy(false); }
  }
  const field = (key: 'fixedFee' | 'percentFee' | 'agentFixedCommission' | 'agentPercentCommission', label: string, percent = false) => (
    <label className="block space-y-2"><span className="text-sm font-semibold">{label} ({percent ? '%' : draft.currency})</span>
      <input type="number" min="0" max={community && percent ? '99.999999' : undefined} step={percent ? '0.000001' : '0.01'} required disabled={disabled}
        className="w-full rounded-xl border border-border bg-muted p-3" value={draft[key]} onChange={event => {
          setDraft(current => ({ ...current, [key]: event.target.value })); setMessage('');
        }} />
    </label>
  );
  return <form onSubmit={save} aria-label={fee.title} className="space-y-4 rounded-2xl border border-border bg-card p-6">
    <h2 className="text-xl font-bold">{fee.title}</h2>
    {coverage && <p className="text-sm text-muted-foreground">{coverage.detail}</p>}
    {community && <p className="text-sm">{fee.id === 'tontine' ? 'Le tarif est accepté par les membres et figé pour le cycle. Une modification concerne uniquement les nouveaux cercles Likelemba.' : 'Le tarif est figé lors de la création de la demande. Les demandes existantes gardent leurs frais.'}</p>}
    <div className="grid gap-4 md:grid-cols-2">{field('fixedFee', 'Frais fixes')}{field('percentFee', 'Frais en pourcentage', true)}</div>
    {coverage?.agentCommission && <fieldset className="space-y-3"><legend className="font-semibold">Commissions agents</legend>
      <div className="grid gap-4 md:grid-cols-2">{field('agentFixedCommission', 'Commission fixe agent')}{field('agentPercentCommission', 'Commission agent', true)}</div>
      <p className="text-sm text-muted-foreground">La commission agent est comptabilisée en CDF, y compris pour une opération en USD au taux de référence accepté. Elle constitue une charge distincte et ne prouve pas un versement bancaire à l’agent. Un devis dont la commission dépasse les frais collectés est refusé.</p>
    </fieldset>}
    <label className="flex gap-3"><input type="checkbox" checked={draft.isActive} disabled={disabled} onChange={event => setDraft(current => ({ ...current, isActive: event.target.checked }))} />Nouvelles opérations autorisées</label>
    {coverage?.applied === false && <p role="status">Tarification non raccordée : modification indisponible pour ce service.</p>}
    {error && <p role="alert" className="font-semibold text-red-600">{error}</p>}
    {message && <p role="status" className="font-semibold text-green-700">{message}</p>}
    <button type="submit" disabled={disabled} className="rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-50">{busy ? 'Enregistrement…' : 'Enregistrer le tarif'}</button>
  </form>;
}

export default function FeesPage() {
  const [data, setData] = useState<FeesResponse | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError(''); setData(null);
    try { setData(await apiGet('/backoffice/fees')); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Tarification indisponible.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return <AdminShell title="Frais et commissions" breadcrumb="Frais et commissions">
    <div className="space-y-6">
      <div className="flex items-center justify-between"><h1 className="text-2xl font-bold">Frais et commissions</h1><button onClick={() => void load()} disabled={loading}>Actualiser</button></div>
      {loading && <p role="status">Chargement des tarifs…</p>}
      {error && <div role="alert" className="rounded-xl border border-red-300 p-4"><p>{error}</p><button onClick={() => void load()}>Réessayer</button></div>}
      {data && <>
        <section className="rounded-2xl border border-border bg-card p-6">
          <h2 className="text-lg font-bold">Frais comptabilisés sur les opérations réussies</h2>
          <p className="mt-2 text-sm text-muted-foreground">Avant déduction des commissions agents et des coûts fournisseurs. Ces écritures ne constituent pas une preuve de règlement bancaire.</p>
          <div className="mt-4 grid gap-4 md:grid-cols-2">{['CDF', 'USD'].map(currency => {
            const total = data.collectedFees?.find(item => item.currency === currency);
            return <p key={currency} className="text-xl font-bold">{data.collectedFees ? format(total?._sum.fee ?? 0) + ' ' + currency : 'Total indisponible'}</p>;
          })}</div>
        </section>
        {data.coverage && <section className="overflow-x-auto rounded-2xl border border-border bg-card p-6">
          <h2 className="mb-4 text-lg font-bold">Application des tarifs par opération</h2>
          <table className="w-full text-left text-sm"><thead><tr><th className="p-2">Opération</th><th className="p-2">État</th><th className="p-2">Fonctionnement</th></tr></thead>
            <tbody>{data.coverage.map(item => <tr key={item.id} className="border-t border-border"><td className="p-2 font-semibold">{item.operation}</td>
              <td className="p-2">{item.configuration ?? (!item.applied ? 'Non raccordé' : item.isActive === false ? 'Désactivé' : item.configured ? 'Règle enregistrée' : 'Tarif de secours du service')}</td>
              <td className="p-2">{item.detail}</td></tr>)}</tbody>
          </table>
        </section>}
        {data.fees.map(fee => <FeeSection key={fee.id} fee={fee} coverage={data.coverage?.find(item => item.id === fee.id)} onSaved={updated => setData(current => current && ({
          ...current, fees: current.fees.map(item => item.id === updated.id ? updated : item),
          coverage: current.coverage?.map(item => item.id === updated.id ? { ...item, isActive: updated.isActive, configured: true } : item),
        }))} />)}
      </>}
    </div>
  </AdminShell>;
}
