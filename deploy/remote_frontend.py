#!/usr/bin/env python3
from pathlib import Path
import subprocess
import os

os.chdir("/var/www/finance/frontend")
Path(".env.production").write_text(
    "NEXT_PUBLIC_API_URL=https://finance.29jewellery.com/api/v1\n"
)
subprocess.check_call(["npm", "ci"])
subprocess.check_call(["npm", "run", "build"])
subprocess.check_call(["node", "scripts/assert-no-v1n.mjs"])
print("FRONTEND_OK")
