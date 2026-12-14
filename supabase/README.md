# Supabase database

Run the migrations **in order**. Each one is plain SQL and safe to read top to bottom.

| File | Contents |
|---|---|
| `001_initial_schema.sql` | `users` (mirrors `auth.users` via trigger), `festivals` (one active at a time) |
| `002_auth_and_roles.sql` | `roles`, `festival_members`, permission helpers, `create_festival`, `activate_festival` |
| `003_collections_and_donors.sql` | `donors`, `collections` (pending → received / rejected / reversed) |
| `004_auctions_and_bids.sql` | `auctions`, `auction_bids` with a bid-validation trigger (locks the auction row) |
| `005_expenses.sql` | `expense_categories`, `expenses`, `approvals`, `decide_expense` |
| `006_financial_ledger.sql` | `transactions` (immutable ledger), every money-moving RPC, report RPCs |
| `007_receipts_and_files.sql` | `receipts` (numbered `VF/<year>/000001`), `file_attachments` |
| `008_audit_logs.sql` | `audit_logs` and the audit trigger on 13 tables |
| `009_security_policies.sql` | RLS policies and grants for `anon` / `authenticated` |
| `010_dashboard_period_window.sql` | Dashboard cash-flow chart shows a finished festival's final 30 days |

## Apply

**Supabase dashboard:** open SQL Editor, then paste and run each file in order.

**Supabase CLI:**

```bash
supabase link --project-ref <your-project-ref>
supabase db push            # applies supabase/migrations/*
```

**psql:**

```bash
for f in supabase/migrations/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"; done
```

## Seed (optional)

`seed.sql` creates a demo festival owned by the **first user in `auth.users`**. Sign up once in the app, then run:

```bash
psql "$DATABASE_URL" -f supabase/seed.sql
```

Don't run the seed on a production project that already has real data.

## Dummy data (optional)

`dummy_data.sql` fills the **active festival** with 100 donors and their Chandha (88 verified, 9 pending, 2 rejected, 1 reversed), 4 auctions and 13 expenses in various states, dated inside the festival period. It goes through the same functions as the app, so the ledger and receipts are consistent. It does nothing if the festival already has donors. **Demo only:** never run it on a festival with real money.

## Auth settings

- Authentication → URL configuration: add your site URL (for example `https://your-app.vercel.app`) and `…/reset-password` as a redirect URL.
- Email confirmations on: invited members receive an invite link from `SUPABASE_SERVICE_ROLE_KEY` calls made by the API.

See [../docs/DATABASE_DESIGN.md](../docs/DATABASE_DESIGN.md) for the design rationale.
