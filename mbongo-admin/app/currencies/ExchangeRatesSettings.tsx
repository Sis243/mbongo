'use client';

import { useEffect, useState } from 'react';
import { apiGet, apiPut } from '@/lib/api';

type Rates = { referenceRate: number; buyRate: number; sellRate: number };
const fields = [
  ['referenceRate', 'Référence indicative', 'Équivalence affichée, sans opération de change.'],
  ['buyRate', 'Le client achète 1 USD', 'Montant en FC débité au client.'],
  ['sellRate', 'Le client vend 1 USD', 'Montant en FC crédité au client.'],
] as const;

export function ExchangeRatesSettings({ onSaved }: { onSaved: () => void }) {
  const [values, setValues] = useState({ referenceRate: '', buyRate: '', sellRate: '' });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function load() {
    setBusy(true);
    try {
      const rates: Rates | null = await apiGet('/backoffice/exchange-rates/configuration');
      if (rates === null) {
        setValues({ referenceRate: '', buyRate: '', sellRate: '' });
        setReady(true); setMessage('Aucun taux enregistré. Renseignez les trois taux pour activer le change.');
        return;
      }
      setValues({ referenceRate: String(rates.referenceRate), buyRate: String(rates.buyRate), sellRate: String(rates.sellRate) });
      setReady(true); setMessage('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Taux indisponibles'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !ready) return;
    const parsed = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, Number(value.trim().replace(',', '.'))])) as Rates;
    if (Object.values(parsed).some(rate => !Number.isFinite(rate) || rate <= 0 || Math.abs(rate * 100 - Math.round(rate * 100)) > 1e-6)) { setMessage('Saisissez trois taux positifs avec deux décimales maximum.'); return; }
    if (parsed.buyRate < parsed.sellRate) { setMessage('Le taux d’achat client doit être supérieur ou égal au taux de vente client.'); return; }
    setBusy(true); setMessage('');
    try { await apiPut('/backoffice/exchange-rates/configuration', parsed); setMessage('Les trois taux ont été enregistrés.'); onSaved(); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Enregistrement impossible'); }
    finally { setBusy(false); }
  }

  return <section className="rounded-2xl border border-border bg-card p-6">
    <h2 className="text-xl font-bold">Référence et change CDF / USD</h2>
    <p className="mt-2 text-sm text-muted-foreground">Tous les taux sont exprimés en FC pour 1 USD, du point de vue du client.</p>
    <form onSubmit={save} className="mt-5 space-y-4">
      <fieldset disabled={busy || !ready} className="grid gap-4 md:grid-cols-3">
        {fields.map(([key, label, help]) => <label key={key} className="space-y-2 text-sm font-medium">
          <span className="block">{label}</span>
          <input required inputMode="decimal" value={values[key]} onChange={event => setValues(previous => ({ ...previous, [key]: event.target.value }))} className="w-full rounded-lg border border-border bg-background p-3" />
          <span className="block text-xs text-muted-foreground">{help}</span>
        </label>)}
      </fieldset>
      <p role="status" className="text-sm">{message || (busy ? 'Chargement…' : '')}</p>
      {ready ? <button type="submit" disabled={busy} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50">{busy ? 'Enregistrement…' : 'Enregistrer les trois taux'}</button>
        : <button type="button" disabled={busy} onClick={() => void load()} className="rounded-lg border p-2">Réessayer le chargement</button>}
    </form>
  </section>;
}
