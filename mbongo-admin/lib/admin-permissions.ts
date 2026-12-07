export const permissionLabels: Record<string, string> = {
  VIEW_DASHBOARD: 'Consulter le tableau de bord', MANAGE_USERS: 'Gérer les utilisateurs',
  REVIEW_KYC: 'Vérifier et valider les identités (KYC)', REVIEW_BUSINESS_APPLICATIONS: 'Valider les dossiers agents et marchands',
  VIEW_TRANSACTIONS: 'Consulter les opérations financières', MANAGE_TRANSACTIONS: 'Gérer les opérations et les agents',
  MANAGE_CARDS: 'Gérer les cartes', MANAGE_MERCHANTS: 'Gérer les marchands', MANAGE_SUPPORT: 'Traiter les demandes d’assistance',
  VIEW_AUDIT: 'Consulter le journal d’audit', MANAGE_SETTINGS: 'Gérer le paramétrage et les administrateurs',
  MANAGE_ADMINS: 'Gérer les administrateurs', MANAGE_ROLES: 'Gérer les rôles et permissions',
  VIEW_TOLL: 'Consulter les opérations de péage', MANAGE_TOLL: 'Gérer le péage', APPROVE_TOLL_BANK: 'Valider les règlements bancaires du péage', EXPORT_TOLL: 'Exporter les rapports de péage',
};
const roleLabels: Record<string, string> = {
  SUPER_ADMIN: 'Super administrateur', ADMIN: 'Administrateur', SUPPORT: 'Assistance clientèle', OPERATIONS: 'Direction des opérations',
  KYC_REVIEWER: 'Contrôle des identités', AUDITOR: 'Auditeur', MANAGER: 'Responsable', FINANCE: 'Service financier',
};
const humanize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).toLowerCase().replaceAll('_', ' ');
export const permissionLabel = (name: string) => permissionLabels[name] ?? humanize(name);
export const roleLabel = (name: string) => roleLabels[name] ?? rolePresets.find(role => role.name === name)?.label ?? humanize(name);

export const rolePresets = [
  { name: 'ASSISTANCE_CLIENTELE', label: 'Assistance clientèle', description: 'Répond aux demandes et suit les réclamations des clients.', permissions: ['VIEW_DASHBOARD', 'MANAGE_SUPPORT'] },
  { name: 'CONTROLE_IDENTITES', label: 'Contrôle des identités et dossiers', description: 'Examine les pièces KYC et les demandes d’accès agent ou marchand.', permissions: ['VIEW_DASHBOARD', 'REVIEW_KYC', 'REVIEW_BUSINESS_APPLICATIONS'] },
  { name: 'DIRECTION_OPERATIONS', label: 'Direction des opérations', description: 'Suit les transactions, gère les agents et leurs plafonds ainsi que les comptes marchands.', permissions: ['VIEW_DASHBOARD', 'VIEW_TRANSACTIONS', 'MANAGE_TRANSACTIONS', 'MANAGE_MERCHANTS'] },
  { name: 'SERVICE_CARTES', label: 'Service des cartes', description: 'Administre les cartes et consulte les opérations correspondantes.', permissions: ['VIEW_DASHBOARD', 'VIEW_TRANSACTIONS', 'MANAGE_CARDS'] },
  { name: 'AUDIT_CONTROLE', label: 'Audit et contrôle', description: 'Consulte les transactions et la traçabilité, sans droit de modifier les opérations.', permissions: ['VIEW_DASHBOARD', 'VIEW_TRANSACTIONS', 'VIEW_AUDIT'] },
  { name: 'ADMINISTRATION_SYSTEME', label: 'Administration du système', description: 'Gère le paramétrage, les administrateurs et l’attribution des rôles.', permissions: ['VIEW_DASHBOARD', 'MANAGE_SETTINGS', 'VIEW_AUDIT'] },
] as const;
