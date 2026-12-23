#!/usr/bin/env python3
"""Serve F&A on http://SERVER_IP:8088 without a domain."""
from pathlib import Path
import subprocess
import os
import time
import urllib.request

PORT = 8088
IP = "206.189.153.151"
API_URL = f"http://{IP}:{PORT}/api/v1"

nginx_conf = f"""
server {{
    listen {PORT};
    listen [::]:{PORT};
    server_name _;

    client_max_body_size 32M;

    location ^~ /api {{
        include fastcgi_params;
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
        fastcgi_param SCRIPT_FILENAME /var/www/finance/backend/public/index.php;
        fastcgi_param SCRIPT_NAME /index.php;
        fastcgi_param REQUEST_URI $request_uri;
        fastcgi_param QUERY_STRING $query_string;
        fastcgi_read_timeout 120s;
    }}

    location ^~ /sanctum {{
        include fastcgi_params;
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
        fastcgi_param SCRIPT_FILENAME /var/www/finance/backend/public/index.php;
        fastcgi_param SCRIPT_NAME /index.php;
        fastcgi_param REQUEST_URI $request_uri;
        fastcgi_param QUERY_STRING $query_string;
    }}

    location ^~ /up {{
        include fastcgi_params;
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
        fastcgi_param SCRIPT_FILENAME /var/www/finance/backend/public/index.php;
        fastcgi_param SCRIPT_NAME /index.php;
        fastcgi_param REQUEST_URI $request_uri;
        fastcgi_param QUERY_STRING $query_string;
    }}

    location / {{
        proxy_pass http://127.0.0.1:3100;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }}
}}
"""

Path("/etc/nginx/sites-available/finance-ip").write_text(nginx_conf.lstrip())
Path("/etc/nginx/sites-enabled/finance-ip").unlink(missing_ok=True)
os.symlink("/etc/nginx/sites-available/finance-ip", "/etc/nginx/sites-enabled/finance-ip")

# Keep domain vhost disabled for now (user said don't use domain yet)
Path("/etc/nginx/sites-enabled/finance").unlink(missing_ok=True)

subprocess.check_call(["nginx", "-t"])
subprocess.check_call(["systemctl", "reload", "nginx"])

# Open firewall if ufw is active
ufw = subprocess.run(["ufw", "status"], capture_output=True, text=True)
if "Status: active" in ufw.stdout:
    subprocess.call(["ufw", "allow", f"{PORT}/tcp"])
    print("ufw opened", PORT)

# Rebuild frontend with IP API URL
frontend = Path("/var/www/finance/frontend")
if not API_URL.endswith("/api/v1"):
    raise SystemExit(f"Refusing to deploy API URL that does not end with /api/v1: {API_URL}")
(frontend / ".env.production").write_text(f"NEXT_PUBLIC_API_URL={API_URL}\n")
subprocess.check_call(["npm", "run", "build"], cwd=str(frontend))
subprocess.check_call(["node", "scripts/assert-no-v1n.mjs"], cwd=str(frontend))
subprocess.check_call(["pm2", "restart", "finance-frontend"])
time.sleep(2)

print("=== smoke ===")
print(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/login", timeout=20).status)
print(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/health", timeout=20).read()[:120].decode())
print("READY", f"http://{IP}:{PORT}")
print("LOGIN admin / password123")
