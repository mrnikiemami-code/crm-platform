#!/usr/bin/env bash
# Run from a checked-out release. Do not fetch or execute remote shell scripts.
set -euo pipefail
umask 077
source_dir=$(cd "$(dirname "$0")/.." && pwd)
tag=${VERSION:-local}
[[ "$tag" =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$ ]] || { echo "Invalid CRM image tag" >&2; exit 1; }
command -v openssl >/dev/null
docker compose version >/dev/null
docker image inspect "crm-platform:$tag" >/dev/null || {
  echo "Build or load crm-platform:$tag before installation." >&2
  exit 1
}
read -r -p 'New installation directory [crm]: ' target
target=${target:-crm}
mkdir -- "$target"
cd -- "$target"
cp "$source_dir/docker-compose.yml" .
read -r -p 'Host port [3000]: ' port
port=${port:-3000}
[[ "$port" =~ ^[1-9][0-9]{0,4}$ ]] && (( port <= 65535 )) || { echo 'Invalid port' >&2; exit 1; }
sed -e "s/^TAG=.*/TAG=$tag/" -e "s|^SERVER_URL=.*|SERVER_URL=http://localhost:$port|" "$source_dir/.env.example" > .env
encryption=$(openssl rand -base64 32)
password=$(openssl rand -hex 32)
secret=$(openssl rand -hex 32)
printf '\nCRM_HOST_PORT=%s\nENCRYPTION_KEY=%s\nPG_DATABASE_PASSWORD=%s\nAPP_SECRET=%s\n' "$port" "$encryption" "$password" "$secret" >> .env
docker compose config --quiet
read -r -p 'Start the CRM now? [y/N] ' answer
case "$answer" in
  y|Y|yes|YES) docker compose up -d --wait --wait-timeout 300
    echo "CRM available at http://localhost:$port"
    if command -v xdg-open >/dev/null || command -v open >/dev/null; then
      read -r -p 'Open the browser? [y/N] ' browser
      if [[ "$browser" =~ ^[yY]$ ]]; then
        if command -v open >/dev/null; then open "http://localhost:$port"; else xdg-open "http://localhost:$port"; fi
      fi
    fi ;;
  *) echo 'Prepared. Start with docker compose up -d in the installation directory.' ;;
esac
