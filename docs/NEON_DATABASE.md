# Base de donnees Neon

Neon est le fournisseur PostgreSQL retenu pour Mbongo. L'application, les
migrations et le seed partagent le controle de connexion defini dans
`mbongo-backend/src/config/database-config.ts`.

Les connexions a un autre fournisseur sont refusees au demarrage. Une base
locale n'est autorisee que dans un environnement explicite `NODE_ENV=test`
pour les tests automatises. Les environnements utilisateurs utilisent Neon.

## Configuration

- `DATABASE_URL` est la connexion applicative, generalement poolee.
- `DATABASE_URL_UNPOOLED` est la connexion directe pour les migrations.
- Les alias de l'integration Neon `MBONGO_URL`, `MBONGO_URL_UNPOOLED` et
  `DIRECT_URL` restent compatibles. Tous les alias configures doivent viser
  le meme endpoint Neon et la meme base, avec TLS obligatoire.
- Les connexions comportant une surcharge du serveur ou de la base dans les
  parametres URL sont refusees. Les messages d'erreur masquent les identifiants.

Utiliser des branches Neon distinctes pour developpement, recette et production.
Ne pas reutiliser la base de production pour les tests ou executer le seed sur
les donnees utilisateurs. Les modeles `.env*.example` ne contiennent pas de
secrets ; les fichiers `.env*` reels restent exclus de Git.

Les fichiers locaux `.env`, `.env.vercel`, `.env.local`, `.env.migration` et
`.env.release-online` ont ete alignes sur les connexions Neon deja presentes
dans `.env.local`. Cette modification locale ne change pas les variables d'un
deploiement deja en ligne.

## Deploiement et acces

Pour chaque environnement heberge, configurer les URLs Neon via son gestionnaire
de secrets et supprimer ou aligner les anciens alias PostgreSQL avant de deployer
le code. Une configuration obsolete echouera explicitement ; aucun retour vers
Supabase n'est prevu.

La configuration locale et les tests ne prouvent pas la disponibilite du serveur
Neon. Verifier separement l'acces PostgreSQL de l'application et, si necessaire,
l'acces HTTPS du pilote officiel Neon pour les operations de maintenance.
Les operations sur les donnees exigent un acces autorise et une sauvegarde dans
la base. Elles ne sont jamais declenchees automatiquement par un deploiement.

La demande actuelle remplace la cible de base locale decrite dans l'ancien guide
Ubuntu : utiliser le modele `deploy/ubuntu/backend.env.example` mis a jour et
conserver Neon comme base de l'API deployee.
