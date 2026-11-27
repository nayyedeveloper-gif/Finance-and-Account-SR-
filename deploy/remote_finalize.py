#!/usr/bin/env python3
import json
import subprocess
import urllib.request

print("=== routes ===")
subprocess.call(
    ["php8.4", "artisan", "route:list", "--path=auth"],
    cwd="/var/www/finance/backend",
)

print("=== login ===")
req = urllib.request.Request(
    "http://127.0.0.1/api/v1/auth/login",
    data=json.dumps({"login": "admin", "password": "password123"}).encode(),
    headers={
        "Host": "finance.29jewellery.com",
        "Content-Type": "application/json",
        "Accept": "application/json",
    },
    method="POST",
)
try:
    with urllib.request.urlopen(req, timeout=20) as res:
        print(res.status, res.read()[:400].decode())
except Exception as e:
    print("login_error", e)
    if hasattr(e, "read"):
        print(e.read()[:400].decode())

print("=== ssl webroot ===")
r = subprocess.call(
    [
        "certbot",
        "certonly",
        "--webroot",
        "-w",
        "/var/www/certbot",
        "-d",
        "finance.29jewellery.com",
        "--non-interactive",
        "--agree-tos",
        "-m",
        "nayye.developer@gmail.com",
    ]
)
print("certbot_exit", r)

if r == 0:
    subprocess.check_call(
        [
            "cp",
            "/var/www/finance/deploy/finance.nginx.conf",
            "/etc/nginx/sites-available/finance",
        ]
    )
    subprocess.check_call(["nginx", "-t"])
    subprocess.check_call(["systemctl", "reload", "nginx"])
    print("HTTPS_ENABLED")
else:
    print("HTTPS_PENDING_CLOUDFLARE")
    print("HTTP site is live; set Cloudflare SSL to Flexible or issue origin cert.")
