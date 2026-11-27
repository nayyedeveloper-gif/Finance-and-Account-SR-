#!/usr/bin/env python3
from pathlib import Path
import subprocess
import os

os.chdir("/var/www/finance/backend")

subprocess.check_call(["composer", "install", "--no-dev", "--optimize-autoloader", "--no-interaction"])

env_path = Path(".env")
existing_key = ""
if env_path.exists():
    for line in env_path.read_text().splitlines():
        if line.startswith("APP_KEY=base64:"):
            existing_key = line
            break

env_body = """APP_NAME=\"F&A SR\"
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
MAIL_FROM_ADDRESS=\"hello@example.com\"
MAIL_FROM_NAME=\"F&A SR\"
"""
env_path.write_text(env_body)

text = env_path.read_text()
if existing_key:
    text = text.replace("APP_KEY=PLACEHOLDER", existing_key)
else:
    text = text.replace("APP_KEY=PLACEHOLDER", "APP_KEY=")
env_path.write_text(text)

if not existing_key:
    subprocess.check_call(["php8.4", "artisan", "key:generate", "--force"])

Path("database/database.sqlite").touch()
for d in [
    "storage/framework/cache",
    "storage/framework/sessions",
    "storage/framework/views",
    "storage/logs",
    "bootstrap/cache",
]:
    Path(d).mkdir(parents=True, exist_ok=True)

subprocess.check_call(["chmod", "-R", "ug+rwx", "storage", "bootstrap/cache", "database"])
subprocess.check_call(["chown", "-R", "www-data:www-data", "storage", "bootstrap/cache", "database"])
subprocess.check_call(["php8.4", "artisan", "migrate", "--force", "--seed"])
subprocess.call(["php8.4", "artisan", "storage:link"])
subprocess.check_call(["php8.4", "artisan", "config:cache"])
subprocess.check_call(["php8.4", "artisan", "route:cache"])
print("BACKEND_OK")
