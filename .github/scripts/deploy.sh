#!/usr/bin/env bash
# Asks Coolify to put the current main branch live, then waits until the new version answers.
# Needs COOLIFY_WEBHOOK (the app's "Deploy Webhook" address), COOLIFY_TOKEN (an API token with
# only the "deploy" permission) and SITE_URL.
set -euo pipefail

TRIES="${TRIES:-90}"
WAIT="${WAIT:-10}"

if [ -z "${COOLIFY_WEBHOOK:-}" ] || [ -z "${COOLIFY_TOKEN:-}" ]; then
  echo "::warning::Not deployed: the COOLIFY_WEBHOOK and COOLIFY_TOKEN secrets are not set yet."
  exit 0
fi

started_at() { { curl -fsS -m 10 "$SITE_URL/api/health" 2>/dev/null || true; } | jq -r '.startedAt // empty' 2>/dev/null || true; }

before="$(started_at)"

# The token goes in through stdin so that it never shows in a process list or the log.
# The answer is not printed either: this repository's logs are public.
code="$(printf 'header = "Authorization: Bearer %s"\n' "$COOLIFY_TOKEN" |
  curl -sS -m 60 -o /dev/null -w '%{http_code}' -X POST -K - "$COOLIFY_WEBHOOK")" || true
if [ "$code" != 200 ]; then
  echo "::error::Coolify did not accept the deploy (HTTP ${code:-none}). The live site was not changed."
  exit 1
fi
echo "Coolify accepted the deploy. Waiting for the new version."

for _ in $(seq "$TRIES"); do
  sleep "$WAIT"
  now="$(started_at)"
  if [ -n "$now" ] && [ "$now" != "$before" ] && curl -fsS -m 10 -o /dev/null "$SITE_URL/login" 2>/dev/null; then
    echo "The new version is live on $SITE_URL (started $now)."
    exit 0
  fi
done

echo "::error::The new version did not come up in time. Check this deployment's log in Coolify."
exit 1
