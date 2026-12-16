# Migration de la gestion des wallets vers CADECORE

## Decision et etat actuel

La cible retenue est de confier a CADECORE la gestion comptable des wallets,
des soldes et des mouvements. Mbongo devient le canal digital et conserve ses
fonctions de presentation, ses sessions et le suivi technique des operations.
Cette cible reprend la proposition transmise par Izidore dans
« CADECORE Integration With Mbongo_updated.docx ».

La migration est en preparation. Le projet continue de fonctionner avec son
registre local. Aucun solde ni client n'a ete migre. Le document de proposition
ne fournit pas les routes, les schemas de messages ou un sandbox executable.

## Preparation implementee

Le module existant `mbongo-backend/src/core-banking` fournit desormais :

- `CadecoreWalletPort`, contrat interne pour lister les comptes d'un client
  identifie, consulter un solde, soumettre un transfert et suivre son statut.
- Des identifiants client, compte et operation distincts des numeros de
  telephone. Chaque appel devra verifier la titularite ou le mandat cote core.
- Des montants decimaux sous forme de chaines et des poches CDF et USD distinctes.
- Une cle d'idempotence pour la soumission et le suivi d'une meme operation.
  Les etats incluent `UNKNOWN` pour permettre le rapprochement apres un timeout.
- Un adaptateur CADECORE explicitement indisponible jusqu'a implementation des
  API officielles. Il repond avec HTTP 503 et `CADECORE_NOT_CONFIGURED`.

Ce contrat est une definition interne a Mbongo, pas une specification officielle
de CADECORE. Les identifiants de liaison devront etre resolus et verifies par le
backend avant l'appel ; ils ne devront pas etre acceptes directement du mobile.
La persistence des liaisons et du journal d'idempotence reste a implementer.

`CORE_BANKING_PROVIDER=cadecore` selectionne cet adaptateur pour les fonctions
bancaires. Cette selection n'active pas la migration des wallets. Les recherches,
liaisons, consultations des comptes bancaires lies et virements banque-wallet
sont indisponibles tant que le connecteur n'est pas implemente. Les virements
ne retombent pas sur leur simulation locale dans ce mode.

Ne pas activer ce parametre sur un environnement utilisateur avant raccordement.
Il est prevu pour preparer et tester le connecteur. Les autres fonctions wallet
restent actuellement locales, meme si ce parametre est defini.

Sans ce parametre, le choix historique est conserve : Shadoz si son URL est
configuree ; simulation en developpement ; service indisponible en production
sans fournisseur. Les valeurs explicites `shadoz` et `mock` sont possibles ;
`mock` est refuse en production et staging. Aucun secret n'est configure dans
le mobile ni dans ce document.

## Repartition cible des responsabilites

| Sujet | CADECORE | Mbongo |
| --- | --- | --- |
| Identite bancaire et KYC | Identifiant client, verification et decision | Capture, transmission et affichage des statuts |
| Compte et wallet | Creation, proprietaire, mandats, devise et restrictions | References locales et presentation |
| Solde disponible et comptable | Calcul et autorite comptable | Lecture et cache date explicitement identifie |
| Mouvement et frais | Validation et ecritures comptables | Initiation, reference technique et suivi |
| Notifications | Statuts authentifies des operations | Reception, deduplication et information du client |
| Services MNO | Integration cible a confirmer avec Izidore | Parcours utilisateur et suivi |

L'existence d'un compte, un numero de telephone ou une correspondance de nom ne
prouve pas sa titularite. La liaison doit suivre une verification approuvee par
CADECORE. Les comptes sous mandat doivent porter leurs autorisations propres.

## Ecarts identifies dans le code

| Zone | Fonctionnement actuel | Adaptation necessaire |
| --- | --- | --- |
| `core-banking/core-banking.controller.ts` | Liaison sur recherche de numero, solde copie localement | Liaison client verifiee, selection parmi les comptes autorises et lecture core |
| `core-banking/shadoz-core-banking.adapter.ts` | Recherche du statut d'un compte, sans solde | Remplacement par le contrat CADECORE officiel |
| `wallet/wallet.service.ts` | Lecture des poches et du journal Prisma | Lecture CADECORE, projections locales explicitement datees |
| `transactions/transactions.service.ts` | Transferts, cash et autres mouvements locaux ; banque-wallet simule hors production | Commandes core, journal durable, suivi et rapprochement |
| `transactions/merchant-settlement.service.ts` | Reglement marchand local | Reglement et frais comptabilises dans le core |
| `payment-links` | Paiements internes et credits externes locaux | Ordres core et rapprochement des notifications de paiement |
| `cards/cards.service.ts` | Debits locaux | Reservation, debit et remboursement via le core |
| `exchange/exchange.service.ts` | Debits et credits CDF/USD locaux | Operation de change core avec taux et frais confirmes |
| `savings-goals/savings-goals.service.ts` | Epargne prelevee et restituee localement | Sous-comptes ou reservations core a definir |
| `tontine/tontine.service.ts` | Cotisations et distributions locales | Comptes collectifs, mandats et mouvements core |
| `backoffice/backoffice.service.ts` | Ajustements et credits locaux | Operations core autorisees et tracees |
| `users/users.service.ts` | Creation et initialisation du wallet local | Provisionnement core apres identification et approbation |
| `lib/services/api_service.dart` et ecrans comptes | Erreurs bancaires parfois converties en liste vide ou compte inexistant | Afficher indisponibilite, attente et statut core sans faux solde |

