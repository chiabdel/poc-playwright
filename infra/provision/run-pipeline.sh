#!/usr/bin/env bash
# Lance le pipeline E2E sur main via l'API (équivalent du bouton « Run pipeline »)
# et attend son résultat. Variables facultatives : DATEBOOK_URL, DATEBOOK_USER.
# Code de sortie 0 si le pipeline réussit.
set -euo pipefail

: "${GITLAB_URL:?}" "${POC_ADMIN_TOKEN:?}" "${PROJECT_NAME:?}"
API="$GITLAB_URL/api/v4"
PROJECT_ENC="root%2F$PROJECT_NAME"
api() { curl -sS --fail-with-body -H "PRIVATE-TOKEN: $POC_ADMIN_TOKEN" "$@"; }

BODY=$(jq -n --arg url "${DATEBOOK_URL:-}" --arg user "${DATEBOOK_USER:-}" '
  {ref: "main", variables: (
    [ (if $url  != "" then {key: "DATEBOOK_URL",  value: $url}  else empty end),
      (if $user != "" then {key: "DATEBOOK_USER", value: $user} else empty end) ])}')

if ! PIPELINE=$(api -X POST -H 'Content-Type: application/json' -d "$BODY" "$API/projects/$PROJECT_ENC/pipeline"); then
    echo "Création du pipeline refusée par GitLab : $PIPELINE"
    exit 1
fi
ID=$(jq -r .id <<< "$PIPELINE")
echo "Pipeline #$ID lancé : $(jq -r .web_url <<< "$PIPELINE")"

while :; do
    STATUS=$(api "$API/projects/$PROJECT_ENC/pipelines/$ID" | jq -r .status)
    case "$STATUS" in
        success|failed|canceled|skipped) break ;;
    esac
    echo "  statut : $STATUS"
    sleep 10
done

echo "Résultat : $STATUS"
api "$API/projects/$PROJECT_ENC/pipelines/$ID/test_report" \
    | jq -r '"Tests : \(.total_count) au total, \(.success_count) réussis, \(.failed_count) en échec, \(.skipped_count) ignorés"' || true
[ "$STATUS" = success ]
