#!/usr/bin/env bash
set -euo pipefail
cd /var/www/finance/backend

if [ ! -f .env ]; then
  cp .env.example .env
fi

php8.4 artisan key:generate --force >/dev/null 2>&1 || true

APP_KEY_LINE=$(grep '^APP_KEY=' .env || true)

cat > .env <<'EOF'
APP_NAME="F&A SR"
APP_ENV=production
APP_KEY=PLACEHOLDER
APP_DEBUG=false
APP_URL=https://finance.29jewellery.com

APP_LOCALE=en
APP_FALLBACK_LOCALE=en
APP_FAKER_LOCALE=en_US

APP_MAINTENANCE_DRIVER=file
BCRYPT_ROUNDS=12

LOG_CHANNEL=stack
LOG_STACK=single
LOG_DEPRECATIONS_CHANNEL=null
LOG_LEVEL=error

DB_CONNECTION=sqlite

SESSION_DRIVER=database
SESSION_LIFETIME=120
SESSION_ENCRYPT=false
SESSION_PATH=/
SESSION_DOMAIN=null

BROADCAST_CONNECTION=log
FILESYSTEM_DISK=local
QUEUE_CONNECTION=database
DB_QUEUE_RETRY_AFTER=900

CACHE_STORE=database

MAIL_MAILER=log
MAIL_FROM_ADDRESS="hello@example.com"
MAIL_FROM_NAME="${APP_NAME}"
EOF

if [ -n "$APP_KEY_LINE" ] && [[ "$APP_KEY_LINE" != "APP_KEY=" ]]; then
  sed -i "s|^APP_KEY=PLACEHOLDER|$APP_KEY_LINE|" .env
else
  sed -i 's|^APP_KEY=PLACEHOLDER|APP_KEY=|' .env
  php8.4 artisan key:generate --force
fi

touch database/database.sqlite
mkdir -p storage/framework/{cache,sessions,views} storage/logs bootstrap/cache
chmod -R ug+rwx storage bootstrap/cache database
chown -R www-data:www-data storage bootstrap/cache database

composer install --no-dev --optimize-autoloader --no-interaction
php8.4 artisan migrate --force --seed
php8.4 artisan storage:link || true
php8.4 artisan config:cache
php8.4 artisan route:cache
echo "BACKEND_OK"
