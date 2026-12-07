'use client';

import { ToggleLeft, Save, AlertCircle } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Button } from '../components/ui/button';
import { useAppSetting } from '@/lib/use-app-setting';

interface AppModule { id: string; label: string; description: string; group: string; enabled: boolean }

const DEFAULT_MODULES: AppModule[] = [
  { id: 'wallet', label: 'Wallet', description: "Solde et mouvements de portefeuille", group: 'Finances', enabled: true },
  { id: 'transfers', label: 'Transferts', description: "Envoi et réception d'argent", group: 'Finances', enabled: true },
  { id: 'deposits', label: 'Dépôts', description: "Alimenter le portefeuille", group: 'Finances', enabled: true },
  { id: 'withdrawals', label: 'Retraits', description: "Retirer vers mobile money / banque", group: 'Finances', enabled: true },
  { id: 'bill-payments', label: 'Paiement factures', description: "Electricité, eau, internet, TV...", group: 'Services', enabled: true },
  { id: 'mobile-topups', label: 'Recharge mobile', description: "Airtime et data mobile", group: 'Services', enabled: true },
  { id: 'virtual-cards', label: 'Cartes virtuelles', description: "Créer et gérer des cartes virtuelles", group: 'Services', enabled: false },
  { id: 'gift-cards', label: 'Cartes cadeaux', description: "Acheter des cartes cadeaux", group: 'Services', enabled: false },
  { id: 'payment-links', label: 'Liens de paiement', description: "Partager un lien pour recevoir un paiement", group: 'Services', enabled: true },
  { id: 'remittance', label: 'Transfert international', description: "Envoyer de l'argent à l'étranger", group: 'Services', enabled: false },
  { id: 'kyc', label: 'KYC', description: "Vérification d'identité obligatoire", group: 'Sécurité', enabled: true },
  { id: 'two-factor', label: '2FA', description: "Authentification à deux facteurs", group: 'Sécurité', enabled: false },
  { id: 'referral', label: 'Parrainage', description: "Programme de parrainage et bonus", group: 'Marketing', enabled: false },
  { id: 'notifications', label: 'Notifications push', description: "Alertes temps réel par push", group: 'Communication', enabled: true },
  { id: 'support-chat', label: 'Support chat', description: "Messagerie d'assistance intégrée", group: 'Communication', enabled: true },
  { id: 'agents', label: 'Réseau agents', description: "Dépôt et retrait via agents", group: 'Réseau', enabled: true },
  { id: 'merchants', label: 'Paiement marchand', description: "Payer les marchands par QR code", group: 'Réseau', enabled: true },
];

export default function ModulesSetupPage() {
  const { data: modules, setData, loading, save, saveLabel, error } = useAppSetting<AppModule[]>('modules_setup', DEFAULT_MODULES);

  const toggle = (id: string) =>
    setData((prev) => prev.map((m) => m.id === id ? { ...m, enabled: !m.enabled } : m));

  const groups = [...new Set(DEFAULT_MODULES.map((m) => m.group))];

  return (
    <AdminShell title="Gestion des modules" breadcrumb="Paramètres / Modules">
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <p className="text-sm text-muted-foreground">
            Activez ou désactivez les fonctionnalités de l&apos;application. Les changements prennent effet immédiatement.
          </p>
          <Button size="sm" className="gap-1" onClick={() => save()} disabled={loading}>
            <Save className="h-4 w-4" />
            {saveLabel}
          </Button>
        </div>

        {error && (
          <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 border border-red-200 rounded-lg px-4 py-2">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        {groups.map((group) => (
          <div key={group} className="rounded-xl border overflow-hidden">
            <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
              <ToggleLeft className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">{group}</span>
            </div>
            <div className="divide-y">
              {modules.filter((m) => m.group === group).map((m) => (
                <div key={m.id} className="flex items-center justify-between px-4 py-3 hover:bg-muted/20">
                  <div>
                    <p className="text-sm font-medium">{m.label}</p>
                    <p className="text-xs text-muted-foreground">{m.description}</p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input type="checkbox" checked={m.enabled} onChange={() => toggle(m.id)} className="sr-only peer" />
                    <div className="w-10 h-5 bg-muted rounded-full peer peer-checked:bg-primary transition-colors after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:after:translate-x-5" />
                  </label>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </AdminShell>
  );
}
