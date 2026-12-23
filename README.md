# Finance and Account SR

F&A (SR) showroom stock and accounting for diamond, gold, gold (Shan Shan), and platinum.

## Layout

```
backend/     Laravel API
frontend/    Next.js dashboard
deploy/      Server install and redeploy scripts
docs/        Integration notes
```

## Run locally

PostgreSQL is required. Create a database, then point `backend/.env` at it.

```bash
# Backend
cd backend
composer install
cp .env.example .env          # if not already present
php artisan key:generate
php artisan migrate --seed
php artisan serve --port=8100

# Frontend (new terminal)
cd frontend
npm ci
npm run dev                   # http://localhost:3000
```

Set these values in `backend/.env`:

```
DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=finance
DB_USERNAME=finance
DB_PASSWORD=
```

Login: **admin / password123**

`frontend/.env.local` should contain:

```
NEXT_PUBLIC_API_URL=http://127.0.0.1:8100/api/v1
```

Restart `npm run dev` after editing `.env.local`. Next reads that file at boot.

`NEXT_PUBLIC_API_URL` must end with `/api/v1`. Production builds fail if the value is missing or malformed, including the mistaken `/api/v1n` path. Write the production env with a normal file write or `echo`, and avoid `printf "%s\n"` from PowerShell.
