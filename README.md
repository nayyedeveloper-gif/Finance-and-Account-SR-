# Finance-and-Account-SR-

F&A (SR) showroom stock module on the **29ERP module workbench** —
Diamond, Gold, Gold (Shan Shan), and Platinum inventory with import/export.

---

## Workbench notes

Module dev တစ်ယောက်ချင်းစီအတွက် **standalone runnable workbench** —
main project (29ERP) ရဲ့ platform skeleton ပါ၊ business modules မပါ။
ဒီ project ကို dev တစ်ယောက်ကို module တစ်ခုနဲ့အတူ hand over လုပ်၊
သူ့ဘာသာ run ကြည့်/develop လုပ်၊ ပြီးရင် module folder ချည်း main ဆီ ပြန်ပေါင်း။

## Layout

```
modulepj/
├── backend/                    # runnable Laravel skeleton (platform only)
│   └── app/Modules/
│       ├── Core/               # platform: Organization, Branch, ...
│       ├── Auth/               # platform: login, users, roles, permissions
│       ├── Audit/              # platform: audit logs (Hr-coupled parts trimmed)
│       ├── Settings/           # platform: system settings
│       └── ModuleServiceProvider.php   # base class all modules extend
├── frontend/                   # runnable Next.js skeleton (platform only)
│   └── src/
│       ├── app/                # layout, login, dashboard shell, admin
│       ├── components/         # ui/* + dashboard-shell
│       ├── lib/                # api, auth-store, use-api, nav-config (trimmed)
│       └── modules/
│           ├── auth/           # User Management UI (assign perms here)
│           └── integration/    # hooks only (sidebar hook, safe when pod off)
├── examples/                   # "Tasks" sample module — NOT wired in.
│   ├── backend/app/Modules/Tasks/        # copy → rename into backend/app/Modules/
│   └── frontend/src/                     # copy → rename into frontend/src/
└── docs/INTEGRATION.md         # merge-back checklist
```

## Run it (dev machine)

```bash
# Backend (SQLite — no MySQL/Postgres needed)
cd backend
composer install
cp .env.example .env          # if not already present
php artisan key:generate
touch database/database.sqlite
php artisan migrate --seed    # creates org/roles/admin + platform perms
php artisan serve --port=8100

# Frontend (new terminal)
cd frontend
npm ci                        # or: ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci
npm run dev                   # http://localhost:3000
```

Login: **admin / password123** (super admin — sees everything).

> `frontend/.env.local` ships with `NEXT_PUBLIC_API_URL=http://127.0.0.1:8100/api/v1`
> — port **8100**. Avoid 8000 (main project's `php artisan serve`) and 8080 (main project's Docker nginx).
> Restart `npm run dev` after editing `.env.local` — Next only reads it at boot.

> **⚠ IMPORTANT**: `backend/.env` must stay `DB_CONNECTION=sqlite` — the
> workbench is a scratch environment and devs may run `migrate:fresh`
> freely. Pointing it at the real `erp_29jewellery` Postgres DB can destroy
> real data. If you want Postgres for the workbench, use a separate DB
> name (e.g. `erp_workbench`).

## Dev workflow

1. **Start your module** — copy the example and rename:
   ```bash
   cp -R examples/backend/app/Modules/Tasks   backend/app/Modules/<Name>
   cp -R examples/frontend/src/modules/tasks  frontend/src/modules/<name>
   cp -R examples/frontend/src/app/dashboard/tasks  frontend/src/app/dashboard/<name>
   ```
   Then rename namespaces (`App\Modules\Tasks` → `App\Modules\<Name>`),
   `$moduleName`, `MODULE_KEY`, permission names, route prefix, hook endpoints.

2. Register: `backend/bootstrap/providers.php` + `frontend/src/lib/nav-config.ts`
   + (optional) i18n keys in `frontend/src/lib/i18n/{en,mm}.json`.

3. `php artisan migrate` after edits — module permissions/sections
   self-sync on console boot (`shouldSyncPermissions`).

4. Test permissions: create a role/user in **User Management** (`/dashboard/admin`)
   and grant your `<key>.<section>.<action>` perms — super admin bypasses all.

5. **Merge back**: copy module folders into main repo + the touch points
   (providers.php line, nav-config entry, i18n keys) — see `docs/INTEGRATION.md`.

## Rules

- **Don't modify platform code** (Auth/Core/Audit/Settings/Support) —
  workbench copies may drift from main; only module folders merge back.
- **No module config in central seeders** — module self-registers in its
  own ServiceProvider (SECTIONS array). `PermissionSeeder` here covers
  platform modules only.
- **Permission naming**: `<key>.<section>.<action>` (e.g. `tasks.tasks.view`).
- **Every query org-scoped** via `OrganizationContext`.
