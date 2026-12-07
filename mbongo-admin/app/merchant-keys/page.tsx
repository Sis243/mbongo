'use client';

import { useEffect, useState } from 'react';
import { Copy, Key, RefreshCw } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { apiGet, apiPost } from '@/lib/api';

type MerchantKey = {
  id: string;
  name: string | null;
  phone: string;
  merchantApiKeyPreview: string | null;
  createdAt: string;
};

export default function MerchantKeysPage() {
  const [merchants, setMerchants] = useState<MerchantKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [regenId, setRegenId] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<{ id: string; key: string } | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    apiGet('/backoffice/merchant/api-keys')
      .then((r) => setMerchants(r.merchants ?? []))
      .catch(() => setMsg('Erreur chargement'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const regenerate = async (userId: string) => {
    if (!confirm('Régénérer la clé API ? L\'ancienne clé sera immédiatement invalidée.')) return;
    setRegenId(userId);
    setMsg('');
    setNewKey(null);
    try {
      const r = await apiPost(`/backoffice/merchant/${userId}/regenerate-api-key`);
      setNewKey({ id: userId, key: r.key });
      setMsg('Clé régénérée. Copiez-la maintenant — elle ne sera plus affichée.');
      load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : 'Erreur');
    } finally {
      setRegenId(null);
    }
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    setMsg('Clé copiée dans le presse-papiers.');
  };

  return (
    <AdminShell title="Clés API marchands" breadcrumb="Marchands / Clés API">
      <div className="space-y-5">
        {msg && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 px-4 py-2 text-sm text-amber-700 dark:text-amber-300">
            {msg}
          </div>
        )}

        {newKey && (
          <div className="rounded-xl border border-green-200 bg-green-50 dark:bg-green-950/20 p-4">
            <p className="mb-2 text-sm font-bold text-green-700 dark:text-green-400">Nouvelle clé API générée :</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-lg bg-white dark:bg-black border border-border px-3 py-2 font-mono text-xs break-all">
                {newKey.key}
              </code>
              <button
                type="button"
                onClick={() => copy(newKey.key)}
                className="shrink-0 rounded-lg border border-border bg-card px-3 py-2 hover:bg-accent"
              >
                <Copy size={14} />
              </button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">⚠ Copiez cette clé maintenant. Elle ne sera plus visible après fermeture.</p>
          </div>
        )}

        <div className="rounded-xl border border-border overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/30">
            <div className="flex items-center gap-2">
              <Key size={15} className="text-muted-foreground" />
              <span className="text-sm font-semibold">Marchands ({merchants.length})</span>
            </div>
            <button
              type="button"
              onClick={load}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Actualiser
            </button>
          </div>
          {loading ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Chargement…</div>
          ) : merchants.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">Aucun marchand trouvé.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[700px]">
                <thead>
                  <tr className="border-b bg-muted/20">
                    {['Nom', 'Téléphone', 'Clé API (aperçu)', 'Inscrit le', 'Action'].map((h) => (
                      <th key={h} className="px-4 py-2 text-left text-xs font-semibold text-muted-foreground">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {merchants.map((m) => (
                    <tr key={m.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 font-medium">{m.name ?? '—'}</td>
                      <td className="px-4 py-3 text-muted-foreground">{m.phone}</td>
                      <td className="px-4 py-3">
                        {m.merchantApiKeyPreview ? (
                          <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs">{m.merchantApiKeyPreview}</code>
                        ) : (
                          <span className="text-xs text-muted-foreground italic">Aucune clé</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">
                        {new Date(m.createdAt).toLocaleDateString('fr-FR')}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          disabled={regenId === m.id}
                          onClick={() => regenerate(m.id)}
                          className="flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 text-xs font-bold hover:bg-accent disabled:opacity-50"
                        >
                          <RefreshCw size={11} className={regenId === m.id ? 'animate-spin' : ''} />
                          Régénérer
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
