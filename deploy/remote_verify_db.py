#!/usr/bin/env python3
import sqlite3
from pathlib import Path
import subprocess

db = Path("/var/www/finance/backend/database/database.sqlite")
subprocess.check_call(["chown", "www-data:www-data", str(db)])
subprocess.check_call(["chmod", "664", str(db)])
subprocess.call(["php8.4", "artisan", "config:clear"], cwd="/var/www/finance/backend")
subprocess.call(["php8.4", "artisan", "cache:clear"], cwd="/var/www/finance/backend")

con = sqlite3.connect(db)
cur = con.cursor()
users = cur.execute("select count(*) from users").fetchone()[0]
stocks = cur.execute("select count(*) from fa_sr_stock_items").fetchone()[0]
by_type = cur.execute(
    "select stock_type, count(*) from fa_sr_stock_items group by stock_type order by stock_type"
).fetchall()
print("db_size", db.stat().st_size)
print("users", users)
print("stocks", stocks)
print("by_type", by_type)
con.close()
