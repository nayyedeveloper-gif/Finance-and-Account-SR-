#!/usr/bin/env python3
import json
import ssl
import urllib.request

ctx = ssl._create_unverified_context()

def fetch(url, data=None, method=None):
    headers = {
        "Host": "finance.29jewellery.com",
        "Accept": "application/json,text/html",
    }
    body = None
    if data is not None:
        body = json.dumps(data).encode()
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    with urllib.request.urlopen(req, context=ctx, timeout=20) as res:
        raw = res.read()
        print(url, res.status, len(raw), raw[:180])

fetch("https://127.0.0.1/login")
fetch("https://127.0.0.1/api/health")
fetch(
    "https://127.0.0.1/api/v1/auth/login",
    data={"login": "admin", "password": "password123"},
    method="POST",
)
