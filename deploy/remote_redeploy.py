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

print("=== frontend build ===")
if not API_URL.endswith("/api/v1"):
    raise SystemExit(f"Refusing to deploy API URL that does not end with /api/v1: {API_URL}")
(frontend / ".env.production").write_text(f"NEXT_PUBLIC_API_URL={API_URL}\n")
subprocess.check_call(["npm", "run", "build"], cwd=str(frontend))
subprocess.check_call(["node", "scripts/assert-no-v1n.mjs"], cwd=str(frontend))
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
    f"http://127.0.0.1:{PORT}/api/v1/fa-sr/diamond-inventories",
    headers={"Accept": "application/json", "Authorization": f"Bearer {token}"},
)
with urllib.request.urlopen(req2, timeout=20) as res2:
    data = json.loads(res2.read().decode())
    count = len(data.get("data") or [])
    print("diamond_inventories", res2.status, "rows", count)

print("READY", f"http://{IP}:{PORT}")
print("LOGIN admin / password123")
