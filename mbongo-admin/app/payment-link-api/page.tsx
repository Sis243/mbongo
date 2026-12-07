'use client';

import { Globe, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useAppSetting } from '@/lib/use-app-setting';

interface PaymentLinkConfig {
  provider: string;
  publicKey: string;
  secretKey: string;
  mode: string;
  successUrl: string;
  cancelUrl: string;
  webhookUrl: string;
  feePercent: string;
  minAmount: string;
  linkExpiryHours: string;
}

const DEFAULT: PaymentLinkConfig = {
  provider: 'Stripe',
  publicKey: '',
  secretKey: '',
  mode: 'test',
  successUrl: 'https://mbongo.app/payment/success',
  cancelUrl: 'https://mbongo.app/payment/cancel',
  webhookUrl: 'https://api.mbongo.app/webhooks/payment-link',
  feePercent: '1.5',
  minAmount: '1',
  linkExpiryHours: '48',
};

const PROVIDERS = ['Stripe', 'Paystack', 'Flutterwave', 'CinetPay', 'Campay', 'Paiement interne Mbongo'];

export default function PaymentLinkApiPage() {
  const { data, setData, loading, save, saveLabel, error } = useAppSetting<PaymentLinkConfig>('payment_link_api', DEFAULT);

  const set = (patch: Partial<PaymentLinkConfig>) => setData((d) => ({ ...d, ...patch }));

  return (
    <AdminShell title="API Liens de paiement" breadcrumb="Services / API Liens paiement">
      <div className="space-y-5">
        <p role="status" className="rounded-xl border p-4">Les liens sont encaissés depuis le wallet MBONGO. Le parcours invité CinetPay est disponible lorsque le prestataire est configuré et activé sur le serveur. Les tarifs appliqués se règlent dans <a href="/fees" className="underline">Frais et commissions</a>. Les paramètres externes ci-dessous sont préparatoires et n’activent aucun paiement par carte ou Mobile Money.</p>
        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Globe className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Passerelle de paiement</span>
          </div>
          <div className="p-4 space-y-4">
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Fournisseur</label>
              <select value={data.provider} onChange={(e) => set({ provider: e.target.value })} className="h-9 rounded-md border border-border bg-background px-3 text-sm max-w-xs w-full" disabled={loading}>
                {PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Public Key</label>
              <Input value={data.publicKey} onChange={(e) => set({ publicKey: e.target.value })} placeholder="pk_live_..." className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Secret Key</label>
              <Input value={data.secretKey} onChange={(e) => set({ secretKey: e.target.value })} type="password" placeholder="sk_live_..." className="max-w-xs" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Mode</label>
              <select value={data.mode} onChange={(e) => set({ mode: e.target.value })} className="h-9 rounded-md border border-border bg-background px-3 text-sm" disabled={loading}>
                <option value="test">Test</option>
                <option value="live">Production</option>
              </select>
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">URL de succès</label>
              <Input value={data.successUrl} onChange={(e) => set({ successUrl: e.target.value })} className="max-w-sm" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">URL d&apos;annulation</label>
              <Input value={data.cancelUrl} onChange={(e) => set({ cancelUrl: e.target.value })} className="max-w-sm" disabled={loading} />
            </div>
            <div className="flex items-center gap-4">
              <label className="text-sm font-medium w-52 shrink-0">Webhook URL</label>
              <Input value={data.webhookUrl} onChange={(e) => set({ webhookUrl: e.target.value })} className="max-w-sm" disabled={loading} />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">Connecteurs externes non raccordés.</span>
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
