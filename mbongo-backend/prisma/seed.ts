import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { databaseUrl } from '../src/config/database-config';

const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl() } } });

async function main() {
  const adminPhone = '0979710633';
  const adminPin = process.env.ADMIN_DEFAULT_PIN ?? '123456';
  const adminPinHash = await bcrypt.hash(adminPin, 10);

  const permissionNames = [
    'VIEW_DASHBOARD',
    'MANAGE_USERS',
    'REVIEW_KYC',
    'VIEW_TRANSACTIONS',
    'MANAGE_TRANSACTIONS',
    'MANAGE_CARDS',
    'MANAGE_MERCHANTS',
    'MANAGE_SUPPORT',
    'VIEW_AUDIT',
    'MANAGE_SETTINGS',
  ];

  for (const name of permissionNames) {
    await prisma.adminPermission.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  const role = await prisma.adminRole.upsert({
    where: { name: 'SUPER_ADMIN' },
    update: {},
    create: {
      name: 'SUPER_ADMIN',
      description: 'Super administrateur Mbongo',
    },
  });

  const admin = await prisma.adminUser.upsert({
    where: { phone: adminPhone },
    update: {
      pinHash: adminPinHash,
      email: 'admin@mbongo.cd',
      isActive: true,
    },
    create: {
      phone: adminPhone,
      pinHash: adminPinHash,
      email: 'admin@mbongo.cd',
      isActive: true,
    },
  });

  await prisma.adminUserRole.upsert({
    where: {
      userId_roleId: {
        userId: admin.id,
        roleId: role.id,
      },
    },
    update: {},
    create: {
      userId: admin.id,
      roleId: role.id,
    },
  });

  const permissions = await prisma.adminPermission.findMany();

  for (const permission of permissions) {
    await prisma.adminRolePermission.upsert({
      where: {
        roleId_permissionId: {
          roleId: role.id,
          permissionId: permission.id,
        },
      },
      update: {},
      create: {
        roleId: role.id,
        permissionId: permission.id,
      },
    });
  }

  await prisma.integrationChannel.upsert({
    where: { id: 'mobile-money' },
    update: {},
    create: {
      id: 'mobile-money',
      name: 'Mobile Money',
      category: 'collection',
      enabled: true,
      mode: 'live',
      health: 'healthy',
      webhookUrl: 'https://api.mbongo.app/webhooks/mobile-money',
      successRate: 98,
      pendingEvents: 4,
      apiKeyPreview: 'mm_live_72A9X',
    },
  });

  await prisma.cashAgent.upsert({
    where: { code: 'AGT-GOMBE-001' },
    update: {},
    create: {
      code: 'AGT-GOMBE-001',
      name: 'Agence Gombe',
      phone: '+243970000001',
      location: 'Gombe',
      status: 'ACTIVE',
      dailyCashInLimit: 5000000,
      dailyCashOutLimit: 5000000,
    },
  });

  await prisma.cashAgent.upsert({
    where: { code: 'AGT-LSH-001' },
    update: {},
    create: {
      code: 'AGT-LSH-001',
      name: 'Agence Lubumbashi',
      phone: '+243970000002',
      location: 'Lubumbashi',
      status: 'ACTIVE',
      dailyCashInLimit: 5000000,
      dailyCashOutLimit: 5000000,
    },
  });

  await prisma.integrationChannel.upsert({
    where: { id: 'cards' },
    update: {},
    create: {
      id: 'cards',
      name: 'Cartes',
      category: 'payment',
      enabled: true,
      mode: 'sandbox',
      health: 'warning',
      webhookUrl: 'https://api.mbongo.app/webhooks/cards',
      successRate: 93,
      pendingEvents: 11,
      apiKeyPreview: 'card_sb_18QPL',
    },
  });

  await prisma.integrationChannel.upsert({
    where: { id: 'airtime-tv' },
    update: {},
    create: {
      id: 'airtime-tv',
      name: 'Airtime & TV',
      category: 'biller',
      enabled: true,
      mode: 'live',
      health: 'healthy',
      webhookUrl: 'https://api.mbongo.app/webhooks/billers',
      successRate: 97,
      pendingEvents: 3,
      apiKeyPreview: 'bill_live_9D7MS',
    },
  });

  await prisma.integrationChannel.upsert({
    where: { id: 'kyc-orchestrator' },
    update: {},
    create: {
      id: 'kyc-orchestrator',
      name: 'KYC Orchestrator',
      category: 'compliance',
      enabled: true,
      mode: 'sandbox',
      health: 'healthy',
      webhookUrl: 'https://api.mbongo.app/webhooks/kyc',
      successRate: 96,
      pendingEvents: 7,
      apiKeyPreview: 'kyc_sb_55RTE',
    },
  });

  await prisma.integrationChannel.upsert({
    where: { id: 'merchant-qr' },
    update: {},
    create: {
      id: 'merchant-qr',
      name: 'QR Marchands',
      category: 'merchant',
      enabled: false,
      mode: 'sandbox',
      health: 'offline',
      webhookUrl: 'https://api.mbongo.app/webhooks/qr',
      successRate: 0,
      pendingEvents: 0,
      apiKeyPreview: 'qr_sb_00OFF',
    },
  });

  const merchantAlpha = await prisma.merchant.upsert({
    where: { id: 'merch-001' },
    update: {},
    create: {
      id: 'merch-001',
      name: 'Marchand Alpha',
      category: 'Distribution',
      location: 'Gombe',
      status: 'ACTIVE',
      dailyVolume: 420000,
    },
  });

  const merchantBeta = await prisma.merchant.upsert({
    where: { id: 'merch-002' },
    update: {},
    create: {
      id: 'merch-002',
      name: 'Marchand Beta',
      category: 'Santé',
      location: 'Kinshasa',
      status: 'ACTIVE',
      dailyVolume: 295000,
    },
  });

  const merchantGamma = await prisma.merchant.upsert({
    where: { id: 'merch-003' },
    update: {},
    create: {
      id: 'merch-003',
      name: 'Marchand Gamma',
      category: 'Services',
      location: 'Lubumbashi',
      status: 'PENDING',
      dailyVolume: 98000,
    },
  });

  await prisma.merchantTerminal.upsert({
    where: { id: 'POS-KIN-07' },
    update: {},
    create: {
      id: 'POS-KIN-07',
      merchantId: merchantAlpha.id,
      location: 'Point de vente A',
      status: 'ONLINE',
      lastMethod: 'NFC',
      lastSeen: new Date('2026-04-19T10:24:00.000Z'),
      transactionsCount: 18,
      health: 'healthy',
    },
  });

  await prisma.merchantTerminal.upsert({
    where: { id: 'POS-KIN-11' },
    update: {},
    create: {
      id: 'POS-KIN-11',
      merchantId: merchantAlpha.id,
      location: 'Point de vente B',
      status: 'ONLINE',
      lastMethod: 'Carte',
      lastSeen: new Date('2026-04-19T09:58:00.000Z'),
      transactionsCount: 11,
      health: 'healthy',
    },
  });

  await prisma.merchantTerminal.upsert({
    where: { id: 'POS-LSH-03' },
    update: {},
    create: {
      id: 'POS-LSH-03',
      merchantId: merchantGamma.id,
      location: 'Point de vente 4',
      status: 'CHECK',
      lastMethod: 'Appareil',
      lastSeen: new Date('2026-04-18T18:10:00.000Z'),
      transactionsCount: 6,
      health: 'warning',
    },
  });

  await prisma.merchantReceipt.upsert({
    where: { id: 'rcpt-001' },
    update: {},
    create: {
      id: 'rcpt-001',
      merchantId: merchantAlpha.id,
      terminalId: 'POS-KIN-07',
      method: 'NFC',
      amount: 25000,
      currency: 'CDF',
      status: 'SUCCESS',
      location: 'Point de vente A',
      customerRef: 'APP-4481',
      steps: JSON.stringify(['Terminal détecté', 'Client authentifié', 'Ticket émis']),
      createdAt: new Date('2026-04-19T10:24:00.000Z'),
    },
  });

  await prisma.merchantReceipt.upsert({
    where: { id: 'rcpt-002' },
    update: {},
    create: {
      id: 'rcpt-002',
      merchantId: merchantBeta.id,
      method: 'Carte',
      amount: 18000,
      currency: 'CDF',
      status: 'SUCCESS',
      location: 'Point de vente 2',
      customerRef: 'CARD-9921',
      steps: JSON.stringify(['Carte lue', 'PIN valide', 'Ticket émis']),
      createdAt: new Date('2026-04-19T09:41:00.000Z'),
    },
  });

  await prisma.merchantRole.upsert({
    where: { id: 'role-001' },
    update: {},
    create: {
      id: 'role-001',
      merchantId: merchantAlpha.id,
      name: 'Nadia M.',
      role: 'admin',
      permissions: JSON.stringify(['dashboard', 'tickets', 'terminals', 'refunds', 'users']),
    },
  });

  await prisma.merchantRole.upsert({
    where: { id: 'role-002' },
    update: {},
    create: {
      id: 'role-002',
      merchantId: merchantAlpha.id,
      name: 'Joel K.',
      role: 'caissier',
      permissions: JSON.stringify(['payments', 'tickets']),
    },
  });

  await prisma.merchantRole.upsert({
    where: { id: 'role-003' },
    update: {},
    create: {
      id: 'role-003',
      merchantId: merchantBeta.id,
      name: 'Sarah L.',
      role: 'commercial',
      permissions: JSON.stringify(['dashboard', 'payments', 'tickets']),
    },
  });

  // ── Currencies ──────────────────────────────────────────────────
  const currencies = [
    { id: 'CDF', country: 'RDC', name: 'Congo Kinshasa', symbol: 'FC', rateLabel: '1 USD = 2 850 CDF', isEnabled: true, isDefault: true, roles: JSON.stringify(['Encaissement', 'Paiement']) },
    { id: 'USD', country: 'USA', name: 'Etats-Unis', symbol: '$', rateLabel: '1 USD = 1 USD', isEnabled: true, isDefault: false, roles: JSON.stringify(['Encaissement', 'Paiement']) },
    { id: 'EUR', country: 'UE', name: 'Union europeenne', symbol: '€', rateLabel: '1 EUR = 1,07 USD', isEnabled: false, isDefault: false, roles: JSON.stringify(['Paiement']) },
    { id: 'XAF', country: 'CMR', name: 'Cameroun', symbol: 'FCFA', rateLabel: '1 USD = 610 XAF', isEnabled: false, isDefault: false, roles: JSON.stringify(['Paiement']) },
    { id: 'XOF', country: 'CIV', name: "Cote d'Ivoire", symbol: 'CFA', rateLabel: '1 USD = 610 XOF', isEnabled: false, isDefault: false, roles: JSON.stringify(['Paiement']) },
    { id: 'AOA', country: 'AGO', name: 'Angola', symbol: 'Kz', rateLabel: '1 USD = 935 AOA', isEnabled: false, isDefault: false, roles: JSON.stringify(['Paiement']) },
  ];

  for (const currency of currencies) {
    await prisma.currency.upsert({
      where: { id: currency.id },
      update: {},
      create: currency,
    });
  }

  // ── Transaction Fees ─────────────────────────────────────────────
  const fees = [
    { id: 'add-money', title: "Frais d'ajout d'argent", fixedFee: 500, percentFee: 1, minAmount: 1000, maxAmount: 5000000, dailyLimit: 1000000, monthlyLimit: 30000000, agentFixedCommission: 250, agentPercentCommission: 0.5, currency: 'CDF', isActive: true },
    { id: 'withdrawal', title: 'Frais de retrait', fixedFee: 500, percentFee: 2, minAmount: 1000, maxAmount: 5000000, dailyLimit: 1000000, monthlyLimit: 30000000, agentFixedCommission: 250, agentPercentCommission: 0.5, currency: 'CDF', isActive: true },
    { id: 'transfer', title: 'Frais de transfert', fixedFee: 500, percentFee: 1, minAmount: 1000, maxAmount: 15000000, dailyLimit: 1000000, monthlyLimit: 30000000, agentFixedCommission: 250, agentPercentCommission: 0.5, currency: 'CDF', isActive: true },
    { id: 'virtual-card', title: 'Frais de carte virtuelle', fixedFee: 500, percentFee: 2, minAmount: 10000, maxAmount: 10000000, dailyLimit: 1000000, monthlyLimit: 30000000, agentFixedCommission: 250, agentPercentCommission: 0.5, currency: 'CDF', isActive: true },
    { id: 'payment-link', title: 'Frais de lien de paiement', fixedFee: 0, percentFee: 2, minAmount: 1000, maxAmount: 5000000, dailyLimit: 1000000, monthlyLimit: 30000000, agentFixedCommission: 250, agentPercentCommission: 0.5, currency: 'CDF', isActive: true },
  ];

  for (const fee of fees) {
    await prisma.transactionFee.upsert({
      where: { id: fee.id },
      update: {},
      create: fee,
    });
  }

  // ── Bill-pay methods ─────────────────────────────────────────────
  const billers = [
    // UTILITY
    { category: 'UTILITY', name: 'SNEL',     description: 'Facture électricité SNEL',   referenceLabel: 'Numéro de compteur', currency: 'CDF', sortOrder: 1 },
    { category: 'UTILITY', name: 'REGIDESO', description: 'Facture eau REGIDESO',        referenceLabel: 'Numéro de compteur', currency: 'CDF', sortOrder: 2 },
    { category: 'UTILITY', name: 'ANSER',    description: 'Facture électricité ANSER',   referenceLabel: 'Numéro de compteur', currency: 'CDF', sortOrder: 3 },
    // TELECOM
    { category: 'TELECOM', name: 'Airtel Airtime',   description: 'Recharge Airtel',        referenceLabel: 'Numéro de téléphone', currency: 'CDF', sortOrder: 1 },
    { category: 'TELECOM', name: 'Orange Airtime',   description: 'Recharge Orange',        referenceLabel: 'Numéro de téléphone', currency: 'CDF', sortOrder: 2 },
    { category: 'TELECOM', name: 'Africell Airtime', description: 'Recharge Africell',      referenceLabel: 'Numéro de téléphone', currency: 'CDF', sortOrder: 3 },
    { category: 'TELECOM', name: 'Vodacom Airtime',  description: 'Recharge Vodacom',       referenceLabel: 'Numéro de téléphone', currency: 'CDF', sortOrder: 4 },
    // TV
    { category: 'TV', name: 'Canal+ Satellite', description: 'Abonnement Canal+',    referenceLabel: 'Numéro abonné', currency: 'CDF', sortOrder: 1 },
    { category: 'TV', name: 'StarTimes',        description: 'Abonnement StarTimes',  referenceLabel: 'Numéro de carte', currency: 'CDF', sortOrder: 2 },
    // INTERNET
    { category: 'INTERNET', name: 'Airtel Internet',   description: 'Forfait data Airtel',   referenceLabel: 'Numéro de téléphone', currency: 'CDF', sortOrder: 1 },
    { category: 'INTERNET', name: 'Orange Internet',   description: 'Forfait data Orange',   referenceLabel: 'Numéro de téléphone', currency: 'CDF', sortOrder: 2 },
    { category: 'INTERNET', name: 'Vodacom Internet',  description: 'Forfait data Vodacom',  referenceLabel: 'Numéro de téléphone', currency: 'CDF', sortOrder: 3 },
    // INSURANCE
    { category: 'INSURANCE', name: 'SONAS', description: 'Prime assurance SONAS', referenceLabel: 'Numéro de police', currency: 'CDF', sortOrder: 1 },
  ];

  for (const b of billers) {
    const existing = await prisma.billPayMethod.findFirst({ where: { name: b.name, category: b.category } });
    if (!existing) {
      await prisma.billPayMethod.create({ data: { ...b, logoUrl: '', isActive: true } });
    }
  }

  // ── FAQ ──────────────────────────────────────────────────────────────────────
  const faqData = [
    {
      slug: 'compte-inscription', name: 'Compte & Inscription', order: 1,
      items: [
        { question: 'Comment créer un compte MBONGO ?', answer: 'Téléchargez l\'application MBONGO, appuyez sur "S\'inscrire", entrez votre numéro de téléphone et créez votre PIN à 4 chiffres. Votre compte est actif immédiatement.', order: 1 },
        { question: 'Comment réinitialiser mon PIN ?', answer: 'Sur l\'écran de connexion, appuyez sur "PIN oublié ?". Vous recevrez un code par SMS ou email pour créer un nouveau PIN.', order: 2 },
        { question: 'Qu\'est-ce que le KYC ?', answer: 'Le KYC (Know Your Customer) est une vérification d\'identité obligatoire. Vous devez photographier votre pièce d\'identité recto/verso et prendre un selfie. Cela sécurise votre compte et débloque toutes les fonctionnalités.', order: 3 },
      ],
    },
    {
      slug: 'wallet-transactions', name: 'Wallet & Transactions', order: 2,
      items: [
        { question: 'Comment envoyer de l\'argent ?', answer: 'Depuis l\'accueil, appuyez sur "Envoyer", entrez le numéro de téléphone du destinataire, le montant, confirmez avec votre PIN. Le transfert est instantané.', order: 1 },
        { question: 'Quels sont les frais de transfert ?', answer: 'Les transferts entre wallets MBONGO coûtent 500 FC + 0,5 % du montant. Les retraits sont à 500 FC + 1 %. Les paiements marchands sont sans frais supplémentaires.', order: 2 },
        { question: 'Comment retirer mon argent ?', answer: 'Vous pouvez retirer via un agent MBONGO agréé, ou générer un code retrait sans carte (valable 2h) depuis l\'application. Présentez le code à l\'agent.', order: 3 },
        { question: 'Comment faire un échange USD/CDF ?', answer: 'Depuis le menu Échange, choisissez la direction (CDF → USD ou USD → CDF), entrez le montant. Le taux affiché est appliqué immédiatement. Confirmez avec votre PIN.', order: 4 },
      ],
    },
    {
      slug: 'securite', name: 'Sécurité', order: 3,
      items: [
        { question: 'Mon argent est-il sécurisé ?', answer: 'Oui. Toutes les transactions sont chiffrées. Votre PIN est hashé et jamais stocké en clair. Votre solde est masqué par défaut et nécessite votre PIN pour être visible.', order: 1 },
        { question: 'Que faire si je perds mon téléphone ?', answer: 'Contactez immédiatement le support MBONGO. Votre compte est lié à votre numéro de téléphone et protégé par PIN — personne ne peut accéder à votre argent sans le PIN.', order: 2 },
      ],
    },
    {
      slug: 'services', name: 'Services', order: 4,
      items: [
        { question: 'Puis-je acheter du crédit téléphonique ?', answer: 'Oui, depuis Services → Airtime. Entrez le numéro à recharger et le montant. Compatible avec tous les opérateurs DRC (Airtel, Orange, Vodacom, Africell).', order: 1 },
        { question: 'Comment devenir agent MBONGO ?', answer: 'Contactez le support MBONGO avec vos informations et votre localisation. Après vérification, vous recevrez vos accès agent pour effectuer des Cash-In et Cash-Out pour vos clients.', order: 2 },
        { question: 'Comment déposer de l\'argent via Mobile Money ?', answer: 'Depuis Wallet → Approvisionner → Mobile Money, entrez votre numéro Orange, Airtel ou Vodacom/M-Pesa. Vous recevrez une demande USSD sur votre téléphone à confirmer. Le dépôt est crédité dès confirmation.', order: 3 },
      ],
    },
  ];

  for (const cat of faqData) {
    const category = await prisma.faqCategory.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, order: cat.order },
      create: { slug: cat.slug, name: cat.name, order: cat.order },
    });
    for (const item of cat.items) {
      const existing = await prisma.faqItem.findFirst({
        where: { categoryId: category.id, question: item.question },
      });
      if (!existing) {
        await prisma.faqItem.create({
          data: { categoryId: category.id, ...item, isPublished: true },
        });
      } else {
        await prisma.faqItem.update({
          where: { id: existing.id },
          data: { answer: item.answer, order: item.order },
        });
      }
    }
  }

  console.log('Seed Mbongo terminé avec succès.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
