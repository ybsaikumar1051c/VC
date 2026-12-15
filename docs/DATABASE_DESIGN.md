# Database design

PostgreSQL on Supabase. Money rules are enforced **in the database**, so neither the API nor a direct PostgREST call can bypass them.

## Principles

1. **Integer paise.** Every amount column is `bigint` paise (₹1 = 100) with `check (amount_paise > 0)`. No floats anywhere.
2. **Single source of truth.** The balance is `sum(credits) − sum(debits)` over `transactions` (view `festival_balances`). Nothing stores a running balance.
3. **Immutable ledger.** `transactions`, `auction_bids`, `audit_logs` and issued `receipts` reject `UPDATE`/`DELETE` through triggers, and API roles hold no write grants on them. `TRUNCATE` is blocked too.
4. **Reversals, not deletes.** `reverse_transaction()` posts an opposite-direction entry linked by `reversal_of` (unique, so each entry reverses at most once; a reversal can't itself be reversed). It marks the source record `reversed` and cancels its receipt.
5. **No duplicates.** Each ledger entry has a unique `reference` derived from its source (`COL:<id>`, `AUC:<id>`, `EXP:<id>`, `REV:<id>`, `OPEN:<festival>`). Business records carry unique human references (`CH-…`, `AU-…`, `EX-…`). The API derives them from an `Idempotency-Key`, so a retried request returns the original row.
6. **Separate states.** Collections: `pending → received | rejected`, then `received → reversed`. Expenses: `pending → approved | rejected`, `approved → paid`, then `paid → reversed`. Only *received* and *paid* touch the ledger.
7. **Atomic operations.** Every money movement is one `SECURITY DEFINER` function that checks permissions, locks the row (`FOR UPDATE`), changes status, posts the ledger entry and issues the receipt in a single transaction.

## Entity overview

```
auth.users ─1:1─ users ─┬─< festival_members >─ festivals ─┬─< donors ─< collections ─1:1─ receipts
                        │         │                         ├─< auctions ─< auction_bids
                        │       roles                       ├─< expense_categories ─< expenses ─< approvals
                        │                                   ├─< transactions (ledger; source_type + source_id)
                        └── actor of audit_logs             ├─< file_attachments (Cloudinary keys)
                                                            └─< audit_logs
```

## Tables

| Table | Key columns | Notes |
|---|---|---|
| `users` | `id` (= `auth.users.id`), `email`, `full_name`, `phone` | Created by trigger on sign-up |
| `festivals` | `name`, `year`, `start_date`, `end_date`, `is_active`, `series_id`, `previous_festival_id` | Partial unique index keeps one active festival. Years of the same festival share `series_id` |
| `roles` | `code` (admin/treasurer/member), `permissions text[]` | Admin = `['*']`, not editable |
| `festival_members` | `festival_id`, `user_id`, `role_code`, `is_active` | Unique (festival, user) |
| `donors` | `full_name`, `phone`, `area`, `previous_donor_id` | Unique phone per festival. `previous_donor_id` links to the same person last year |
| `collections` | `donor_id`, `amount_paise`, `payment_mode`, `status`, `reference`, `collected_by`, `verified_by` | Inserted only as `pending` (RLS) |
| `auctions` | `item_name`, `base_price_paise`, `status`, `winning_bid_id` | open → closed → paid; cancelled; reversed |
| `auction_bids` | `auction_id`, `bidder_name`, `amount_paise` | Trigger: auction open, ≥ base, > current highest |
| `expense_categories` | `name`, `color`, `budget_paise` | 8 defaults seeded per festival |
| `expenses` | `category_id`, `title`, `vendor`, `amount_paise`, `status`, `submitted_by`, `approved_by`, `paid_by` | |
| `approvals` | `expense_id`, `decision`, `remarks`, `decided_by` | Rejection requires remarks |
| `transactions` | `direction` (credit/debit), `amount_paise`, `source_type`, `source_id`, `reference`, `reversal_of` | The ledger |
| `receipts` | `receipt_number`, `collection_id` / `auction_id`, `status` | Number from a global sequence, per year |
| `file_attachments` | `entity_type`, `entity_id`, `drive_file_id`, `web_view_link` | Files live in Cloudinary (private). `drive_file_id` holds the key `cld:<resource_type>:<public_id>:<format>`, and the file is served through `GET /uploads/{id}/file` |
| `festival_events` | `title`, `kind`, `event_date`, `start_time`, `remind_days_before`, `status`, `carried_from` | Reminders are shown from `event_date − remind_days_before`. Never deleted: done/cancelled |
| `sponsorships` | `sponsor_name`, `donor_id`, `item`, `kind` (cash/in_kind), `value_paise`, `status` (pledged/fulfilled/cancelled), `carried_from` | Not ledger entries |
| `audit_logs` | `table_name`, `record_id`, `action`, `old_data`, `new_data`, `changed_fields`, `actor_id` | Written by trigger with `auth.uid()` |

## Functions (RPC)

| Function | Permission | Effect |
|---|---|---|
| `create_festival` | first user, then admin | Festival + admin membership + categories + opening credit |
| `activate_festival` | `settings.manage` | Switches the active festival |
| `update_collection` | `collections.create` | set Collected / Pending / Cancelled or a new amount: reverses the live credit, posts a new one (`COL:<id>:n`), cancels and re-issues the receipt |
| `verify_collection` | `collections.verify` | pending → received, sets `collected_on` to the verification date (IST), credit, receipt |
| `reject_collection` | `collections.verify` | pending → rejected (reason required) |
| `close_auction` / `cancel_auction` | `auctions.manage` | Picks the highest bid / cancels |
| `record_auction_payment` | `collections.verify` | closed → paid, credit, receipt |
| `update_auction` | `auctions.manage` (+ `collections.verify` for paid) | Any status among open/closed/paid/cancelled and the winning amount; reverses the live credit (`REV:`), posts `AUC:<id>:n`, reissues the receipt; corrects the winning bid in place (audited) |
| `carry_forward_auction` | `auctions.manage` | closed → carried_forward with `carry_interest_pct`; creates next year's closed copy (`carried_from_auction_id`, `carried_principal_paise`, `carried_interest_paise`) when next year exists, else the `festivals` trigger does it on start/link |
| `undo_carry_forward` | `auctions.manage` | carried_forward → closed; cancels next year's copy if it is still closed (unpaid) |
| `decide_expense` | `expenses.approve` | Approve or reject; non-admins can't decide their own |
| `pay_expense` | `expenses.pay` | approved → paid, debit |
| `update_expense` | submitter or `expenses.approve` | edit a bill (jsonb of changed fields); re-approval rules as in 016 |
| `reopen_expense` | `expenses.approve` (submitter for rejected) | approved / rejected → pending |
| `reverse_expense_payment` | `transactions.reverse` | paid → reversed via `reverse_transaction` |
| `import_records` | `settings.manage` | Import Chandha or bill rows from a sheet. Each row goes to its year in the festival's series (missing years are created, inactive, with members and categories, and linked into the chain). Donors are matched by phone, else by name, and created when not found (linked to the same person in the neighbouring years). Chandha is saved received: credit dated on the collection date, plus a receipt. Bills are saved pending. Each row gets a content-based reference (`CH-I…` / `EX-I…`), so importing the same file again skips it. A bad row is skipped and reported. `p_dry_run` runs everything, then rolls it back, without using receipt numbers |
| `reverse_transaction` | `transactions.reverse` | Opposite entry + source marked reversed |
| `dashboard_summary`, `collection_report`, `expense_report`, `balance_sheet` | member | JSON reports computed from the ledger |
| `start_next_festival` | `settings.manage` | Next year's festival from this one: copies donors (linked), members, budgets, events (dates shifted by the Chavithi date difference) and sponsors (as pledged); closing balance → opening credit |
| `add_previous_festival` | `settings.manage` | Adds an earlier year before the oldest one; copies donors back and links them |
| `carry_forward_balance` | `settings.manage` | Last year's closing balance → this year's opening credit (only while no unreversed opening entry exists, `OPEN:` reference) |
| `remove_opening_balance` | `settings.manage` | Reverses the opening entry (`REV:` reference), so last year's balance is not carried; can be carried again later |
| `unlink_previous_festival` | `settings.manage` | Undoes a wrong link: own series again, donor links to that year cleared |
| `donor_history` | member | One donor across all years (linked by `previous_donor_id` either way and by phone): Chandha, laddu wins, bids, sponsorships. Bids are matched by `bid_is_donor` (donor id, phone, or exact name when the bid's phone is no other donor's) |
| `link_previous_festival` | `settings.manage` on both | Joins the series and matches donors by phone/name |
| `festival_comparison` | member | Up to 10 years of the series, ending with this festival, with laddu winners and sponsors per year |

The `donor_summaries` view (security barrier, limited to the caller's festivals) adds this year's and last year's totals to each donor.

`post_ledger_entry` and `issue_receipt` are internal: `EXECUTE` is revoked from API roles.

## Row-level security

- Every table has RLS enabled. `anon` has no access.
- Members read only rows of festivals they belong to (`is_festival_member`).
- Direct writes are limited to safe cases (insert a *pending* collection, a donor, a bid, a *pending* expense, an attachment). Status changes happen only through the RPCs above.
- `has_permission(festival, permission)` reads the caller's role, so permission edits take effect immediately.

## Verified behaviour

The migrations were applied to PostgreSQL 18 and exercised with 25 scenario checks: permission denials, double verify, duplicate references, ledger update/delete, double reversal, low and late bids, self-approval, paying unapproved bills, audit actor capture, and cross-festival isolation.
