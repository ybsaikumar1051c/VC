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
| `011_recurring_festivals.sql` | Year-to-year festivals: `series_id` / `previous_festival_id`, donors linked to last year, `start_next_festival`, `link_previous_festival`, `donor_summaries` view, `festival_comparison` |
| `012_years_events_sponsors.sql` | Events with reminders, sponsorships, events/sponsors carried to next year, `add_previous_festival`, `carry_forward_balance`, `donor_history`, comparison with laddu winners and sponsors |
| `013_unlink_year.sql` | `unlink_previous_festival` to undo a wrong year link |
| `014_collected_on_at_verify.sql` | `verify_collection` records the collection date automatically |
| `015_edit_collection.sql` | `update_collection`: change Chandha status or amount from the list; one live receipt per source |
| `016_edit_expense.sql` | edit bills, back to pending, reverse a paid bill |
| `017_import_records.sql` | `import_records`: import Chandha (donors matched or created, any year) or bills from a sheet; preview = same run rolled back |
| `019_message_templates.sql` | `festivals.message_templates` (jsonb): the committee's WhatsApp texts |
| `020_whatsapp_api.sql` | Automatic WhatsApp sending (Business Cloud API): template mapping, message log, delivery-report function. Removed again by 021 |
| `021_remove_whatsapp_api.sql` | Removes everything 020 added (the app uses free click-to-chat only) |
| `022_opening_balance_toggle.sql` | Carry-forward is a switch: `remove_opening_balance` reverses the opening entry, `carry_forward_balance` can post it again |
| `023_auction_carry_forward.sql` | Laddu winner pays next year with interest (repeatable): `carry_forward_auction`, `undo_carry_forward`, next-year copy on start/link |
| `024_edit_auction.sql` | Auction status and winning amount editable: `update_auction` (ledger reversals, receipt reissued) |
| `027_edit_opening_balance.sql` | `set_opening_balance`: change the opening balance in Settings (reversal + new entry) |
| `026_committee_name.sql` | `festivals.committee_name`, carried into next year by a trigger |
| `025_delete_attachments.sql` | Attached bills/photos can be deleted by their uploader or an admin (`files_delete` policy) |
| `018_import_known_donor.sql` | Import: a donor found by phone gets the Chandha under the name already saved (receipt too); preview shows `matched_by` / `saved_as` |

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

`dummy_previous_year.sql` (run after `dummy_data.sql`) adds last year's festival for the festival that has the dummy donors. 92 of the same donors gave last year, plus 6 who gave only last year. It adds 2 paid auctions and 8 paid expenses, then links last year to this year, so **Reports → Compare years** and "Gave ₹X last year" have data. It doesn't change which festival is active or this year's ledger. It does nothing if the festival already has a previous year.

## Auth settings

- Authentication → URL configuration: add your site URL (for example `https://your-app.vercel.app`) and `…/reset-password` as a redirect URL.
- Email confirmations on: invited members receive an invite link from `SUPABASE_SERVICE_ROLE_KEY` calls made by the API.

See [../docs/DATABASE_DESIGN.md](../docs/DATABASE_DESIGN.md) for the design rationale.
