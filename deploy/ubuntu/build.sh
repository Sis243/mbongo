#!/usr/bin/env bash
# Run as the mbongo account from an inactive release, never the live directory.
set -euo pipefail
if [[ "$(uname -s)" != Linux ]]; then echo "Compiler sur Ubuntu." >&2; exit 1; fi
if [[ "$EUID" -eq 0 ]]; then echo "Compiler avec le compte mbongo, pas root." >&2; exit 1; fi
root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)"
if [[ -e /opt/mbongo/current ]] && [[ "$root" == "$(readlink -f /opt/mbongo/current)" ]]; then
    echo "Utiliser une nouvelle release, pas celle actuellement active." >&2
    exit 1
fi
command -v node >/dev/null
command -v npm >/dev/null
node -e 'if (Number(process.versions.node.split(".")[0]) < 22) { console.error("Node.js 22 ou plus requis pour ce deploiement"); process.exit(1); }'
for app in mbongo-backend mbongo-admin; do
    if find "$root/$app" -maxdepth 1 -type f -name '.env*' ! -name '*.example' -print -quit | grep -q .; then
        echo "Retirer les fichiers .env reels de la release; utiliser /etc/mbongo." >&2
        exit 1
    fi
done
export NEXT_TELEMETRY_DISABLED=1
# Prisma generation/validation needs a syntactically valid URL, not a real DB.
export DATABASE_URL='postgresql://build:build@127.0.0.1:1/mbongo_build?schema=public'
unset MBONGO_URL MBONGO_URL_UNPOOLED DATABASE_URL_UNPOOLED
cd "$root/mbongo-backend"
npm ci --include=dev
npm run prisma:validate
npm run build
test -f dist/src/main.js
cd "$root/mbongo-admin"
export BACKEND_API_URL=http://127.0.0.1:1
npm ci --include=dev
npm run build
test -f .next/BUILD_ID
echo "Compilation terminee. Aucune migration de base ni activation de service effectuee."
