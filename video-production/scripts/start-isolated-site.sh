#!/bin/sh
set -eu
umask 077
project=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
promo_root=$(mktemp -d /tmp/campus-promo.XXXXXXXX)
promo_port=${PROMO_PORT:-3248}

mkdir "$promo_root/site" "$promo_root/state"
rsync -a --exclude=.git --exclude=node_modules --exclude=.next --exclude='.env*' \
  --exclude=data --exclude=.data --exclude=.restore-backups --exclude=video-production \
  --exclude=.campus-workflow-test-'*' --exclude='*.tsbuildinfo' "$project/" "$promo_root/site/"
cp -cR "$project/node_modules" "$promo_root/site/node_modules"
cd "$promo_root/site"

env -i PATH="$PATH" HOME="$HOME" NEXT_TELEMETRY_DISABLED=1 npm run build

promo_auth=$(openssl rand -hex 32)
promo_encryption=$(openssl rand -hex 32)
promo_database="$promo_root/state/promo.sqlite"
promo_demo="$promo_root/state/demo.sqlite"
env -i PATH="$PATH" HOME="$HOME" DATABASE_URL="file:$promo_database" DEMO_DATABASE_URL="file:$promo_demo" \
  DATA_ENCRYPTION_KEY="$promo_encryption" AUTH_SECRET="$promo_auth" sh -c \
  'node scripts/setup-sqlite.mjs --demo && node scripts/seed-campus.mjs'
cp "$promo_demo" "$promo_database"

mkdir -p .next/standalone/public .next/standalone/.next/static
rsync -a public/ .next/standalone/public/
rsync -a .next/static/ .next/standalone/.next/static/
printf 'Use PROMO_SITE=http://127.0.0.1:%s and PROMO_DB=%s in the recording shell.\n' "$promo_port" "$promo_database"
cd .next/standalone
exec env -i PATH="$PATH" HOME="$HOME" NODE_ENV=production PORT="$promo_port" HOSTNAME=127.0.0.1 \
  NEXT_TELEMETRY_DISABLED=1 DATABASE_URL="file:$promo_database" UPLOAD_DIR="$promo_root/state/uploads" \
  CAMPUS_MAIL_WEBHOOK_URL='' DATA_ENCRYPTION_KEY="$promo_encryption" AUTH_SECRET="$promo_auth" node server.js
