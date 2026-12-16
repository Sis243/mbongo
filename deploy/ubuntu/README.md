# Mbongo : deploiement Ubuntu sans Docker

La base applicative reste sur Neon, selon la decision du 16 decembre 2026.
Utiliser [la configuration Neon](../../docs/NEON_DATABASE.md) et le modele
`backend.env.example` actualise. Les anciennes etapes de restauration locale
ci-dessous sont historiques et ne font plus partie de la cible de deploiement.

## Etat et architecture

Ce dossier prepare l'installation ; il ne deploie rien automatiquement.
Le serveur SSH observe est `cadeco-zabbix` : confirmer avec l'equipe si ce
serveur est partage avant d'y ajouter des services ou de toucher aux ports.
Dans MobaXterm, le terminal `/home/mobaxterm` avec un hostname `DESKTOP-...`
est celui du PC Windows. Utiliser l'onglet SSH `flory@cadeco-zabbix`.

- API : NestJS 11, Prisma 6, PostgreSQL ; port interne 3100.
- Administration : Next.js 16 ; port interne 3101, proxy `/api/proxy` vers l'API.
- Mobile : Flutter ; l'URL peut deja etre fournie par `MBONGO_API_BASE_URL`.
- Le code prend en charge les variables Neon `MBONGO_URL*`. Cela ne prouve
  pas la base effectivement utilisee en production. Aucune dependance SDK
  Supabase n'a ete identifiee dans le code applicatif examine.
- Les documents KYC peuvent etre dans Firebase Storage ou en base64 en base.
  `KYC_UPLOAD_DIR` est exige au demarrage mais ne remplace pas Firebase.
- SMS, emails, notifications, paiements et banque restent des integrations
  a inventorier. Les liens KYC email et certains liens de paiement/version
  contiennent encore des valeurs Vercel par defaut : les verifier avant bascule.
- Le module Peage comporte des restrictions explicites au projet Vercel.
  Il reste desactive dans ce modele. Ne pas simuler un identifiant Vercel
  pour contourner ces restrictions ; son fonctionnement local reste a traiter.

## 1. Diagnostic (lecture seule)

Dans la session SSH, executer `bash deploy/ubuntu/diagnostic.sh` apres transfert
du dossier, ou saisir `hostname`, `free -h`, `df -h /`, `ss -lnt` et
`systemctl --type=service --state=running --no-pager` separement.
Verifier les ports 80/443/3100/3101, les services existants et les ressources.
Si des caracteres `^[[200~` apparaissent, faire Ctrl+C puis saisir la commande
manuellement pour eviter les marqueurs de collage.

## 2. Preparer le serveur

L'equipe systeme doit fournir Node.js maintenu (22 ou 24), npm, Nginx,
les outils PostgreSQL adaptes a la version source, deux noms DNS et leurs
certificats TLS. Les services supposent `/usr/bin/node` (verifier `command -v node`).
Ne pas modifier globalement Node si d'autres applications en dependent.
Conserver l'acces SSH/VPN existant ; ne pas reinitialiser le pare-feu.
Seuls les ports HTTPS necessaires doivent etre accessibles aux utilisateurs ;
3100, 3101 et PostgreSQL restent internes. Definir si les mobiles utilisent
Internet ou le VPN. Le certificat doit etre reconnu par les telephones.

Commandes de preparation, une fois ce diagnostic valide par l'equipe :

```bash
sudo useradd --system --create-home --home-dir /var/lib/mbongo --shell /usr/sbin/nologin mbongo
sudo install -d -o mbongo -g mbongo -m 750 /opt/mbongo/releases /var/lib/mbongo/kyc
sudo install -d -o root -g root -m 700 /etc/mbongo
```

Si le compte existe deja, le reutiliser apres verification. Transferer les sources
actuelles dans `/opt/mbongo/releases/DATE-IDENTIFIANT`, y compris le dossier
`mbongo-admin` qui est un depot Git imbrique. Un simple clone du parent ne suffit
pas a recuperer son contenu et les modifications locales non commitees.
Exclure `.git`, `node_modules`, `dist`, `.next`, `.env*` reels, journaux, cles Android,
comptes de service et donnees personnelles. Conserver les modeles `*.example`.
Ne pas copier les dependances Windows : Prisma/bcrypt doivent etre installes sur Linux.
Faire appartenir cette nouvelle release a `mbongo:mbongo`.

## 3. Compiler la nouvelle release

```bash
sudo -u mbongo bash /opt/mbongo/releases/DATE-IDENTIFIANT/deploy/ubuntu/build.sh
```

