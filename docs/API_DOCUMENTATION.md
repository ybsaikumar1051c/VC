# API documentation

Base URL: `https://<api-host>/api/v1`. Interactive docs are at `/docs` when `ENVIRONMENT` is not `production`.

## Conventions

| Header | Required | Purpose |
|---|---|---|
| `Authorization: Bearer <supabase access token>` | yes | The user's Supabase session JWT. It is forwarded to PostgREST, so RLS applies to every query. |
| `X-Festival-Id: <uuid>` | festival-scoped routes | The festival being worked on (or the `festival_id` query parameter). |
| `Idempotency-Key: <string>` | recommended on POST creates | The same key returns the same record instead of creating a duplicate. |

- **Amounts** are integers in paise (`amount_paise: 50100` = ₹501).
- **Dates** use `YYYY-MM-DD`. Timestamps are ISO-8601 UTC.
- **Lists** return `{ "items": [...], "total": 120, "page": 1, "page_size": 20 }`.
- **Errors** return `{ "error": { "code": "permission_denied", "message": "…", "details": … } }`.

| Status | `code` | When |
|---|---|---|
| 400 / 422 | `bad_request` / `validation_error` | Invalid input or a business rule (for example, a bid that's too low) |
| 401 | `unauthenticated` | Missing or expired token |
| 403 | `permission_denied` | Role lacks the permission, or not a member of the festival |
| 404 | `not_found` | Not found, or hidden by RLS |
| 409 | `conflict` | Duplicate (reference, phone, membership) or invalid state change |
| 503 | `not_configured` | Server missing Supabase or Cloudinary settings |

## Endpoints

### Auth & profile
| Method | Path | Body / query | Notes |
|---|---|---|---|
| GET | `/auth/me` | | User, memberships with permissions, active festival |
| PATCH | `/auth/profile` | `{ full_name?, phone? }` | |

### Dashboard
| GET | `/dashboard` | | Balance, totals, pending counts, 30-day series, category spend, recent entries |
|---|---|---|---|

### Donors (`donors.manage` to write)
| Method | Path | Body / query |
|---|---|---|
| GET | `/donors` | `search, area, given (yes\|no), sort (name\|this_year\|last_year\|recent), page, page_size`. Each donor has `total_paise`, `collection_count`, `has_given`, `previous_total_paise` (last year, null if not linked), `carried_over` |
| POST | `/donors` | `{ full_name, phone?, email?, address?, area?, notes? }` |
| GET | `/donors/{id}` | Includes collection history |
| GET | `/donors/{id}/history` | The donor across every year of the festival: per year `chandha_paise`, `gifts`, `auctions_won`, `bid_count`, `sponsorships` |
| PATCH | `/donors/{id}` | Any donor field |

### Collections (Chandha)
| Method | Path | Body / query | Permission |
|---|---|---|---|
| GET | `/collections` | `status, payment_mode, donor_id, search, date_from, date_to, page, page_size` | member |
| PATCH | `/collections/{id}` | `{ status?: received \| pending \| cancelled, amount_paise?, reason? }` | `collections.create`. Reverses and re-posts the ledger credit and receipt as needed. `GET /collections?status=cancelled` lists rejected and reversed ones. |
| POST | `/collections` | `{ donor_id \| new_donor, amount_paise, payment_mode, payment_reference?, collected_on?, notes?, verify_now? }` | `collections.create`. `verify_now: true` saves it as Collected. `collected_on` defaults to today (IST); the app doesn't send it. Verifying sets it to the verification date. |
| GET | `/collections/{id}` | | member |
| POST | `/collections/{id}/verify` | | `collections.verify`: credit + receipt |
| POST | `/collections/{id}/reject` | `{ reason }` | `collections.verify` |
| GET | `/collections/receipts` | `search, page, page_size` | member |
| GET | `/collections/receipts/{id}` | | member |

### Auctions
| Method | Path | Body | Permission |
|---|---|---|---|
| GET | `/auctions` | `status, page, page_size` | member |
| POST | `/auctions` | `{ item_name, description?, base_price_paise, auction_date? }` | `auctions.manage` |
| GET | `/auctions/winners` | | member |
| GET | `/auctions/{id}` | Includes bids | member |
| POST | `/auctions/{id}/bids` | `{ bidder_name, bidder_phone?, donor_id?, amount_paise }` | `auctions.bid` |
| POST | `/auctions/{id}/close` | | `auctions.manage` |
| POST | `/auctions/{id}/cancel` | | `auctions.manage` |
| POST | `/auctions/{id}/payment` | `{ payment_mode, payment_reference? }` | `collections.verify`: credit + receipt |

### Expenses
| Method | Path | Body / query | Permission |
|---|---|---|---|
| GET | `/expenses` | `status, category_id, search, page, page_size` | member |
| POST | `/expenses` | `{ category_id, title, vendor?, description?, amount_paise, expense_date? }` | `expenses.create` |
| GET | `/expenses/{id}` | Includes approvals and attachments | member |
| POST | `/expenses/{id}/decision` | `{ decision: "approved" \| "rejected", remarks? }` | `expenses.approve` (remarks required to reject) |
| POST | `/expenses/{id}/pay` | `{ payment_mode, payment_reference? }` | `expenses.pay`: debit |
| PATCH | `/expenses/{id}` | any of `{ category_id, title, vendor, description, amount_paise, expense_date }` | the submitter or `expenses.approve`. New amount/category on an approved bill, or any edit of a rejected one, returns it to pending; a paid bill's amount is locked |
| POST | `/expenses/{id}/reopen` | `{ reason? }` | approved/rejected → pending (`expenses.approve`, or the submitter for a rejected bill) |
| POST | `/expenses/{id}/reverse` | `{ reason }` | `transactions.reverse`: paid → reversed with a reversal entry |
| GET | `/expenses/categories` | | member |
| POST | `/expenses/categories` | `{ name, color, budget_paise? }` | `settings.manage` or `expenses.approve` |
| PATCH | `/expenses/categories/{id}` | Any category field | same |

### WhatsApp templates
`PATCH /settings/festival` also accepts `message_templates`: `{"thank_you": "...", "pending": "...", "festival": "...", "auction": "...", "auction_won": "...", "event": "...", "custom": "...", "signature": "...", "upi_id": "..."}`. Each text can be up to 1500 characters. A blank value means the app default is used. You need `settings.manage`. Click-to-chat messages are opened in the browser (`https://wa.me/<number>?text=...`). For automatic sending, see below.

### Automatic WhatsApp (Business Cloud API)
Optional. Needs `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` in the API settings (the token never reaches the browser or the database). Without them `/whatsapp/status` answers `{"configured": false}`, sending returns 503, and click-to-chat keeps working.

`PATCH /settings/festival` accepts `whatsapp_api_templates`: `{"thank_you": {"name": "chandha_thank_you", "language": "en", "params": ["name", "amount", "festival"]}}`. Keys are the message kinds above (no `signature`/`upi_id`). `name` is the approved Meta template, `language` its code (`en`, `en_US`, `te`), and `params` fills `{{1}}`, `{{2}}`… from `name, amount, festival, receipt, item, bid, event, date, time, place, upi, signature`.

| Method | Path | Notes | Permission |
|---|---|---|---|
| GET | `/whatsapp/status` | `configured`, `connected`, business `phone`, `verified_name`, `quality_rating`, `templates_available`, `webhook_ready` | `collections.create` |
| GET | `/whatsapp/templates` | Templates in the WhatsApp Business account (needs `WHATSAPP_BUSINESS_ACCOUNT_ID`): name, language, status, body, `param_count` | `settings.manage` |
| POST | `/whatsapp/send` | `{"kind": "pending", "recipients": [{"name": "Ravi", "phone": "98480 12345", "vars": {"name": "Ravi", "amount": "₹1,116"}}]}`, 1–100 people. Uses the kind's template (400 `whatsapp_template_missing` if none). Returns `sent`, `failed` and one result per person (`ok`, `wa_message_id` or `error`); every message is logged | `collections.create` |
| POST | `/whatsapp/test` | `{"phone": "..."}` sends Meta's `hello_world` template | `settings.manage` |
| GET | `/whatsapp/messages?limit=100` | The log, newest first, with delivery status | `collections.create` |
| GET | `/whatsapp/webhook` | Meta's verification (`hub.verify_token` = `WHATSAPP_VERIFY_TOKEN`) | none |
| POST | `/whatsapp/webhook` | Delivery reports. Checks `X-Hub-Signature-256` with `WHATSAPP_APP_SECRET`, then records statuses with the service key | none (signed) |

Ten-digit numbers get 91 in front. Empty values are sent as `-` because WhatsApp refuses empty ones, and new lines in a value become ` · `.

### Imports (Excel / CSV)
Body for both: `{"kind": "chandha" | "expense", "rows": [{"line": 4, "name": "Ravi", "phone": "98480 12345", "area": "...", "amount": "₹1,116", "year": "2023", "date": "14-09-2023", "payment_mode": "PhonePe", "notes": "..."}]}`. For bills, use `title`, `category` and `vendor` instead of `name`, `phone` and `area`. Cells are text, and the server reads them: amounts like `1,00,000/-`, dates as DD-MM-YYYY or ISO, payment modes like PhonePe/GPay (UPI) and NEFT (bank transfer). The limit is 2000 rows.

| Method | Path | Notes | Permission |
|---|---|---|---|
| POST | `/imports/preview` | Row-by-row result (`ok` / `duplicate` / `error` with a message, the year, new or known donor) plus a summary. Nothing is saved | `settings.manage` |
| POST | `/imports` | Saves the rows. Chandha is saved as Collected with receipts, bills as pending. Missing years are created. Rows already imported are skipped | `settings.manage` |

### Uploads
| POST | `/uploads` | multipart: `file`, `entity_type` (expense/collection/auction/festival), `entity_id` | JPG, PNG, WEBP, HEIC or PDF, ≤ 10 MB. Photos are shrunk in the browser first. Stored privately in Cloudinary and recorded in `file_attachments`. |
|---|---|---|---|
| GET | `/uploads/{id}/file` | | Any member of the file's festival. Streams the file (private, never a public link) |
| GET | `/uploads/storage` | | `settings.manage`. Cloudinary plan usage: storage, files, credits % |

### Ledger
| Method | Path | Body / query | Permission |
|---|---|---|---|
| GET | `/transactions` | `direction, source_type, search, date_from, date_to, page, page_size` | member |
| GET | `/transactions/balance` | | member: `{ credits_paise, debits_paise, balance_paise, entry_count }` |
| GET | `/transactions/{id}` | Includes source and reversal links | member |
| POST | `/transactions/{id}/reverse` | `{ reason }` | `transactions.reverse` |

### Reports
| GET | `/reports/summary` · `/reports/collections` · `/reports/expenses` · `/reports/balance-sheet` | `date_from, date_to` (not on balance sheet) | JSON computed in the database from the ledger |
|---|---|---|---|
| GET | `/reports/comparison` | | Up to 5 years of this festival's series, oldest first: `year`, `is_current`, `opening_paise`, `collections_paise`, `auctions_paise`, `expenses_paise`, `balance_paise`, `donor_count`, `giver_count`, `returning_givers`, `gift_count`, `by_category` (paid expenses by category name) |

### Events & sponsors
| Method | Path | Body / query | Permission |
|---|---|---|---|
| GET | `/events` | `scope (upcoming\|past\|all)` | member |
| POST | `/events` | `{ title, kind, event_date, start_time?, location?, notes?, remind_days_before }`. `kind`: pooja, procession, auction, meeting, immersion, cultural, collection, other | `settings.manage` |
| PATCH | `/events/{id}` | Any field, or `{ status: done\|cancelled\|scheduled }` (events are never deleted) | `settings.manage` |
| GET | `/sponsors` | `status (pledged\|fulfilled\|cancelled)` | member |
| POST | `/sponsors` | `{ sponsor_name, sponsor_phone?, donor_id?, item, kind (cash\|in_kind), value_paise?, status?, notes? }` | `donors.manage` |
| PATCH | `/sponsors/{id}` | Any field | `donors.manage` |

Sponsorships are records, not ledger entries: record cash from a sponsor as Chandha.

### Committee & settings
| Method | Path | Body | Permission |
|---|---|---|---|
| GET | `/members` | | member |
| POST | `/members` | `{ email, full_name, role_code }` | `members.manage`: invites by email if new |
| PATCH | `/members/{id}` | `{ role_code?, is_active? }` | `members.manage` (not yourself) |
| GET | `/members/roles` | | member |
| PATCH | `/members/roles/{code}` | `{ permissions: [...] }` | `settings.manage` (treasurer/member only) |
| GET | `/settings/festivals` | | signed in |
| POST | `/settings/festivals` | `{ name, year, location?, festival_date?, start_date, end_date, opening_balance_paise?, make_active? }` | first user, then admin |
| PATCH | `/settings/festival` | Festival fields | `settings.manage` |
| POST | `/settings/festival/activate` | | `settings.manage` |
| POST | `/settings/festival/next` | `{ name, year, location?, festival_date?, start_date, end_date, carry_balance?, copy_donors?, copy_members?, copy_categories?, copy_events?, copy_sponsors?, make_active? }` (flags default `true`) | `settings.manage`. Starts next year from the current festival: copies donors (linked to last year), committee, category budgets, events (dates moved) and sponsors (as "to confirm"), and posts the closing balance as the opening credit |
| POST | `/settings/festival/previous` | `{ name, year, location?, festival_date?, start_date, end_date, copy_donors? }` | `settings.manage`. Adds an earlier year before the current festival (which must have no previous year). Donors are copied back and linked |
| POST | `/settings/festival/carry-forward` | | `settings.manage`. Posts last year's closing balance as this year's opening credit, once. Returns `{ carried_paise }` |
| POST | `/settings/festival/unlink-previous` | | `settings.manage`. Undoes a wrong previous-year link; ledger entries are kept |
| POST | `/settings/festival/link-previous` | `{ previous_festival_id }` | `settings.manage` on both. Links an earlier festival as last year, matching donors by phone (or by name when there's no phone) |
| GET | `/audit-logs` | `table_name, action, record_id, page, page_size` | `audit.view` |

### Health
`GET /health` returns `{ "status": "ok" }` (no auth).

## Example

```bash
curl -X POST "$API/api/v1/collections" \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Festival-Id: $FESTIVAL" \
  -H "Idempotency-Key: 6f1c2f7e-2a4b-4b0e-9b61-4f3f0e5b8a10" \
  -H "Content-Type: application/json" \
  -d '{"donor_id":"…","amount_paise":110100,"payment_mode":"upi","payment_reference":"UPI123"}'
```
