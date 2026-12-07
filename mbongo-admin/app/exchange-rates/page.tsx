'use client';

import { useEffect, useState } from 'react';
import { TrendingUp, RefreshCw, Save, AlertCircle } from 'lucide-react';

import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { apiGet, apiPatch } from '@/lib/api';
import { ExchangeRatesSettings } from '../currencies/ExchangeRatesSettings';

type RateRow = { id: string; from: string; to: string; rate: number; label: string; enabled: boolean; updatedAt: string };

export default function ExchangeRatesPage() {
  const [rates, setRates] = useState<RateRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiGet('/backoffice/exchange-rates')
      .then((rows: RateRow[]) => setRates(rows))
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (row: RateRow) => {
    setSaving(row.id);
    try {
      const updated = await apiPatch(`/backoffice/exchange-rates/${row.id}`, { rate: row.rate, rateLabel: row.label });
      setRates((prev) => prev.map((r) => r.id === updated.id ? { ...r, ...updated } : r));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(null);
    }
  };

  return (
    <AdminShell title="Taux de change" breadcrumb="Finances / Taux de change">
      <div className="space-y-5">
        <ExchangeRatesSettings onSaved={() => { apiGet('/backoffice/exchange-rates').then(setRates).catch((err: Error) => setError(err.message)); }} />
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Équivalences au taux de référence. Les taux d’achat et de vente s’appliquent aux opérations de change.
          </p>
          <Button variant="outline" size="sm" className="gap-1" onClick={() => { setLoading(true); apiGet('/backoffice/exchange-rates').then(setRates).finally(() => setLoading(false)); }}>
            <RefreshCw className="h-4 w-4" /> Rafraîchir
          </Button>
        </div>

        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Devises et taux</span>
          </div>
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">Chargement...</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/20">
                  {['De', 'Vers', 'Taux', 'Libellé', 'Statut', 'Mis à jour', ''].map((h) => (
                    <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rates.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3 font-mono font-bold">{row.from}</td>
                    <td className="px-4 py-3 font-mono font-bold">{row.to}</td>
                    <td className="px-4 py-3">
                      <Input
                        type="number"
                        disabled={row.id === 'CDF' || row.id === 'USD'}
                        value={row.rate}
                        onChange={(e) => setRates((prev) => prev.map((r) => r.id === row.id ? { ...r, rate: parseFloat(e.target.value) || 0 } : r))}
                        className="w-32 h-7 text-sm font-mono"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Input
                        value={row.label}
                        disabled={row.id === 'CDF' || row.id === 'USD'}
                        onChange={(e) => setRates((prev) => prev.map((r) => r.id === row.id ? { ...r, label: e.target.value } : r))}
                        className="w-28 h-7 text-sm"
                      />
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={row.enabled ? 'green' : 'slate'}>{row.enabled ? 'Activée' : 'Désactivée'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {new Date(row.updatedAt).toLocaleDateString('fr-FR')}
                    </td>
                    <td className="px-4 py-3">
                      <Button size="sm" className="h-7 text-xs gap-1" onClick={() => handleSave(row)} disabled={saving === row.id || row.id === 'CDF' || row.id === 'USD'}>
                        <Save className="h-3 w-3" />
                        {saving === row.id ? '...' : 'OK'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