Cette etape installe les dependances verrouillees et compile les deux services.
Elle ne migre pas la base. Le fichier Nest produit est `dist/src/main.js`.
Ne pas lancer `npm ci` ou recompiler dans la release qui sert les utilisateurs.

## 4. Configurer les secrets

Copier `backend.env.example` et `admin.env.example` dans `/etc/mbongo/backend.env`
et `/etc/mbongo/admin.env` (root, mode 600), puis les remplir sur le serveur.
Ces fichiers sont lus par systemd. Garder les valeurs sur une ligne ; ne pas
utiliser d'expansion `$VARIABLE`. Les domaines `.example` sont a remplacer.
Ne jamais envoyer les secrets dans le chat ou les commiter.

Generer deux secrets distincts avec `openssl rand -hex 48` pour un nouvel
environnement. Pour une migration, choisir explicitement si l'on conserve
les secrets existants ou invalide les sessions par rotation. Les mots de passe
utilisateurs sont dans la base : ne pas les remplacer par un seed.

`DATABASE_URL` doit pointer sur une COPIE de test pour la recette.
Ne pas laisser `MBONGO_URL` ou `MBONGO_URL_UNPOOLED` dans l'environnement :
ces variables Neon ont priorite a certains endroits et pourraient garder
l'application ou les migrations sur l'ancienne base.
Transferer les parametres reels des fournisseurs par un canal securise.
L'admin utilise `BACKEND_API_URL=http://127.0.0.1:3100` et
`BACKOFFICE_WEB_ORIGIN=https://DOMAINE_ADMIN` pour ses controles d'origine.
HTTPS est obligatoire : les cookies de session sont Secure en production.

## 5. Restaurer la base et les fichiers

Faire d'abord une sauvegarde PostgreSQL complete au format custom avec
`pg_dump`, puis tester `pg_restore` sur une base vide distincte. Utiliser
un client de version compatible avec le serveur source et une connexion
directe pour l'export, pas un pool transactionnel. Fournir les identifiants
par `.pgpass` (mode 600) ou un mecanisme de secrets, pas dans l'historique.
Ne pas exporter/restaurer uniquement les tables de portefeuille : conserver
users, sessions, roles, historique, sequences et `_prisma_migrations`.
Comparer comptes de lignes et totaux CDF/USD avant et apres restauration.

### Particularite Neon verifiee le 5 decembre 2026

La sauvegarde de la source Neon PostgreSQL 17.12 contient des attributs internes
de colonnes `pg_attver`. PostgreSQL 18 standard les refuse. Conserver l'archive
originale et preparer uniquement le schema avec le script fourni :

```bash
python3 deploy/ubuntu/prepare-neon-restore.py sauvegarde.dump schema-portable.sql
```

Sur une base de recette VIDE, avec les parametres PostgreSQL de la CIBLE deja
charges : restaurer le schema avec `psql -X -v ON_ERROR_STOP=1 -f schema-portable.sql`,
puis `pg_restore --section=data --no-owner --no-privileges --exit-on-error sauvegarde.dump`,
puis `pg_restore --section=post-data --no-owner --no-privileges --exit-on-error sauvegarde.dump`.
Le script ne modifie aucune donnee ni l'archive. La repetition locale du 5 decembre
a conserve les 68 tables, 24 utilisateurs, 152 transactions, 213 ecritures et les
totaux financiers. Cela ne constitue pas une restauration sur le serveur Ubuntu
de l'organisation : son acces reste a retablir.

Identifier la source reelle : Neon, Supabase ou les deux. Si des services
Supabase Auth/Storage/Functions sont utilises hors du code examine, les
inventorier et les migrer aussi. Copier les objets Firebase et toute piece KYC
separement si l'objectif est de supprimer les dependances cloud. Une restauration
SQL ne rapatrie pas les fichiers distants. Verifier les liens de documents.

Apres restauration, executer d'abord `prisma migrate status` depuis le dossier
backend avec les variables de la base CIBLE chargees de facon securisee.
Examiner les migrations en attente avant `npm run db:migrate:deploy`.
Les migrations locales existantes touchent aux montants financiers : valider
leur compatibilite sur la copie et sauvegarder avant application.
Ne pas utiliser `prisma migrate reset`, `db push` ou `db:seed` sur les donnees migrees.

## 6. Activer les services et HTTPS

Apres compilation, configuration et restauration de test, creer le lien
`/opt/mbongo/current` vers la nouvelle release. Sur une premiere installation :

