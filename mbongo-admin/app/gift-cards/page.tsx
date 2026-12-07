'use client';

import { Gift, Info } from 'lucide-react';
import { AdminShell } from '../components/AdminShell';
import { Badge } from '../components/ui/badge';

const PLANNED_FEATURES = [
  { label: 'Catalogue produits', detail: 'Cartes cadeaux numériques (Amazon, iTunes, Steam…)', status: 'Planifié' },
  { label: 'Prix & frais', detail: 'Prix unitaire, marge, frais de traitement', status: 'Planifié' },
  { label: 'Livraison', detail: 'Envoi par email ou téléphone au destinataire', status: 'Planifié' },
  { label: 'Synchronisation fournisseur', detail: 'API tierce pour le stock et les codes', status: 'Planifié' },
  { label: 'Historique des achats', detail: 'Suivi par utilisateur, montant et statut', status: 'Planifié' },
];

export default function GiftCardsPage() {
  return (
    <AdminShell title="Cartes cadeaux" breadcrumb="Cartes cadeaux">
      <div className="space-y-6">
        {/* Stats */}
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[['Produits actifs', '0'], ['Achats réussis', '0'], ['Stock à vérifier', '0'], ['Marge estimée', '0 CDF']].map(
            ([label, val]) => (
              <div key={label} className="rounded-xl border bg-card p-4 space-y-1 opacity-60">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-xl font-bold">{val}</p>
              </div>
            ),
          )}
        </div>

        {/* Coming soon banner */}
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-4">
          <Info className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium text-amber-700 dark:text-amber-300">Module en cours de développement</p>
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-0.5">
              La gestion des cartes cadeaux sera disponible dans la prochaine version. Les fonctionnalités prévues sont listées ci-dessous.
            </p>
          </div>
        </div>

        {/* Feature roadmap */}
        <div className="rounded-xl border overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/30 flex items-center gap-2">
            <Gift className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Fonctionnalités prévues</span>
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y">
              {PLANNED_FEATURES.map((f) => (
                <tr key={f.label} className="px-4">
                  <td className="px-4 py-3">
                    <p className="font-medium">{f.label}</p>
                    <p className="text-xs text-muted-foreground">{f.detail}</p>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Badge tone="slate">{f.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminShell>
  );
}
