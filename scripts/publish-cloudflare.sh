#!/usr/bin/env bash
set -euo pipefail
# Only invoked by the manually approved workflow. No billing or plan-change commands.
for key in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID BREVO_API_KEY PUBLIC_ORIGIN MAIL_FROM VAPID_SUBJECT; do
  if [[ -z "${!key:-}" ]]; then echo "Configuração ausente: $key" >&2; exit 1; fi
done
node --input-type=module <<'JS'
import assert from 'node:assert/strict'
const u=new URL(process.env.PUBLIC_ORIGIN)
assert.equal(u.origin,process.env.PUBLIC_ORIGIN)
assert.match(u.hostname,/^fluyr-plus\.[a-z0-9-]+\.workers\.dev$/)
assert.equal(u.protocol,'https:')
assert.match(process.env.CLOUDFLARE_ACCOUNT_ID,/^[a-f0-9]{32}$/i)
assert.match(process.env.MAIL_FROM,/@/)
assert.match(process.env.VAPID_SUBJECT,/^(mailto:|https:\/\/)/)
JS
umask 077
secret_file="$(mktemp)"
trap 'rm -f "$secret_file"' EXIT
node --input-type=module - "$secret_file" <<'JS'
import {writeFileSync} from 'node:fs'
writeFileSync(process.argv[2],JSON.stringify({BREVO_API_KEY:process.env.BREVO_API_KEY}),{mode:0o600})
JS
# Refuse to publish if the pinned CLI cannot upload secrets atomically.
npx --yes wrangler@4.145.0 deploy --help | grep -- '--secrets-file' >/dev/null
npx --yes wrangler@4.145.0 deploy --keep-vars \
  --var "PUBLIC_ORIGIN:$PUBLIC_ORIGIN" \
  --var "MAIL_FROM:$MAIL_FROM" \
  --var "VAPID_SUBJECT:$VAPID_SUBJECT" \
  --secrets-file "$secret_file"
