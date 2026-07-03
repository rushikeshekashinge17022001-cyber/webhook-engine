#!/usr/bin/env bash
# Sends one signed webhook to a running instance of the API — the manual
# "how do I simulate an incoming webhook" path referenced in the README.
#
# Usage:
#   ./scripts/send-webhook.sh <tenantId> [secret] [eventType] [body] [source]
#
# Env overrides:
#   API_URL             default http://localhost:3000
#   IDEMPOTENCY_KEY     default a fresh random one (so re-running always
#                       creates a new event); pass the same value twice to
#                       demonstrate the duplicate-delivery / no-double-
#                       processing behavior.
#
# Example — first delivery, then an exact resend to prove idempotency:
#   KEY=order-1001
#   IDEMPOTENCY_KEY=$KEY ./scripts/send-webhook.sh <tenantId> dev-secret order.created '{"orderId":"1001","total":750}'
#   IDEMPOTENCY_KEY=$KEY ./scripts/send-webhook.sh <tenantId> dev-secret order.created '{"orderId":"1001","total":750}'
set -euo pipefail

TENANT_ID="${1:?Usage: send-webhook.sh <tenantId> [secret] [eventType] [body] [source]}"
SECRET="${2:-dev-secret}"
EVENT_TYPE="${3:-order.created}"
# Not inlined as ${4:-{"orderId":...}} — bash's parser mismatches the
# literal braces in that default word and appends a stray trailing "}" to
# BODY even when $4 IS provided (verified: bash -c 'X=hi; Y="${X:-{\"a\":1}}"; echo $Y'
# prints "hi}"). Building the default separately sidesteps the ambiguity.
DEFAULT_BODY="{\"orderId\":\"$(date +%s)\",\"total\":750}"
BODY="${4:-$DEFAULT_BODY}"
SOURCE="${5:-generic}"
API_URL="${API_URL:-http://localhost:3000}"
IDEMPOTENCY_KEY="${IDEMPOTENCY_KEY:-req-$(date +%s%N)}"

SIGNATURE=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$SECRET" | sed 's/^.* //')

echo "POST ${API_URL}/ingest/${TENANT_ID}/${SOURCE}"
echo "  X-Event-Type: ${EVENT_TYPE}"
echo "  X-Idempotency-Key: ${IDEMPOTENCY_KEY}"
echo "  body: ${BODY}"
echo

curl -s -i -X POST "${API_URL}/ingest/${TENANT_ID}/${SOURCE}" \
  -H "Content-Type: application/json" \
  -H "X-Webhook-Signature: ${SIGNATURE}" \
  -H "X-Event-Type: ${EVENT_TYPE}" \
  -H "X-Idempotency-Key: ${IDEMPOTENCY_KEY}" \
  -d "${BODY}"
echo
