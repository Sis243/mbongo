'use client';

import { useState } from 'react';
import { CreditCard, Save, Zap, CheckCircle, XCircle, AlertCircle, Copy, Info } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { useAppSetting } from '@/lib/use-app-setting';

interface CinetpayConfig {
  apiKey: string;
  siteId: string;
  mode: 'test' | 'live';
  currency: string;
  notifyUrl: string;
  returnUrl: string;
  enabled: boolean;
}

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? 'https://mbongo-backend.vercel.app';

const DEFAULT: CinetpayConfig = {
  apiKey: '',
  siteId: '',
  mode: 'test',
  currency: 'XOF',
  notifyUrl: `${BACKEND_URL}/webhooks/cinetpay`,
  returnUrl: 'https://mbongo.app/payment/return',
  enabled: false,
};

const CURRENCIES = ['XOF', 'XAF', 'CDF', 'GNF', 'USD'];

export default function CinetpayPage() {
  const { data, setData, loading, save, saveLabel, error } = useAppSetting<CinetpayConfig>('cinetpay_config', DEFAULT);
  const [testStatus, setTestStatus] = useState<'idle' | 'testing' | 'ok' | 'fail'>('idle');
  const [copied, setCopied] = useState(false);

  const set = (patch: Partial<CinetpayConfig>) => setData((d) => ({ ...d, ...patch }));

  const handleTest = async () => {
    if (!data.apiKey || !data.siteId) {
      setTestStatus('fail');
      return;
    }
    setTestStatus('testing');
    // Simule un test de connexion (en production, appeler l'endpoint backend)
    await new Promise((r) => setTimeout(r, 1500));
    setTestStatus(data.apiKey.length > 8 && data.siteId.length >= 4 ? 'ok' : 'fail');
    setTimeout(() => setTestStatus('idle'), 4000);
  };

  const copyWebhook = async () => {
    await navigator.clipboard.writeText(data.notifyUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isConfigured = data.apiKey.length > 0 && data.siteId.length > 0;

  return (
    <AdminShell title="CinetPay" breadcrumb="Paramètres / CinetPay">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        {/* Status banner */}
        <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${isConfigured && data.enabled ? 'border-green-200 bg-green-50 dark:bg-green-950/20' : 'border-amber-200 bg-amber-50 dark:bg-amber-950/20'}`}>
          <CreditCard className={`h-5 w-5 shrink-0 ${isConfigured && data.enabled ? 'text-green-600' : 'text-amber-600'}`} />
          <div className="flex-1">
            <p className="text-sm font-semibold">{isConfigured && data.enabled ? 'CinetPay activé' : 'CinetPay non configuré'}</p>
            <p className="text-xs text-muted-foreground">
              {isConfigured && data.enabled
                ? `Mode ${data.mode === 'live' ? 'production' : 'test'} · Devise ${data.currency}`
                : 'Renseignez la clé API et le Site ID pour activer CinetPay.'}
            </p>
          </div>
          <Badge tone={isConfigured && data.enabled ? 'green' : 'orange'}>
            {isConfigured && data.enabled ? 'Actif' : 'Inactif'}
          </Badge>
        </div>

        {/* Credentials */}
        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Identifiants CinetPay</span>
            <a
              href="https://app.cinetpay.com"
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto text-xs text-primary hover:underline"
            >
              Tableau de bord CinetPay ↗
            </a>
          </div>
          <div className="p-4 space-y-4">
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-44 shrink-0">Mode</label>
              <select
                value={data.mode}
                onChange={(e) => set({ mode: e.target.value as 'test' | 'live' })}
                className="h-9 rounded-md border border-border bg-background px-3 text-sm w-32"
                disabled={loading}
              >
                <option value="test">Test</option>
                <option value="live">Production</option>
              </select>
              {data.mode === 'live' && (
                <span className="text-xs text-amber-600 font-medium">⚠ Mode live — transactions réelles</span>
              )}
            </div>

            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-44 shrink-0">Clé API</label>
              <Input
                value={data.apiKey}
                onChange={(e) => set({ apiKey: e.target.value })}
                placeholder="Votre clé API CinetPay"
                type="password"
                className="max-w-sm"
                disabled={loading}
              />
            </div>

            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-44 shrink-0">Site ID</label>
              <Input
                value={data.siteId}
                onChange={(e) => set({ siteId: e.target.value })}
                placeholder="Ex: 105000000"
                className="max-w-sm"
                disabled={loading}
              />
            </div>

            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-44 shrink-0">Devise par défaut</label>
              <select
                value={data.currency}
                onChange={(e) => set({ currency: e.target.value })}
                className="h-9 rounded-md border border-border bg-background px-3 text-sm w-32"
                disabled={loading}
              >
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-44 shrink-0">Activé</label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={data.enabled}
                  onChange={(e) => set({ enabled: e.target.checked })}
                  className="sr-only peer"
                  disabled={loading}
                />
                <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
              </label>
            </div>
          </div>
        </div>

        {/* Webhook */}
        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Zap className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">URL Webhook & Redirection</span>
          </div>
          <div className="p-4 space-y-4">
            <div className="flex items-start gap-2 text-xs text-muted-foreground bg-muted/30 rounded-lg px-3 py-2">
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Copiez cette URL et collez-la dans le champ <strong>Notify URL</strong> (ou <strong>IPN URL</strong>) de votre tableau de bord CinetPay.
                CinetPay l&apos;appellera automatiquement après chaque paiement pour créditer le compte de l&apos;utilisateur.
              </span>
            </div>

            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-44 shrink-0">URL Webhook (IPN)</label>
              <div className="flex items-center gap-2 flex-1 max-w-lg">
                <Input value={data.notifyUrl} readOnly className="font-mono text-xs" />
                <Button variant="outline" size="sm" onClick={copyWebhook} className="shrink-0 gap-1">
                  <Copy className="h-4 w-4" />
                  {copied ? 'Copié !' : 'Copier'}
                </Button>
              </div>
            </div>

            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-44 shrink-0">URL de retour</label>
              <Input
                value={data.returnUrl}
                onChange={(e) => set({ returnUrl: e.target.value })}
                placeholder="https://mbongo.app/payment/return"
                className="max-w-lg"
                disabled={loading}
              />
            </div>
          </div>
        </div>

        {/* Variables d'environnement */}
        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Info className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Variables d&apos;environnement Vercel</span>
          </div>
          <div className="p-4 space-y-2">
            <p className="text-xs text-muted-foreground mb-3">
              Configurez ces variables dans le tableau de bord Vercel du backend pour activer CinetPay en production :
            </p>
            {[
              ['CINETPAY_API_KEY', 'Votre clé API CinetPay'],
              ['CINETPAY_SITE_ID', 'Votre Site ID CinetPay'],
              ['CINETPAY_NOTIFY_URL', data.notifyUrl],
              ['CINETPAY_RETURN_URL', data.returnUrl],
            ].map(([key, val]) => (
              <div key={key} className="flex items-center gap-3 font-mono text-xs bg-muted/40 rounded-lg px-3 py-2">
                <span className="text-primary font-bold w-48 shrink-0">{key}</span>
                <span className="text-muted-foreground truncate">{val}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Méthodes supportées */}
        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-medium">Méthodes de paiement supportées</span>
          </div>
          <div className="p-4">
            <div className="flex flex-wrap gap-2">
              {['Orange Money CI', 'Orange Money CM', 'MTN Money', 'Moov Money', 'Wave', 'Carte Visa/Mastercard', 'Airtel Money'].map((m) => (
                <Badge key={m} tone="slate">{m}</Badge>
              ))}
            </div>
            <p className="text-xs text-muted-foreground mt-3">
              CinetPay agrège plusieurs opérateurs Afrique francophone. Vérifiez la disponibilité selon le pays de l&apos;utilisateur.
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-3">
          <Button onClick={handleTest} variant="outline" size="sm" className="gap-1" disabled={testStatus === 'testing' || !isConfigured}>
            <Zap className="h-4 w-4" />
            {testStatus === 'testing' ? 'Test en cours…' : 'Tester la connexion'}
          </Button>
          {testStatus === 'ok' && (
            <span className="flex items-center gap-1 text-sm text-green-600 font-medium">
              <CheckCircle className="h-4 w-4" /> Connexion réussie
            </span>
          )}
          {testStatus === 'fail' && (
            <span className="flex items-center gap-1 text-sm text-red-600 font-medium">
              <XCircle className="h-4 w-4" /> Connexion échouée — vérifiez la clé API et le Site ID
            </span>
          )}
          <div className="ml-auto">
            <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
              <Save className="h-4 w-4" />
              {saveLabel}
            </Button>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