La liste couvre les principaux points releves, sans constituer un inventaire
exhaustif de tous les chemins d'ecriture. Un controle de toutes les mutations
Prisma, callbacks, taches et scripts est requis avant la bascule. Le module
`bank` historique contient egalement des operations de liaison : verifier son
absence des routes actives et le retirer ou l'adapter avant activation.

## Etapes de realisation

1. Obtenir les contrats et acces sandbox. Confirmer l'ouverture des wallets dans
   CADECORE, les poches CDF/USD, les frais, les reservations et les sous-comptes.
2. Persister une liaison verifiee entre `User.id` et le client CADECORE, avec
   etat et preuve de validation. Ajouter les references des comptes/wallets,
   par devise, sans reutiliser les soldes de `LinkedBankAccount` comme autorite.
   Les liaisons existantes doivent etre revalidees.
3. Implementer le connecteur serveur : authentification partenaire, scopes,
   TLS, renouvellement du jeton, delais limites et traduction des erreurs.
4. Ajouter un journal durable des commandes avant tout appel distant. Une cle
   identique avec un contenu different doit etre rejetee. Apres timeout, marquer
   l'operation incertaine et interroger le core avec la meme reference. Une erreur
   reseau ne prouve ni l'echec ni la reussite d'un debit.
5. Ajouter des notifications authentifiees avec deduplication et traitement
   des evenements hors ordre. Un statut terminal ne doit pas etre ecrase par
   un evenement ancien. Les annulations comptables restent de nouvelles ecritures
   core liees a l'operation d'origine.
6. Faire passer tous les parcours monetaires par le meme point d'acces core.
   Ne pas placer un appel HTTP dans une transaction PostgreSQL en supposant
   qu'un rollback local annulera une ecriture distante. Les ecritures locales
   deviennent des projections, actualisees apres confirmation du core.
7. Ajouter l'onboarding CADECORE, le suivi KYC et les demandes d'ouverture de
   compte. Distinguer creation du client et creation du compte. Les utilisateurs
   non identifies restent dans un parcours limite en attente de validation.
8. Realiser le rapprochement et la migration comptable ci-dessous, puis activer
   progressivement les lectures et operations core sur un perimetre defini.

## Migration des soldes existants

Avant la bascule, inventorier les soldes par devise et les engagements associes :
epargne, tontines, retraits reserves, cartes, paiements et reglements en cours.
Reconstituer leurs contreparties comptables pour eviter de compter deux fois
des fonds deja sortis du disponible.

Faire une repetition en sandbox avec un export date et un rapport d'ecarts.
Pour la bascule reelle, suspendre les nouvelles mutations, drainer ou isoler les
operations en cours, enregistrer le point d'arret et exporter l'etat final.
Creer les wallets core et leurs ecritures d'ouverture avec des references de
migration stables et rejouables sans duplication. Comparer les totaux CDF et USD,
les soldes individuels et les engagements ; tout ecart doit etre explique.

Le passage a CADECORE doit etre atomique pour un wallet et son ensemble de
parcours. Aucun debit local ne doit rester possible pour un wallet migre.
Conserver le journal historique Mbongo en lecture pour l'audit et la continuite
de l'historique utilisateur.

Avant les premieres ecritures core, un retour a l'ancien service est possible
si aucun mouvement n'a ete perdu. Apres des ecritures core, ne pas reactiver un
ancien solde local : suspendre les operations concernees et effectuer un
rapprochement comptable avant toute decision de retour.

## Informations attendues de CADECORE

- Documentation OpenAPI ou equivalente et comptes sandbox de test.
- Authentification partenaire, scopes, rotation des secrets et limites d'appel.
- Verification d'identite, preuve de titularite, mandats et cycle de vie KYC.
- Creation des clients, ouverture des comptes et representation des wallets.
- Soldes disponible et comptable, reservations, devises et precision monetaire.
- Ordre de transfert atomique entre compte et wallet, frais et limites.
- Garantie d'idempotence, recherche par reference et delai de conservation.
- Statuts, annulations, rejets et comportement en cas de timeout.
- Authentification des notifications, rejeu, ordre et deduplication.
- Releves et mecanismes de rapprochement, migrations des soldes d'ouverture.
- Position retenue pour MNO, cartes, epargne, tontines et reglements marchands.

La connexion reelle et la migration restent bloquees par ces contrats externes.
Le socle ajoute permet de les implementer sans inventer des routes CADECORE.
