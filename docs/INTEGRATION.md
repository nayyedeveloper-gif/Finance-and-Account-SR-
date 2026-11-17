# Module Integration — Workbench → Main Project

Module တစ်ခု workbench (modulepj) ထဲမှာ develop ပြီးသွားရင် main project
(29ERP) ဆီ ပြန်ပေါင်းတဲ့ checklist။

## Merge-back flow

Dev က module ကို workbench ထဲမှာ ပတ်ပတ်လည်း ပြီးမြောက်တယ်:

```
backend/app/Modules/<Name>/          # module folder (self-contained)
bootstrap/providers.php              # +1 line: provider registration
frontend/src/modules/<name>/         # UI module folder
frontend/src/app/dashboard/<route>/  # page(s)
frontend/src/lib/nav-config.ts       # +nav entry
frontend/src/lib/i18n/{en,mm}.json   # +keys (optional)
```

### Step 1 — Backend

```bash
cp -R modulepj/backend/app/Modules/<Name> 29ERP/backend/app/Modules/<Name>
```

`29ERP/backend/bootstrap/providers.php` ထဲမှာ ထည့်:

```php
use App\Modules\<Name>\<Name>ServiceProvider;
// ...
<Name>ServiceProvider::class,
```

```bash
cd 29ERP/backend && php artisan migrate
```

`php artisan migrate` (သို့ မဖြစ်မနေ တခုခုသော artisan command) run ချိန်မှာ
provider boot က module/sections/permissions ကို auto-sync လုပ်တယ်
(`shouldSyncPermissions()` — console only, `permissions` table ရှိမှ)။

Main project မှာ **section_id** link ကို central `PermissionSeeder` က
post-sync လုပ်နိုင်တယ် — ဒါပေမယ့် module provider က Section ကိုပါ
firstOrCreate လုပ်ရင် (TasksServiceProvider နမူနာ) မလိုဘူး။

### Step 2 — Grants

- **User Management** (`/dashboard/admin`) → role/user ထဲကနေ
  `<key>.<section>.<action>` permissions assign။
- Super Admin: module provider က `syncWithoutDetaching` လုပ်ပေးတယ်
  (TasksServiceProvider နမူနာ) သို့မဟုတ် `php artisan db:seed
  --class=PermissionSeeder` — last step က all-perms sync လုပ်တယ်။

### Step 3 — Frontend

```bash
cp -R modulepj/frontend/src/modules/<name>       29ERP/frontend/src/modules/<name>
cp -R modulepj/frontend/src/app/dashboard/<route> 29ERP/frontend/src/app/dashboard/<route>
```

- `src/lib/nav-config.ts` — workbench entry ကို copy (icon import အပါ)။
  `module: "<key>"` က backend module key နဲ့ တူရမယ် — sidebar က
  `user.modules` နဲ့ auto-filter လုပ်တယ်။
- i18n: `i18nKey` သုံးထားရင် key ကို `src/lib/i18n/en.json` + `mm.json`
  ထဲ ထည့်ပါ။
- (Optional) dashboard landing card: `src/app/dashboard/page.tsx` ထဲက
  `moduleCards` map ထဲ entry ထည့်ပါ။

### Step 4 — Verify in main

- Login → sidebar မှာ module ပေါ် (module enabled + view permission ရှိမှ)
- Route hit → `permission:` middleware → 403 for ungranted, 200 for granted
- `php artisan route:list | grep <key>`

---

## Merge မလုပ်ရတဲ့အရာတွေ (workbench-only)

ဒါတွေက **workbench trim** — main ဆီ မယူဆောင်နဲ့:

| File | ဘာလုပ်ထားလဲ |
|---|---|
| `bootstrap/app.php` | ZKTeco `then` block + Hr middleware aliases ဖြုတ်ထား |
| `bootstrap/providers.php` | platform + Tasks ပဲ — main က list အများကြီး |
| `routes/console.php` | HR/Integration schedules အားလုံး ဖြုတ်ထား |
| `routes/channels.php` | Hr-coupled channels ဖြုတ်ထား |
| `app/Modules/Audit/Services/AuditService.php` | `logEmployeeActivity` / `logEmployeeAuthFailure` (HrEmployee dep) ဖြုတ်ထား |
| `app/Modules/Auth/Migrations/...auth_tables.php` | `gen_random_uuid()` default ဖြုတ်ထား (sqlite compat) |
| `app/Modules/ModuleServiceProvider.php` | `shouldSyncPermissions` try/catch ထည့်ထား |
| `database/seeders/DatabaseSeeder.php` | workbench-minimal (org/branch/admin/role only) |
| `database/migrations/` | base tables + is_assignable ပဲ — module tables က module folders ထဲကလာတယ် |
| `frontend/src/lib/nav-config.ts` | minimal 3-entry |
| `frontend/src/app/dashboard/page.tsx` | moduleCards trim |

Module dev က platform files မပြင်သင့် — သူ့ module folder နဲ့ touch
points (providers.php, nav-config, i18n) ချည်းပဲ merge ပြန်လုပ်တယ်။

---

## Reference — conventions (unchanged from main project)

| Thing | Convention |
|---|---|
| Route prefix | `->prefix('<key>')` inside `auth:sanctum` + `org.context` group |
| Permission check | `->middleware('permission:<key>.<section>.<action>')` |
| Tenant scope | `OrganizationContext::organizationId()` per query |
| Primary keys | UUID — `HasUuid` trait |
| API response | `{ success, data, message? }` |
| Data fetching (FE) | `useApi<T>(endpoint)` / `useApiMutation()` |
| UI | `@/components/ui/*` (shadcn) |
| Sidebar visibility | `module` field in nav item ↔ `user.modules` |