```bash
sudo ln -s /opt/mbongo/releases/DATE-IDENTIFIANT /opt/mbongo/current
sudo install -m 644 /opt/mbongo/current/deploy/ubuntu/mbongo-backend.service /etc/systemd/system/
sudo install -m 644 /opt/mbongo/current/deploy/ubuntu/mbongo-admin.service /etc/systemd/system/
sudo systemd-analyze verify /etc/systemd/system/mbongo-backend.service /etc/systemd/system/mbongo-admin.service
sudo systemctl daemon-reload
sudo systemctl enable --now mbongo-backend mbongo-admin
curl --fail http://127.0.0.1:3100/health
curl --fail --head http://127.0.0.1:3101/
```

Adapter `nginx.conf.example`, installer les certificats puis ajouter ce site
a la configuration Nginx existante. Verifier `sudo nginx -t` AVANT de recharger
avec `sudo systemctl reload nginx`. Ne pas ecraser la configuration Zabbix.
Les ports Node sont lies a 127.0.0.1. Le modele ecrase X-Forwarded-For et l'API
ne fait confiance au proxy local que si `TRUST_PROXY_LOOPBACK=true`.
L'admin fait lui-meme proxy : son limiteur API partage actuellement l'adresse
locale entre administrateurs ; verifier ce point sous charge avant ouverture.

## 7. Recette puis bascule

Tester HTTPS, connexion mobile/admin, mot de passe initial, droits, expiration
et reinitialisation de session, KYC et documents prives, soldes CDF/USD et
transactions en environnement de recette. Tester les fournisseurs en sandbox.
Verifier les webhooks entrants : un serveur uniquement accessible par VPN
ne sera pas joignable directement par les prestataires de paiement publics.
`/health` indique la vie du processus ; verifier egalement une lecture reelle
de la base via `/version` et une connexion autorisee.

Compiler le mobile avec la nouvelle URL, sans modifier le defaut existant :

```bash
flutter build apk --release --dart-define=MBONGO_ENVIRONMENT=production --dart-define=MBONGO_API_BASE_URL=https://api.VOTRE-DOMAINE
```

Prevoir la distribution et la mise a jour des anciens mobiles qui utilisent
encore l'adresse Vercel. Reconfigurer les URL de callbacks, emails, paiements
et telechargements. Ne pas publier cette version mobile avant la recette.

Les modeles `deploy/mobile/*.example.json` peuvent aussi etre fournis avec
`--dart-define-from-file`. Ils ne contiennent aucun secret. Une compilation
`MBONGO_ENVIRONMENT=production` exige une URL API explicite. Pour l'API,
`MBONGO_ENVIRONMENT` identifie l'environnement metier et `NODE_ENV` garde ses
controles de securite. Les bases, secrets et fournisseurs de recette doivent
etre configures separement : un libelle d'environnement ne les isole pas.
Depuis le correctif du 6 decembre, le mode de comptes par defaut est `self-service` :
connexion, inscription avec verification SMS et recuperation du PIN habituelles.
Le mode `managed` n'est active que par configuration explicite. Il ne doit pas
etre impose lors d'une mise a jour ordinaire de l'application.

Transmettre `FICHE-ADRESSE-APPLICATIVE.txt` au technicien pour obtenir les noms DNS
et les regles reseau avant la bascule locale.

Pour la bascule finale, suspendre TOUTES les ecritures sur l'ancienne plateforme
(API, webhooks, integrations et taches), faire une derniere sauvegarde/restauration,
verifier l'integrite, puis changer les destinations et rouvrir le service.
Le flag `RELEASE_MAINTENANCE_MODE=true` existe deja dans l'API ; l'appliquer
a l'ancienne plateforme et verifier son effet sur toutes les voies d'ecriture.
Ne jamais laisser deux bases accepter des operations financieres concurrentes.
Prevoir sauvegardes regulieres base + fichiers, controle de restauration,
supervision et acces reserve a l'administration selon le reseau retenu.

## Retour arriere et diagnostic

Avant de nouvelles ecritures, l'ancienne plateforme peut etre retablie avec
la base coherente correspondante. Apres de nouvelles operations sur la cible,
arreter les ecritures et reconcilier les donnees avant tout retour : un simple
retour DNS perdrait des transactions. Pour changer de release, conserver
l'ancienne, arreter les services, changer le lien `current`, puis redemarrer.
Ne pas faire revenir le code sur un schema devenu incompatible.

```bash
sudo systemctl status mbongo-backend mbongo-admin --no-pager
sudo journalctl -u mbongo-backend -u mbongo-admin -n 100 --no-pager
```

Ne partager que des journaux expurges. Aucun acces SSH automatise, transfert
de donnees ou changement de production n'est effectue par ces fichiers.
