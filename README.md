# Chanda Book

Transparent festival accounts for Vinayaka Chavithi committees: Chandha (donation) collection, laddu auctions, expenses with approvals, and an immutable ledger that anyone on the committee can check.

| Area | What it does |
|---|---|
| **Chandha** | Record donations (cash, UPI, bank transfer, cheque). Each one stays *pending* until a treasurer verifies the money, then posts a ledger credit and issues a numbered receipt (`VF/2026/000123`). |
| **Laddu auction** | A live bidding screen. Every bid must beat the highest one. Closing picks the winner, and recording the payment posts the credit. |
| **Expenses** | Submit bills with photos (stored privately in Cloudinary), then approve, then pay. Whoever submits a bill can't approve it unless they're an admin. Paying posts the debit. |
| **Ledger** | Append-only. Mistakes are corrected with reversal entries and never edited or deleted. Balance = credits − debits. |
| **Reports** | Collection and expense reports, balance sheet, PDF and CSV export, printable receipts. |
| **Committee** | Admin, treasurer and member roles, with treasurer and member permissions editable as a matrix. |
| **Audit log** | Database triggers record who changed what and when. |

## Tech stack

React 18 + TypeScript + Vite · Tailwind CSS (shadcn/ui style components on Radix) · framer-motion · Recharts · React Hook Form + Zod · Axios — **FastAPI** + Pydantic — **Supabase** PostgreSQL + Auth (RLS everywhere) — Cloudinary for files — Vercel (frontend) · Cloudflare Python Workers (API).

## Quick start (demo mode, no backend)

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173
```

With no API or Supabase settings, the app runs entirely in the browser with sample data that mirrors the server rules (sample data is kept in localStorage). Sign in with one of the demo role buttons (Admin, Treasurer, Member). Reset the sample data under **Settings → General**.

## Full local setup

1. **Database**: create a Supabase project (or a local `supabase start`), then run `supabase/migrations/001…009` in order. See [supabase/README.md](supabase/README.md).
2. **API**:
   ```bash
   cd backend
   python -m venv .venv && .venv/Scripts/activate   # macOS/Linux: source .venv/bin/activate
   pip install -r requirements-local.txt
   cp .env.example .env                              # fill in Supabase keys
   uvicorn app.main:app --app-dir src --reload --port 8000         # docs at http://localhost:8000/docs
   ```
3. **Frontend**: copy `frontend/.env.example` to `frontend/.env`, set `VITE_DEMO_MODE=false`, `VITE_API_URL`, `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then run `npm run dev`.
4. Sign up, then create your festival under **Settings → Festival**. The first user becomes the admin.

## Tests

```bash
cd backend && .venv/Scripts/python -m pytest -q     # API tests (in-memory Supabase fake)
cd frontend && npm run build                        # type-check + production build
```

## Project layout

```
frontend/   React app (pages, components, services, demo-mode mock API in src/mock)
backend/    FastAPI app (api/v1 routers, services, schemas), worker.py for Cloudflare
supabase/   SQL migrations 001–009 and seed.sql
docs/       Database design, API reference, deployment and user guide
```

## Documentation

- [Database design](docs/DATABASE_DESIGN.md)
- [API documentation](docs/API_DOCUMENTATION.md)
- [Deployment](docs/DEPLOYMENT.md)
- [User guide](docs/USER_GUIDE.md)

## License

[MIT](LICENSE)
