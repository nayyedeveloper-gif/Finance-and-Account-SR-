#!/usr/bin/env python3
"""Migrate backend, rebuild frontend for IP:8088, restart PM2, smoke test."""
import json
import subprocess
import time
import urllib.request
from pathlib import Path

IP = "206.189.153.151"
PORT = 8088
API_URL = f"http://{IP}:{PORT}/api/v1"

backend = Path("/var/www/finance/backend")
frontend = Path("/var/www/finance/frontend")

print("=== migrate ===")
subprocess.check_call(
    ["php8.4", "artisan", "migrate", "--force"],
    cwd=str(backend),
)
subprocess.check_call(["php8.4", "artisan", "config:cache"], cwd=str(backend))
subprocess.check_call(["php8.4", "artisan", "route:cache"], cwd=str(backend))

# Ensure sold closings are zero after sqlite sync
zero = r"""<?php
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
$n = App\Modules\FaSr\Models\StockItem::query()
    ->where('inventory_out', 1)
    ->update(['closing_qty' => 0, 'closing_gram' => 0, 'closing_amount' => 0]);
echo "sold_zeroed={$n}\n";
echo 'stocks=' . App\Modules\FaSr\Models\StockItem::count() . "\n";
"""
Path("/tmp/fa_zero_sold.php").write_text(zero)
subprocess.check_call(["php8.4", "/tmp/fa_zero_sold.php"], cwd=str(backend))

print("=== frontend build ===")
(frontend / ".env.production").write_text(f"NEXT_PUBLIC_API_URL={API_URL}\n")
subprocess.check_call(["npm", "run", "build"], cwd=str(frontend))
subprocess.check_call(["pm2", "restart", "finance-frontend"])
time.sleep(3)

print("=== smoke ===")
print("login_page", urllib.request.urlopen(f"http://127.0.0.1:{PORT}/login", timeout=20).status)
print("health", urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/health", timeout=20).read()[:120].decode())

req = urllib.request.Request(
    f"http://127.0.0.1:{PORT}/api/v1/auth/login",
    data=json.dumps({"login": "admin", "password": "password123"}).encode(),
    headers={"Content-Type": "application/json", "Accept": "application/json"},
    method="POST",
)
with urllib.request.urlopen(req, timeout=20) as res:
    body = json.loads(res.read().decode())
    token = body["data"]["token"]
    print("login", res.status)

req2 = urllib.request.Request(
    f"http://127.0.0.1:{PORT}/api/v1/fa-sr/stocks/diamond/items?page=1&per_page=5",
    headers={"Accept": "application/json", "Authorization": f"Bearer {token}"},
)
with urllib.request.urlopen(req2, timeout=20) as res2:
    data = json.loads(res2.read().decode())
    summary = data.get("data", {}).get("summary", {})
    print("diamond_items", res2.status, "summary", summary)

print("READY", f"http://{IP}:{PORT}")
print("LOGIN admin / password123")
