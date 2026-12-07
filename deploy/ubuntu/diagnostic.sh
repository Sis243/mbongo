#!/usr/bin/env bash
set -euo pipefail
if [[ "$(uname -s)" != Linux ]] || ! command -v systemctl >/dev/null; then
    echo "Ouvrez la session SSH Ubuntu, pas le terminal local MobaXterm." >&2
    exit 1
fi
printf '\n--- Serveur ---\n'
whoami
hostname
cat /etc/os-release
printf '\n--- Ressources ---\n'
free -h
df -h /
printf '\n--- Outils ---\n'
for tool in node npm nginx psql pg_dump pg_restore; do
    command -v "$tool" || true
done
if command -v node >/dev/null; then node --version; fi
printf '\n--- Ports en ecoute ---\n'
ss -lnt
printf '\n--- Services actifs ---\n'
systemctl --type=service --state=running --no-pager
