export type AdminNavItem = {
  href: string;
  icon: string;
  label: string;
  description: string;
};

export type AdminNavGroup = {
  title: string;
  items: AdminNavItem[];
};

export const adminNavGroups: AdminNavGroup[] = [
  {
    title: 'Pilotage',
    items: [
      { href: '/toll-admin', icon: 'P', label: 'Péage', description: 'Entreprises de péage, habilitations, caisse, règlements et incidents.' },
      {
        href: '/dashboard',
        icon: '⌂',
        label: 'Tableau de bord',
        description: "Vue globale des soldes, flux, bénéfices, utilisateurs, marchands et opérations récentes.",
      },
      {
        href: '/analytics',
        icon: '📊',
        label: 'Analytics',
        description: "Graphes transactions/jour, volumes, taux de succès, top marchands et répartition par type.",
      },
      {
        href: '/reconciliation',
        icon: '✓',
        label: 'Réconciliation',
        description: "Rapprochement des transactions par période, totaux par type, frais collectés et export CSV.",
      },
    ],
  },
  {
    title: 'Finances',
    items: [
      {
        href: '/wallet',
        icon: 'W',
        label: 'Wallet utilisateurs',
        description: "Soldes, mouvements, ajout, retrait, transfert, demandes d'argent et statuts.",
      },
      {
        href: '/users',
        icon: 'U',
        label: 'Utilisateurs',
        description: "Comptes actifs, emails non vérifiés, KYC en attente, bannissements et détails utilisateur.",
      },
      {
        href: '/deposits',
        icon: '+',
        label: 'Dépôts',
        description: "Dépôts automatiques et manuels, méthodes, validations admin et rapprochements.",
      },
      {
        href: '/withdrawals',
        icon: '−',
        label: 'Retraits',
        description: "Demandes de retrait, validation, rejet, méthodes, statuts et journal de traitement.",
      },
      {
        href: '/transfers',
        icon: '⇄',
        label: 'Transferts',
        description: "Transferts internes, agents, marchands, frais appliqués, reçus et statuts.",
      },
      {
        href: '/currencies',
        icon: '$',
        label: 'Devises',
        description: "Taux, devise par défaut, activation, rôle expéditeur/récepteur et arrondi.",
      },
      {
        href: '/exchange-rates',
        icon: '↕',
        label: 'Taux de change',
        description: "Taux de conversion entre devises, sources de taux, mise à jour automatique et manuelle.",
      },
      {
        href: '/fees',
        icon: '%',
        label: 'Frais et commissions',
        description: "Frais fixes, pourcentages, minimums, maximums, limites et commissions agents.",
      },
      {
        href: '/money-logs',
        icon: '▦',
        label: 'Journaux transactions',
        description: "Mouvements financiers, profits, rapprochement, exportation et suivi opérationnel.",
      },
    ],
  },
  {
    title: 'Sécurité',
    items: [
      {
        href: '/kyc',
        icon: 'K',
        label: 'KYC',
        description: "Formulaire configurable, pièces recto/verso, règles fichiers, validation et rejet.",
      },
      {
        href: '/business-applications',
        icon: 'D',
        label: 'Accès agent et marchand',
        description: 'Conditions, pièces jointes et décisions de la direction.',
      },
      {
        href: '/admins',
        icon: 'A',
        label: 'Admins',
        description: "Super admin, sous-admins, modérateurs, support et détails par compte admin.",
      },
      {
        href: '/role-management',
        icon: '🔑',
        label: 'Gestion des rôles',
        description: "Rôles personnalisés, permissions par module, assignation aux admins et audit.",
      },
      {
        href: '/audit-logs',
        icon: '≡',
        label: 'Audit logs',
        description: "Historique complet, erreurs, actions sensibles, opérations annulées et exportation.",
      },
      {
        href: '/country-restriction',
        icon: '🚫',
        label: 'Restriction pays',
        description: "Pays autorisés, liste noire, blocage d'accès par IP ou code pays et audit.",
      },
      {
        href: '/support',
        icon: '!',
        label: 'Support et litiges',
        description: "Réclamations clients, litiges transactionnels, priorités, résolution et audit support.",
      },
    ],
  },
  {
    title: 'Services financiers',
    items: [
      {
        href: '/bill-payments',
        icon: 'B',
        label: 'Paiement factures',
        description: "Electricité, eau, téléphone, internet, assurance, écoles et services gouvernementaux.",
      },
      {
        href: '/bill-pay-methods',
        icon: 'Bm',
        label: 'Méthodes factures',
        description: "Fournisseurs API de paiement de factures, configuration, catégories et statuts.",
      },
      {
        href: '/mobile-topups',
        icon: 'R',
        label: 'Recharge mobile',
        description: "Airtime, data, opérateurs, fournisseur API, journal et statut de traitement.",
      },
      {
        href: '/remittance',
        icon: '🌍',
        label: 'Transfert international',
        description: "Corridors de remise, partenaires API, frais par corridor, délais et statuts.",
      },
      {
        href: '/virtual-cards',
        icon: '[]',
        label: 'Cartes virtuelles',
        description: "Création, émission, dépôt, retrait, maintenance, limites, détails et statut carte.",
      },
      {
        href: '/virtual-card-api',
        icon: 'Vc',
        label: 'API Carte virtuelle',
        description: "Configuration fournisseur API carte virtuelle, clés, webhooks et paramètres d'émission.",
      },
      {
        href: '/gift-cards',
        icon: '#',
        label: 'Cartes cadeaux',
        description: "Catalogue, achat, prix unitaire, frais, destinataire et historique des commandes.",
      },
      {
        href: '/giftcard-api',
        icon: 'Gc',
        label: 'API Cartes cadeaux',
        description: "Configuration fournisseur API cartes cadeaux, catalogue produits et tarification.",
      },
      {
        href: '/payment-links',
        icon: '<>',
        label: 'Liens de paiement',
        description: "Création de liens, liens actifs/fermés, transactions, paiement carte ou wallet.",
      },
      {
        href: '/payment-link-api',
        icon: 'Pl',
        label: 'API Liens paiement',
        description: "Passerelle de paiement par lien, clés API, webhooks de confirmation et rapports.",
      },
      {
        href: '/deposit-methods',
        icon: 'Dm',
        label: 'Méthodes de dépôt',
        description: "Mobile money, virement bancaire, carte, cryptomonnaie et autres méthodes de dépôt.",
      },
      {
        href: '/withdraw-methods',
        icon: 'Wm',
        label: 'Méthodes de retrait',
        description: "Mobile money, virement bancaire, retrait agent et autres méthodes de retrait.",
      },
      {
        href: '/merchants',
        icon: 'M',
        label: 'Marchands',
        description: "Comptes marchands, KYC, statut, API, passerelle, QR code et lien marchand.",
      },
      {
        href: '/merchant-keys',
        icon: 'Mk',
        label: 'Clés API marchands',
        description: "Gestion des clés API marchands : aperçu masqué, régénération et copie sécurisée.",
      },
      {
        href: '/merchant-care',
        icon: 'Mc',
        label: 'Support marchands',
        description: "Tickets de support marchands, litiges, commissions, paiements en attente et résolution.",
      },
      {
        href: '/agents',
        icon: 'C',
        label: 'Agents',
        description: "Cash-in, cash-out, dépôts clients, retraits clients, commissions et statut.",
      },
      {
        href: '/agent-care',
        icon: 'Ac',
        label: 'Support agents',
        description: "Tickets de support agents, float, commissions bloquées, activité et résolution.",
      },
      {
        href: '/agent-float',
        icon: 'Af',
        label: 'Float agents',
        description: "Soldes commission des agents, alertes seuil bas, historique versements et gestion float.",
      },
    ],
  },
  {
    title: 'Paramètres plateforme',
    items: [
      {
        href: '/system-settings',
        icon: 'S',
        label: 'Paramètres généraux',
        description: "Nom app, locale, fuseau horaire, devise principale, OTP, PIN et sessions.",
      },
      {
        href: '/maintenance',
        icon: '🔧',
        label: 'Maintenance',
        description: "Mode maintenance, message personnalisé, IP exemptées et planification de la maintenance.",
      },
      {
        href: '/modules-setup',
        icon: '⚙',
        label: 'Gestion modules',
        description: "Activer/désactiver les fonctionnalités de l'application mobile et du backoffice.",
      },
      {
        href: '/app-urls',
        icon: '🔗',
        label: 'URLs application',
        description: "Liens Play Store, App Store, site web, conditions d'utilisation et politique de confidentialité.",
      },
      {
        href: '/referral-settings',
        icon: '↗',
        label: 'Parrainage',
        description: "Bonus parrainage, niveaux, conditions, packages et historique des parrainages.",
      },
      {
        href: '/languages',
        icon: '🌐',
        label: 'Langues',
        description: "Langues supportées, traductions, langue par défaut et gestion des fichiers de traduction.",
      },
      {
        href: '/seo',
        icon: '🔍',
        label: 'SEO',
        description: "Méta-titres, descriptions, mots-clés, Open Graph, robots.txt et sitemap.",
      },
      {
        href: '/image-assets',
        icon: '🖼',
        label: 'Actifs images',
        description: "Logo, favicon, bannières, icônes application, images d'onboarding et médias partagés.",
      },
      {
        href: '/splash-screen',
        icon: '▶',
        label: "Écran de démarrage",
        description: "Image de démarrage, couleur de fond, durée d'affichage et animation de transition.",
      },
      {
        href: '/onboard-screen',
        icon: '◻',
        label: "Écrans d'intro",
        description: "Slides d'introduction à l'application, titres, textes, images et ordre d'affichage.",
      },
      {
        href: '/smtp',
        icon: '@',
        label: 'SMTP Email',
        description: "Serveur SMTP, port, TLS, identifiants, email expéditeur et envoi de test.",
      },
      {
        href: '/pages',
        icon: '📄',
        label: 'Pages de contenu',
        description: "Pages statiques : CGU, politique confidentialité, FAQ, À propos et pages personnalisées.",
      },
      {
        href: '/useful-links',
        icon: '🔖',
        label: 'Liens utiles',
        description: "Liens de pied de page, réseaux sociaux, ressources et liens mis en avant dans l'app.",
      },
      {
        href: '/cinetpay',
        icon: '💳',
        label: 'CinetPay',
        description: "Configuration de la passerelle CinetPay : clé API, Site ID, URL webhook et test de connexion.",
      },
      {
        href: '/extensions',
        icon: '🧩',
        label: 'Extensions',
        description: "Plugins tiers, intégrations, webhooks entrants et modules d'extension activés.",
      },
    ],
  },
  {
    title: 'Communication',
    items: [
      {
        href: '/notifications',
        icon: 'N',
        label: 'Notifications push',
        description: "Push, email, SMS, envoi manuel et notifications automatiques par événement.",
      },
      {
        href: '/newsletter',
        icon: '✉',
        label: 'Newsletter',
        description: "Abonnés, campagnes, envoi groupé, modèles d'email et statistiques d'ouverture.",
      },
      {
        href: '/contact-messages',
        icon: '💬',
        label: 'Messages contact',
        description: "Messages du formulaire de contact, réponses, archivage et suivi des demandes.",
      },
      {
        href: '/faq',
        icon: '?',
        label: 'FAQ',
        description: "Gérer les catégories et questions/réponses affichées dans l'application mobile.",
      },
      {
        href: '/support-tickets',
        icon: '🎧',
        label: 'Tickets support',
        description: "Tickets ouverts par les utilisateurs, conversations, réponses admin et changement de statut.",
      },
    ],
  },
  {
    title: 'Compte admin',
    items: [
      {
        href: '/profile',
        icon: '👤',
        label: 'Mon profil',
        description: "Informations du compte administrateur, nom, email, photo de profil et préférences.",
      },
      {
        href: '/password',
        icon: '🔒',
        label: 'Mot de passe',
        description: "Modification du mot de passe administrateur, règles de sécurité et historique.",
      },
      {
        href: '/two-factor',
        icon: '🛡',
        label: 'Authentification 2FA',
        description: "Activation TOTP, QR code de configuration, codes de secours et gestion 2FA.",
      },
      {
        href: '/cookie-rgpd',
        icon: '🍪',
        label: 'RGPD & Cookies',
        description: "Bannière cookie, politique RGPD, consentements, rétention données et conformité.",
      },
      {
        href: '/server-info',
        icon: '🖥',
        label: 'Logs serveur',
        description: "Informations serveur, versions, uptime, mémoire, CPU et état des services.",
      },
      {
        href: '/error-logs',
        icon: '⚠',
        label: "Logs d'erreurs",
        description: "Erreurs applicatives, stack traces, fréquences, alertes et exportation des logs.",
      },
    ],
  },
];

export const adminModules = adminNavGroups.flatMap((group) => group.items);

