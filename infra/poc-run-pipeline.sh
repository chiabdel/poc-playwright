#!/usr/bin/env bash
# Lance le pipeline E2E (équivalent de « Run pipeline » dans GitLab) et attend le résultat.
# Options : --url <URL cible>  --user <identifiant>  (par défaut : la maquette du POC)
set -euo pipefail
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

while [ $# -gt 0 ]; do
    case "$1" in
        --url)  export DATEBOOK_URL_OVERRIDE="$2"; shift 2 ;;
        --user) export DATEBOOK_USER_OVERRIDE="$2"; shift 2 ;;
        *) echo "Option inconnue : $1"; exit 2 ;;
    esac
done

docker compose run --rm provisioner /usr/local/bin/run-pipeline.sh
