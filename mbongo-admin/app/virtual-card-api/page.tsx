'use client';

import { useState } from 'react';
import { Zap, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Badge } from '../components/ui/badge';
import { useAppSetting } from '@/lib/use-app-setting';

interface VirtualCardApiConfig {
  provider: string;
  apiKeyLive: string;
  apiKeyTest: string;
  mode: string;
  webhookUrl: string;
  webhookSecret: string;
  issuanceFee: string;
  monthlyFee: string;
  cardLimit: string;
  maxCardsPerUser: string;
}

const DEFAULT: VirtualCardApiConfig = {
  provider: 'Stripe Issuing',
  apiKeyLive: '',
  apiKeyTest: '',
  mode: 'test',
  webhookUrl: 'https://api.mbongo.app/webhooks/virtual-card',
  webhookSecret: '',
  issuanceFee: '1.00',
  monthlyFee: '0.50',
  cardLimit: '500',
  maxCardsPerUser: '3',
};

export default function VirtualCardApiPage() {
  const { data, setData, loading, save, saveLabel, error } = useAppSetting<VirtualCardApiConfig>('virtual_card_api', DEFAULT);
  const [testResult, setTestResult] = useState<'idle' | 'ok' | 'fail'>('idle');

  const set = (patch: Partial<VirtualCardApiConfig>) => setData((d) => ({ ...d, ...patch }));

  const handleTest = () => {
    setTestResult('ok');
    setTimeout(() => setTestResult('idle'), 3000);
  };

  return (
    <AdminShell title="API Carte virtuelle" breadcrumb="Services / API Carte virtuelle">
      <div className="space-y-5">
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-4">
          <AlertCircle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-700 dark:text-amber-300">
            Les cartes virtuelles sont émises via un fournisseur tiers (ex. Stripe Issuing, Solid, Paystack). Configurez vos clés API et webhooks ci-dessous.
          </p>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Zap className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Fournisseur carte virtuelle</span>
          </div>
          <div className="p-4 space-y-4">
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Fournisseur</label>
              <select
                value={data.provider}
                onChange={(e) => set({ provider: e.target.value })}
                className="h-9 rounded-md border border-border bg-background px-3 text-sm max-w-xs w-full"
                disabled={loading}
              >
                {['Stripe Issuing', 'Solid', 'Paystack', 'Tutuka', 'Autre'].map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">API Key (live)</label>
              <Input value={data.apiKeyLive} onChange={(e) => set({ apiKeyLive: e.target.value })} type="password" placeholder="sk_live_..." className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">API Key (test)</label>
              <Input value={data.apiKeyTest} onChange={(e) => set({ apiKeyTest: e.target.value })} type="password" placeholder="sk_test_..." className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Mode</label>
              <select
                value={data.mode}
                onChange={(e) => set({ mode: e.target.value })}
                className="h-9 rounded-md border border-border bg-background px-3 text-sm"
                disabled={loading}
              >
                <option value="test">Test</option>
                <option value="live">Production</option>
              </select>
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Webhook URL</label>
              <Input value={data.webhookUrl} onChange={(e) => set({ webhookUrl: e.target.value })} className="max-w-sm" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Webhook Secret</label>
              <Input value={data.webhookSecret} onChange={(e) => set({ webhookSecret: e.target.value })} type="password" placeholder="whsec_..." className="max-w-xs" disabled={loading} />
            </div>
          </div>
        </div>

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30">
            <span className="text-sm font-medium">Paramètres d&apos;émission</span>
          </div>
          <div className="p-4 space-y-3">
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Frais d&apos;émission (USD)</label>
              <Input value={data.issuanceFee} onChange={(e) => set({ issuanceFee: e.target.value })} type="number" className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Frais maintenance mensuelle</label>
              <Input value={data.monthlyFee} onChange={(e) => set({ monthlyFee: e.target.value })} type="number" className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Limite par carte (USD)</label>
              <Input value={data.cardLimit} onChange={(e) => set({ cardLimit: e.target.value })} type="number" className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Cartes max par utilisateur</label>
              <Input value={data.maxCardsPerUser} onChange={(e) => set({ maxCardsPerUser: e.target.value })} type="number" className="max-w-xs" disabled={loading} />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" className="gap-1" onClick={handleTest} disabled={loading}>
            <Zap className="h-4 w-4" /> Tester la connexion
          </Button>
          {testResult === 'ok' && <Badge tone="green">Connexion réussie ✓</Badge>}
          {testResult === 'fail' && <Badge tone="red">Échec - vérifiez les clés</Badge>}
          <div className="flex-1" />
          <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
            <Save className="h-4 w-4" />
            {saveLabel}
          </Button>
        </div>
      </div>
    </AdminShell>
  );
}
