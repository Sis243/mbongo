export const FEE_COVERAGE = [
  {
    id: 'exchange',
    operation: 'Change CDF / USD',
    applied: true,
    agentCommission: false,
    configuration: 'Taux d’achat et de vente',
    detail:
      'Le revenu éventuel provient de l’écart entre les taux, pas d’une commission TransactionFee. Taux configurables dans la page Taux de change.',
  },
  {
    id: 'savings',
    operation: 'Épargne',
    applied: false,
    agentCommission: false,
    configuration: 'Sans commission',
    detail:
      'Aucun frais ni intérêt automatiquement prélevé par les dépôts et retraits d’objectifs d’épargne.',
  },
  {
    id: 'toll',
    operation: 'Péage',
    applied: false,
    agentCommission: false,
    configuration: 'Connecteurs réels indisponibles',
    detail:
      'Les frais du ticket proviennent de l’émetteur en démonstration. Aucune commission bancaire réelle de péage attestée.',
  },
  {
    id: 'international',
    operation: 'Transfert international',
    applied: false,
    agentCommission: false,
    configuration: 'Non raccordé',
    detail:
      'Parcours externe non activé en production. Aucune commission d’un transfert international réel attestée.',
  },
  {
    id: 'tontine',
    operation: 'Versement Likelemba',
    applied: true,
    agentCommission: false,
    detail:
      'Frais retenus sur le pot. Tarif figé à la création ; groupes historiques sans frais.',
  },
  {
    id: 'money-request',
    operation: 'Paiement d’une demande',
    applied: true,
    agentCommission: false,
    detail:
      'Frais ajoutés au débit du payeur ; montant demandé intégralement crédité. Tarif figé à la création de la demande.',
  },
  {
    id: 'transfer',
    operation: 'Transfert entre wallets',
    applied: true,
    agentCommission: false,
    detail:
      'Frais ajoutés au débit, montant intégral au bénéficiaire. CDF et USD séparés. Aucune commission agent.',
  },
  {
    id: 'merchant',
    operation: 'Paiement marchand',
    applied: true,
    agentCommission: false,
    detail:
      'Devis et frais confirmés ; débit et crédit atomiques. Aucune commission agent.',
  },
  {
    id: 'add-money',
    operation: 'Dépôt',
    applied: true,
    agentCommission: true,
    detail:
      'Frais ajoutés au paiement, montant demandé crédité intégralement après vérification du règlement CinetPay. Activation réelle soumise au connecteur vérifié. Commission agent en CDF uniquement dans le parcours simulé, bloqué en production. Anciens frais non collectés exclus des recettes.',
  },
  {
    id: 'withdrawal',
    operation: 'Retrait',
    applied: true,
    agentCommission: true,
    detail:
      'Retrait par code : montant et frais débités ensemble à la validation, commission agent créditée en CDF dans la même transaction. Tarif figé à la création du code ; anciens codes gratuits. Autres canaux simulés et bloqués en production.',
  },
  {
    id: 'airtime',
    operation: 'Recharge téléphonique',
    applied: true,
    agentCommission: false,
    detail:
      'Calcul des frais présent ; fournisseur simulé et bloqué en production.',
  },
  {
    id: 'tv',
    operation: 'Abonnement TV',
    applied: true,
    agentCommission: false,
    detail:
      'Calcul des frais présent ; fournisseur simulé et bloqué en production.',
  },
  {
    id: 'bill-pay',
    operation: 'Factures',
    applied: true,
    agentCommission: false,
    detail:
      'Calcul des frais dans le parcours de transactions ; fournisseur simulé et bloqué en production.',
  },
  {
    id: 'virtual-card',
    operation: 'Carte virtuelle',
    applied: false,
    agentCommission: false,
    detail:
      'Règle enregistrée mais non raccordée au service cartes. Service simulé, bloqué en production.',
  },
  {
    id: 'payment-link',
    operation: 'Lien de paiement',
    applied: true,
    agentCommission: false,
    detail:
      'Paiement unique : frais ajoutes au payeur et principal integral au beneficiaire, CDF/USD separes. Wallet MBONGO et parcours invite CinetPay avec confirmation serveur. Paiements externes soumis a activation et validation du prestataire.',
  },
];
