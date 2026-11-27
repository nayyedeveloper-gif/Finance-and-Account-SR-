#!/usr/bin/env bash
set -euo pipefail
cd /var/www/finance/frontend

cat > .env.production <<'EOF'
NEXT_PUBLIC_API_URL=https://finance.29jewellery.com/api/v1
EOF

npm ci
npm run build
echo "FRONTEND_OK"
