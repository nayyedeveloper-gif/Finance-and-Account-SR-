#!/usr/bin/env python3
import json
import subprocess
import urllib.request
import urllib.error
from pathlib import Path

env = Path("/var/www/finance/backend/.env").read_text(encoding="utf-8", errors="replace")
for line in env.splitlines():
    if line.startswith(("APP_URL=", "SESSION_", "SANCTUM_", "FRONTEND", "APP_DEBUG=")):
        print(line)

print("==== db ====")
code = r"""
require 'vendor/autoload.php';
$app = require 'bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
echo 'users=' . App\Modules\Auth\Models\User::count() . PHP_EOL;
echo 'tokens=' . DB::table('personal_access_tokens')->count() . PHP_EOL;
$u = App\Modules\Auth\Models\User::where('username', 'admin')->orWhere('email', 'admin')->first();
echo 'admin=' . ($u ? $u->id : 'missing') . PHP_EOL;
"""
Path("/tmp/fa_auth_check.php").write_text(code)
subprocess.check_call(["php8.4", "/tmp/fa_auth_check.php"], cwd="/var/www/finance/backend")

print("==== login ====")
req = urllib.request.Request(
    "http://127.0.0.1:8088/api/v1/auth/login",
    data=json.dumps({"login": "admin", "password": "password123"}).encode(),
    headers={"Content-Type": "application/json", "Accept": "application/json"},
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=20) as res:
        body = res.read().decode()
        print(res.status, body[:500])
        data = json.loads(body)
        token = data.get("data", {}).get("token") or data.get("token")
        if token:
            req2 = urllib.request.Request(
                "http://127.0.0.1:8088/api/v1/fa-sr/stocks/diamond/items?page=1&per_page=25",
                headers={
                    "Accept": "application/json",
                    "Authorization": f"Bearer {token}",
                },
            )
            with urllib.request.urlopen(req2, timeout=20) as res2:
                print("items", res2.status, res2.read()[:200].decode())
except urllib.error.HTTPError as e:
    print("http_error", e.code, e.read()[:400].decode())
except Exception as e:
    print("error", e)
