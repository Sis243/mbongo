'use client';

import { useEffect, useMemo, useState } from 'react';
import { AdminShell } from '../components/AdminShell';
import { Pill } from '../components/AdminWidgets';
import { ExchangeRatesSettings } from './ExchangeRatesSettings';
import { apiGet, apiPatch } from '@/lib/api';

type Currency = {
  id: string;
  country: string;
  name: string;
  code: string;
  symbol: string;
  rateLabel: string;
  rate: number;
  enabled: boolean;
  isDefault: boolean;
  roles: string[];
};

type CurrenciesResponse = {
  summary: {
    total: number;
    enabled: number;
    disabled: number;
    defaultCurrency: string;
  };
  currencies: Currency[];
};

const emptyData: CurrenciesResponse = {
  summary: { total: 0, enabled: 0, disabled: 0, defaultCurrency: '—' },
  currencies: [],
};

export default function CurrenciesPage() {
  const [data, setData] = useState<CurrenciesResponse>(emptyData);
  const [query, setQuery] = useState('');
  const [source, setSource] = useState<'api' | 'loading' | 'unavailable'>('loading');
  const [actionId, setActionId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editRate, setEditRate] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    apiGet('/backoffice/currencies')
      .then((response: CurrenciesResponse) => { setData(response); setSource('api'); })
      .catch(() => { setData(emptyData); setSource('unavailable'); setMessage('Devises indisponibles. Aucun taux de secours n’est affiché.'); });
  }, []);

  const currencies = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return data.currencies;
    return data.currencies.filter((c) =>
      [c.country, c.name, c.code, c.symbol].some((v) => v.toLowerCase().includes(normalized)),
    );
  }, [data.currencies, query]);

  async function toggleEnabled(currency: Currency, enabled: boolean) {
    setActionId(currency.id);
    setMessage('');
    try {
      const updated = (await apiPatch(`/backoffice/currencies/${currency.id}`, { isEnabled: enabled })) as Currency;
      setData((prev) => ({
        ...prev,
        summary: {
          ...prev.summary,
          enabled: prev.currencies.filter((c) => (c.id === currency.id ? enabled : c.enabled)).length,
          disabled: prev.currencies.filter((c) => !(c.id === currency.id ? enabled : c.enabled)).length,
        },
        currencies: prev.currencies.map((c) => c.id === currency.id ? { ...c, enabled: updated.enabled } : c),
      }));
      setMessage(`Devise ${currency.code} ${enabled ? 'activee' : 'desactivee'}.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Action impossible');
    } finally {
      setActionId(null);
    }
  }

  function startEdit(currency: Currency) {
    setEditId(currency.id);
    setEditRate(String(currency.rate));
    setEditLabel(currency.rateLabel);
  }

  async function saveRate(currency: Currency) {
    const rate = parseFloat(editRate);
    if (!rate || rate <= 0) { setMessage('Taux invalide'); return; }
    setActionId(currency.id);
    setMessage('');
    try {
      const updated = (await apiPatch(`/backoffice/currencies/${currency.id}`, { rate, rateLabel: editLabel })) as Currency;
      setData((prev) => ({
        ...prev,
        currencies: prev.currencies.map((c) => c.id === currency.id ? { ...c, rate: updated.rate, rateLabel: updated.rateLabel } : c),
      }));
      setEditId(null);
      setMessage(`Taux de ${currency.code} mis à jour.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Mise à jour impossible');
    } finally {
      setActionId(null);
    }
  }

  return (
    <AdminShell title="Configurer la devise" breadcrumb="Configurer la devise">
      <div className="space-y-6">
        <ExchangeRatesSettings onSaved={() => { apiGet('/backoffice/currencies').then((response: CurrenciesResponse) => { setData(response); setSource('api'); }).catch(() => setMessage('Actualisez la liste des devises.')); }} />
        <section className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {[
            ['Total devises', data.summary.total],
            ['Actives', data.summary.enabled],
            ['Inactives', data.summary.disabled],
            ['Devise principale', data.summary.defaultCurrency],
          ].map(([label, value]) => (
            <article key={label} className="rounded-2xl border border-[#D8D8DC] bg-white p-5 shadow-sm shadow-slate-200/80">
              <p className="text-sm font-black uppercase text-[#111111]">{label}</p>
              <p className="mt-3 text-3xl font-black text-[#111111]">{value}</p>
            </article>
          ))}
        </section>

        <section className="rounded-2xl border border-[#D8D8DC] bg-white p-7 shadow-sm shadow-slate-200/80">
          <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-xl font-black">Devises disponibles</h2>
              <p className="mt-2 text-sm font-semibold text-[#5B6C83]">
                Source : {source === 'api' ? 'configuration enregistrée' : source === 'loading' ? 'chargement…' : 'indisponible'}
              </p>
              {message && <p className="mt-2 text-sm font-black text-[#111111]">{message}</p>}
            </div>
            <label className="flex min-h-14 flex-1 items-center gap-3 rounded-xl border border-[#D8D8DC] bg-[#F5F5F7] px-4 text-[#7C8CA3] xl:max-w-sm">
              <span className="text-xl">⌕</span>
              <input value={query} onChange={(e) => setQuery(e.target.value)} className="w-full bg-transparent outline-none placeholder:text-[#9CA3AF]" placeholder="Rechercher une devise" />
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] border-collapse text-left">
              <thead>
                <tr className="border-y border-[#D8D8DC] text-sm font-black uppercase text-[#111111]">
                  <th className="py-4">Pays</th>
                  <th>Nom | Code</th>
                  <th>Symbole</th>
                  <th>Taux / USD</th>
                  <th>Libelle</th>
                  <th>Role</th>
                  <th>Statut</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {currencies.map((currency, index) => (
                  <tr key={currency.id} className={`border-b border-[#E7EEF8] ${index % 2 ? 'bg-[#F5F5F7]' : 'bg-white'}`}>
                    <td className="py-5">
                      <span className="grid h-12 w-12 place-items-center rounded-full border border-[#D8D8DC] bg-[#F5F5F7] text-xs font-black text-[#111111] shadow-sm">
                        {currency.country}
                      </span>
                    </td>
                    <td className="font-bold text-[#5B6C83]">
                      <div className="flex items-center gap-3">
                        <span>{currency.name}</span>
                        {currency.isDefault && <Pill tone="blue">Défaut</Pill>}
                        {currency.enabled && <Pill tone="green">Actif</Pill>}
                      </div>
                      <div className="mt-2 font-black">{currency.code}</div>
                    </td>
                    <td className="font-black text-[#5B6C83]">{currency.symbol}</td>
                    <td>
                      {editId === currency.id ? (
                        <input
                          type="number"
                          className="w-24 rounded-lg border border-[#111111] px-2 py-1 text-sm font-black outline-none"
                          value={editRate}
                          onChange={(e) => setEditRate(e.target.value)}
                          min="0"
                          step="any"
                        />
                      ) : (
                        <span className="font-black text-[#111111]">{currency.rate}</span>
                      )}
                    </td>
                    <td className="font-bold text-[#5B6C83]">
                      {editId === currency.id ? (
                        <input
                          className="w-40 rounded-lg border border-[#D8D8DC] px-2 py-1 text-sm outline-none"
                          value={editLabel}
                          onChange={(e) => setEditLabel(e.target.value)}
                        />
                      ) : (
                        currency.rateLabel
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-2">
                        {currency.roles.map((role) => (
                          <Pill key={role} tone={role === 'Encaissement' ? 'green' : 'blue'}>{role}</Pill>
                        ))}
                      </div>
                    </td>
                    <td>
                      <div className="inline-flex overflow-hidden rounded shadow-sm">
                        <button
                          disabled={actionId === currency.id || currency.enabled}
                          onClick={() => toggleEnabled(currency, true)}
                          className={`px-5 py-3 font-black ${currency.enabled ? 'bg-[#111111] text-white' : 'bg-white text-[#5B6C83] ring-1 ring-[#D8D8DC] hover:bg-[#F5F5F7]'} disabled:cursor-not-allowed disabled:opacity-60`}
                        >
                          Activer
                        </button>
                        <button
                          disabled={actionId === currency.id || !currency.enabled || currency.isDefault}
                          onClick={() => toggleEnabled(currency, false)}
                          className={`border-l border-[#D8D8DC] px-5 py-3 font-black ${!currency.enabled ? 'bg-[#111111] text-white' : 'bg-white text-[#5B6C83] ring-1 ring-[#D8D8DC] hover:bg-[#FFF0F0]'} disabled:cursor-not-allowed disabled:opacity-60`}
                        >
                          Désactiver
                        </button>
                      </div>
                    </td>
                    <td className="text-right">
                      {editId === currency.id ? (
                        <div className="flex justify-end gap-2">
                          <button
                            disabled={actionId === currency.id}
                            onClick={() => saveRate(currency)}
                            className="rounded-xl bg-[#111111] px-4 py-2 font-black text-white disabled:opacity-60"
                          >
                            Sauvegarder
                          </button>
                          <button onClick={() => setEditId(null)} className="rounded-xl border border-[#D8D8DC] px-4 py-2 font-black text-[#5B6C83]">
                            Annuler
                          </button>
                        </div>
                      ) : (
                        <button
                          disabled={currency.id === 'CDF' || currency.id === 'USD'}
                          title={currency.id === 'CDF' || currency.id === 'USD' ? 'Utilisez le formulaire Référence et change ci-dessus' : 'Modifier le taux'}
                          onClick={() => startEdit(currency)}
                          className="grid h-10 w-10 place-items-center rounded-xl bg-[#111111] text-white ml-auto"
                        >
                          ✎
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
