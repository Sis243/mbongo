import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const STATIC_FAQ = [
  {
    id: 'cat-compte', name: 'Compte & Inscription', order: 1,
    items: [
      { id: 'q1', question: 'Comment créer un compte MBONGO ?', answer: 'Téléchargez l\'application MBONGO, appuyez sur "S\'inscrire", entrez votre numéro de téléphone et créez votre PIN à 4 chiffres. Votre compte est actif immédiatement.', order: 1 },
      { id: 'q2', question: 'Comment réinitialiser mon PIN ?', answer: 'Sur l\'écran de connexion, appuyez sur "PIN oublié ?". Vous recevrez un code SMS sur votre numéro enregistré pour créer un nouveau PIN.', order: 2 },
      { id: 'q3', question: 'Qu\'est-ce que le KYC ?', answer: 'Le KYC (Know Your Customer) est une vérification d\'identité obligatoire. Vous devez prendre en photo votre pièce d\'identité recto/verso et un selfie tenant un papier avec votre nom et "MBONGO". Cela sécurise votre compte.', order: 3 },
    ],
  },
  {
    id: 'cat-wallet', name: 'Wallet & Transactions', order: 2,
    items: [
      { id: 'q4', question: 'Comment envoyer de l\'argent ?', answer: 'Depuis l\'accueil, appuyez sur "Envoyer", entrez le numéro de téléphone du destinataire, le montant, confirmez avec votre PIN. Le transfert est instantané.', order: 1 },
      { id: 'q5', question: 'Quels sont les frais de transfert ?', answer: 'Les transferts entre wallets MBONGO sont à 0,5% du montant. Les retraits sont à 1%. Les paiements marchands et airtime sont sans frais.', order: 2 },
      { id: 'q6', question: 'Comment retirer mon argent ?', answer: 'Vous pouvez retirer via un agent MBONGO agréé, ou générer un code retrait sans carte (valable 2h) depuis l\'application. Présentez le code à l\'agent.', order: 3 },
      { id: 'q7', question: 'Comment faire un échange USD/CDF ?', answer: 'Depuis le menu Échange, choisissez la direction (CDF → USD ou USD → CDF), entrez le montant. Le taux affiché est le taux Achat (2350 CDF/USD) ou Vente (2250 CDF/USD). Confirmez pour exécuter.', order: 4 },
    ],
  },
  {
    id: 'cat-securite', name: 'Sécurité', order: 3,
    items: [
      { id: 'q8', question: 'Mon argent est-il sécurisé ?', answer: 'Oui. Toutes les transactions sont chiffrées. Votre PIN est hashé et jamais stocké en clair. Le solde est masqué par défaut et nécessite votre PIN pour être visible.', order: 1 },
      { id: 'q9', question: 'Que faire si je perds mon téléphone ?', answer: 'Contactez immédiatement le support MBONGO. Votre compte est lié à votre numéro de téléphone et protégé par PIN — personne ne peut accéder à votre argent sans le PIN.', order: 2 },
    ],
  },
  {
    id: 'cat-services', name: 'Services', order: 4,
    items: [
      { id: 'q10', question: 'Puis-je acheter du crédit téléphonique ?', answer: 'Oui, depuis Services → Airtime. Entrez le numéro à recharger et le montant. Compatible avec tous les opérateurs disponibles.', order: 1 },
      { id: 'q11', question: 'Comment devenir agent MBONGO ?', answer: 'Contactez le support MBONGO avec vos informations. Après vérification, vous recevrez vos accès agent pour effectuer des Cash-In et Cash-Out pour vos clients.', order: 2 },
    ],
  },
];

@Injectable()
export class FaqService {
  constructor(private readonly prisma: PrismaService) {}

  // ── Public ─────────────────────────────────────────────────────────────────

  async listPublic() {
    const categories = await this.prisma.faqCategory.findMany({
      orderBy: { order: 'asc' },
      include: {
        items: {
          where: { isPublished: true },
          orderBy: { order: 'asc' },
          select: { id: true, question: true, answer: true, order: true },
        },
      },
    });
    const active = categories.filter((c) => c.items.length > 0);
    if (active.length > 0) return active;
    // Retourne des questions de départ si la base est vide
    return STATIC_FAQ;
  }

  // ── Backoffice: catégories ─────────────────────────────────────────────────

  async listCategories() {
    return this.prisma.faqCategory.findMany({
      orderBy: { order: 'asc' },
      include: { _count: { select: { items: true } } },
    });
  }

  async createCategory(data: { name: string; slug: string; order?: number }) {
    return this.prisma.faqCategory.create({ data });
  }

  async updateCategory(id: string, data: { name?: string; slug?: string; order?: number }) {
    await this._categoryOrFail(id);
    return this.prisma.faqCategory.update({ where: { id }, data });
  }

  async deleteCategory(id: string) {
    await this._categoryOrFail(id);
    await this.prisma.faqCategory.delete({ where: { id } });
  }

  // ── Backoffice: items ──────────────────────────────────────────────────────

  async listItems(categoryId?: string) {
    return this.prisma.faqItem.findMany({
      where: categoryId ? { categoryId } : undefined,
      orderBy: [{ categoryId: 'asc' }, { order: 'asc' }],
      include: { category: { select: { name: true } } },
    });
  }

  async createItem(data: {
    categoryId: string;
    question: string;
    answer: string;
    order?: number;
    isPublished?: boolean;
  }) {
    await this._categoryOrFail(data.categoryId);
    return this.prisma.faqItem.create({ data });
  }

  async updateItem(
    id: string,
    data: { question?: string; answer?: string; order?: number; isPublished?: boolean; categoryId?: string },
  ) {
    await this._itemOrFail(id);
    return this.prisma.faqItem.update({ where: { id }, data });
  }

  async deleteItem(id: string) {
    await this._itemOrFail(id);
    await this.prisma.faqItem.delete({ where: { id } });
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private async _categoryOrFail(id: string) {
    const c = await this.prisma.faqCategory.findUnique({ where: { id } });
    if (!c) throw new NotFoundException(`Catégorie FAQ introuvable: ${id}`);
    return c;
  }

  private async _itemOrFail(id: string) {
    const i = await this.prisma.faqItem.findUnique({ where: { id } });
    if (!i) throw new NotFoundException(`Question FAQ introuvable: ${id}`);
    return i;
  }
}
