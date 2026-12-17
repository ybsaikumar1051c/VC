/**
 * In-browser implementation of the Chanda Book API for demo mode.
 *
 * It mirrors the backend + database rules: pending → verified collections
 * post exactly one credit, approved → paid expenses post one debit, entries
 * are never edited (reversals instead), references are unique, permissions
 * are enforced per role, and every change is written to the audit log.
 * Data persists in localStorage.
 */
import { AxiosError, AxiosHeaders, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios'
import { matchesSearch, parseSearch } from '@/lib/search'
import { DEMO_MODE } from '@/lib/config'
import { buildSeed, DEMO_USERS } from './seed'

type Row = Record<string, any>

export interface MockDB {
  version: number
  currentUserId: string | null
  receiptSeq: number
  auditSeq: number
  users: Row[]
  festivals: Row[]
  members: Row[]
  roles: Row[]
  donors: Row[]
  collections: Row[]
  auctions: Row[]
  bids: Row[]
  categories: Row[]
  expenses: Row[]
  approvals: Row[]
  transactions: Row[]
  receipts: Row[]
  attachments: Row[]
  audit: Row[]
  events: Row[]
  sponsors: Row[]
}

const STORAGE_KEY = 'vf-demo-db'
const DB_VERSION = 5

const ROLE_DEFAULTS = [
  { code: 'admin', name: 'Admin', description: 'Full control over the festival, members and settings', permissions: ['*'], is_system: true },
  {
    code: 'treasurer', name: 'Treasurer', description: 'Verifies money received, approves and pays expenses', is_system: true,
    permissions: ['collections.create', 'collections.verify', 'donors.manage', 'auctions.manage', 'auctions.bid', 'expenses.create',
      'expenses.approve', 'expenses.pay', 'transactions.reverse', 'reports.export', 'audit.view'],
  },
  { code: 'member', name: 'Member', description: 'Records collections, bids and submits expenses', is_system: true,
    permissions: ['collections.create', 'donors.manage', 'auctions.bid', 'expenses.create'] },
]
const ALL_PERMS = ['collections.create', 'collections.verify', 'donors.manage', 'auctions.manage', 'auctions.bid', 'expenses.create',
  'expenses.approve', 'expenses.pay', 'transactions.reverse', 'reports.export', 'members.manage', 'settings.manage', 'audit.view']
const DEFAULT_CATEGORIES: [string, string][] = [
  ['Idol & Decoration', '#f97316'], ['Pooja Samagri', '#eab308'], ['Prasadam & Food', '#16a34a'], ['Lighting & Sound', '#2563eb'],
  ['Pandal & Tent', '#9333ea'], ['Cultural Events', '#db2777'], ['Immersion', '#0891b2'], ['Miscellaneous', '#64748b'],
]
const MODES = ['cash', 'upi', 'bank_transfer', 'cheque']

class ApiFail extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message)
  }
}
const fail = (status: number, code: string, message: string): never => {
  throw new ApiFail(status, code, message)
}

let uidCounter = 0
const uid = () => {
  uidCounter++
  const hex = (n: number) => Math.floor(Math.random() * 16 ** n).toString(16).padStart(n, '0')
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(8)}${String(uidCounter % 10000).padStart(4, '0')}`
}
const ALPHA = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
function refFrom(prefix: string, key?: string | null) {
  let h = 2166136261
  const s = key ? `${prefix}:${key}` : `${prefix}:${Math.random()}:${Date.now()}`
  let out = ''
  for (let round = 0; round < 10; round++) {
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i) ^ round, 16777619)
    out += ALPHA[(h >>> 0) % 32]
  }
  return `${prefix}-${out}`
}
const today = () => new Date().toISOString().slice(0, 10)
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

// ------------------------------------------------------------------ storage
// Initialised at the bottom of the module, once every helper exists.
let db: MockDB = null as unknown as MockDB

function emptyDB(): MockDB {
  return {
    version: DB_VERSION, currentUserId: null, receiptSeq: 0, auditSeq: 0, users: [], festivals: [], members: [],
    roles: structuredClone(ROLE_DEFAULTS), donors: [], collections: [], auctions: [], bids: [], categories: [], expenses: [],
    approvals: [], transactions: [], receipts: [], attachments: [], audit: [], events: [], sponsors: [],
  }
}

function load(): MockDB {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as MockDB
      if (parsed.version === DB_VERSION) return parsed
    }
  } catch {
    /* corrupted: rebuild */
  }
  db = seed()
  save() // persist so ids stay stable across reloads
  return db
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db))
  } catch {
    /* quota exceeded — keep in memory */
  }
}

export function resetDemoData() {
  const current = db?.currentUserId ?? null
  db = seed()
  db.currentUserId = current
  save()
}

export function demoSignIn(userId: string) {
  db.currentUserId = userId
  save()
}

export function demoSignOut() {
  db.currentUserId = null
  save()
}

export function demoCurrentUser() {
  return db.users.find((u) => u.id === db.currentUserId) ?? null
}

export function demoUsers() {
  return DEMO_USERS
}

// ------------------------------------------------------------------ core ops (shared by seed + handlers)
let actor: string | null = null
let clock: string | null = null
const now = () => clock ?? new Date().toISOString()

function audit(table: string, before: Row | null, after: Row | null) {
  const row = after ?? before!
  let festival_id = row.festival_id ?? null
  if (table === 'festivals') festival_id = row.id
  if (table === 'auction_bids') festival_id = db.auctions.find((a) => a.id === row.auction_id)?.festival_id ?? null
  if (table === 'approvals') festival_id = db.expenses.find((e) => e.id === row.expense_id)?.festival_id ?? null
  const changed = before && after ? Object.keys(after).filter((k) => k !== 'updated_at' && JSON.stringify(after[k]) !== JSON.stringify(before[k])) : null
  if (before && after && !changed?.length) return
  db.audit.push({
    id: ++db.auditSeq, festival_id, table_name: table, record_id: row.id ?? null,
    action: before && after ? 'UPDATE' : after ? 'INSERT' : 'DELETE',
    old_data: before ? structuredClone(before) : null, new_data: after ? structuredClone(after) : null,
    changed_fields: changed, actor_id: actor, created_at: now(),
  })
}

function insert<T extends Row>(table: keyof MockDB, auditName: string, row: T): T {
  ;(db[table] as Row[]).push(row)
  audit(auditName, null, row)
  return row
}

function patch(_table: keyof MockDB, auditName: string, row: Row, changes: Row) {
  const before = structuredClone(row)
  Object.assign(row, changes, 'updated_at' in row ? { updated_at: now() } : {})
  audit(auditName, before, row)
  return row
}

function permsOf(userId: string | null, festivalId: string): string[] | null {
  const m = db.members.find((x) => x.festival_id === festivalId && x.user_id === userId && x.is_active)
  if (!m) return null
  return db.roles.find((r) => r.code === m.role_code)?.permissions ?? []
}
function can(festivalId: string, perm: string, userId = actor): boolean {
  const p = permsOf(userId, festivalId)
  return !!p && (p.includes('*') || p.includes(perm))
}
function requirePerm(festivalId: string, perm: string) {
  if (!can(festivalId, perm)) fail(403, 'permission_denied', `Permission denied: ${perm}`)
}

function postLedger(fid: string, direction: 'credit' | 'debit', amount: number, source_type: string, source_id: string | null,
  reference: string, description: string, payment_mode: string | null, reversal_of: string | null = null) {
  if (amount <= 0) fail(400, 'bad_request', 'Ledger amounts must be positive')
  if (db.transactions.some((t) => t.reference === reference)) fail(409, 'conflict', `Duplicate ledger entry for reference ${reference}`)
  return insert('transactions', 'transactions', {
    id: uid(), festival_id: fid, direction, amount_paise: amount, source_type, source_id, reference, description,
    payment_mode, reversal_of, transaction_date: now().slice(0, 10), created_by: actor, created_at: now(),
  })
}

function issueReceipt(fid: string, source_type: string, source_id: string, donor_name: string, amount: number, mode: string | null) {
  const year = db.festivals.find((f) => f.id === fid)?.year ?? new Date().getFullYear()
  db.receiptSeq += 1
  return insert('receipts', 'receipts', {
    id: uid(), festival_id: fid, receipt_no: `VF/${year}/${String(db.receiptSeq).padStart(6, '0')}`, source_type, source_id,
    donor_name, amount_paise: amount, payment_mode: mode, issued_by: actor, issued_at: now(), cancelled_at: null, cancel_reason: null,
  })
}

const ops = {
  createFestival(input: Row, at?: string) {
    if (at) clock = at
    if (db.festivals.length && !db.members.some((m) => m.user_id === actor && m.role_code === 'admin' && m.is_active))
      fail(403, 'permission_denied', 'Only admins can create festivals')
    if (input.make_active !== false) db.festivals.forEach((f) => (f.is_active = false))
    const f = insert('festivals', 'festivals', {
      id: uid(), name: input.name, year: input.year, location: input.location ?? null, committee_name: (input.committee_name ?? '').trim() || null, festival_date: input.festival_date ?? null,
      start_date: input.start_date, end_date: input.end_date, currency: 'INR', is_active: input.make_active !== false,
      series_id: null as string | null, previous_festival_id: null as string | null, created_by: actor, created_at: now(), updated_at: now(),
    })
    f.series_id = f.id
    insert('members', 'festival_members', { id: uid(), festival_id: f.id, user_id: actor, role_code: 'admin', is_active: true, created_at: now() })
    for (const [name, color] of DEFAULT_CATEGORIES)
      db.categories.push({ id: uid(), festival_id: f.id, name, color, budget_paise: null, created_at: now() })
    if (input.opening_balance_paise > 0)
      postLedger(f.id, 'credit', input.opening_balance_paise, 'opening', f.id, `OPEN:${f.id}`, 'Opening balance carried forward', null)
    return f.id as string
  },
  /** Next year's festival from an existing one: same series, donors linked, balance carried. */
  startNext(from: string, input: Row, at?: string, by?: string) {
    if (at) clock = at
    if (by) actor = by
    const src = db.festivals.find((f) => f.id === from) ?? fail(404, 'not_found', 'Festival not found')
    if (input.start_date <= src.start_date) fail(400, 'bad_request', 'The new festival must start after the previous one.')
    const closing = balanceOf(from).balance_paise
    const id = ops.createFestival({ ...input, opening_balance_paise: 0 })
    const f = db.festivals.find((x) => x.id === id)!
    f.series_id = src.series_id ?? src.id
    f.previous_festival_id = from
    if (input.committee_name === undefined) f.committee_name = src.committee_name ?? null
    if (input.carry_balance !== false && closing > 0)
      postLedger(id, 'credit', closing, 'opening', id, `OPEN:${id}`, `Closing balance carried forward from ${src.name}`, null)
    if (input.copy_members !== false)
      for (const m of db.members.filter((x) => x.festival_id === from && x.is_active && x.user_id !== actor))
        insert('members', 'festival_members', { id: uid(), festival_id: id, user_id: m.user_id, role_code: m.role_code, is_active: true, created_at: now() })
    if (input.copy_categories !== false)
      for (const c of db.categories.filter((x) => x.festival_id === from)) {
        const mine = db.categories.find((x) => x.festival_id === id && x.name === c.name)
        if (mine) Object.assign(mine, { color: c.color, budget_paise: c.budget_paise })
        else db.categories.push({ ...c, id: uid(), festival_id: id, created_at: now() })
      }
    if (input.copy_donors !== false)
      for (const d of db.donors.filter((x) => x.festival_id === from).sort((a, b) => a.full_name.localeCompare(b.full_name)))
        ops.addDonor(id, { ...d, previous_donor_id: d.id })
    if (input.copy_events !== false) {
      const shift = src.festival_date && input.festival_date ? dayDiff(src.festival_date, input.festival_date) : dayDiff(src.start_date, input.start_date)
      for (const e of db.events.filter((x) => x.festival_id === from && x.status !== 'cancelled'))
        ops.addEvent(id, { ...e, status: 'scheduled', event_date: addDays(e.event_date, shift), carried_from: e.id })
    }
    if (input.copy_sponsors !== false)
      for (const sp of db.sponsors.filter((x) => x.festival_id === from && x.status !== 'cancelled')) {
        const donor = sp.donor_id ? db.donors.find((d) => d.festival_id === id && d.previous_donor_id === sp.donor_id) : null
        ops.addSponsor(id, { ...sp, donor_id: donor?.id ?? null, status: 'pledged', carried_from: sp.id })
      }
    bringCarriedAuctions(id, from)
    return id
  },
  /** An earlier year before `before` (e.g. to type in old records); donors copied back and linked. */
  addPrevious(before: string, input: Row, at?: string, by?: string) {
    if (at) clock = at
    if (by) actor = by
    const b = db.festivals.find((f) => f.id === before) ?? fail(404, 'not_found', 'Festival not found')
    if (b.previous_festival_id) fail(400, 'bad_request', `${b.name} already has a previous year. Add the earlier year from the oldest year instead.`)
    if (input.start_date >= b.start_date) fail(400, 'bad_request', `The earlier year must start before ${b.name}.`)
    const id = ops.createFestival({ ...input, opening_balance_paise: 0, make_active: false })
    const f = db.festivals.find((x) => x.id === id)!
    f.series_id = b.series_id ?? b.id
    b.previous_festival_id = id
    for (const m of db.members.filter((x) => x.festival_id === before && x.is_active && x.user_id !== actor))
      insert('members', 'festival_members', { id: uid(), festival_id: id, user_id: m.user_id, role_code: m.role_code, is_active: true, created_at: now() })
    if (input.copy_donors !== false)
      for (const d of db.donors.filter((x) => x.festival_id === before).sort((x, y) => x.full_name.localeCompare(y.full_name))) {
        const copy = ops.addDonor(id, { ...d, previous_donor_id: null })
        if (!d.previous_donor_id) d.previous_donor_id = copy
      }
    return id
  },
  addEvent(fid: string, e: Row, at?: string) {
    if (at) clock = at
    return insert('events', 'festival_events', {
      id: uid(), festival_id: fid, title: e.title, kind: e.kind ?? 'other', event_date: e.event_date, start_time: e.start_time ?? null,
      location: e.location ?? null, notes: e.notes ?? null, remind_days_before: e.remind_days_before ?? 1, status: e.status ?? 'scheduled',
      carried_from: e.carried_from ?? null, created_by: actor, created_at: now(), updated_at: now(),
    }).id as string
  },
  addSponsor(fid: string, sp: Row, at?: string) {
    if (at) clock = at
    if (sp.donor_id && !db.donors.some((d) => d.id === sp.donor_id && d.festival_id === fid)) fail(400, 'bad_request', 'Donor does not belong to this festival')
    return insert('sponsors', 'sponsorships', {
      id: uid(), festival_id: fid, donor_id: sp.donor_id ?? null, sponsor_name: sp.sponsor_name, sponsor_phone: sp.sponsor_phone ?? null,
      item: sp.item, kind: sp.kind ?? 'in_kind', value_paise: sp.value_paise ?? null, status: sp.status ?? 'pledged', notes: sp.notes ?? null,
      carried_from: sp.carried_from ?? null, created_by: actor, created_at: now(), updated_at: now(),
    }).id as string
  },
  addDonor(fid: string, d: Row, at?: string) {
    if (at) clock = at
    if (d.phone && db.donors.some((x) => x.festival_id === fid && x.phone === d.phone))
      fail(409, 'conflict', 'A donor with this phone number already exists.')
    return insert('donors', 'donors', {
      id: uid(), festival_id: fid, full_name: d.full_name, phone: d.phone ?? null, email: d.email ?? null, address: d.address ?? null,
      area: d.area ?? null, notes: d.notes ?? null, previous_donor_id: d.previous_donor_id ?? null, created_by: actor, created_at: now(), updated_at: now(),
    }).id as string
  },
  addCollection(fid: string, donorId: string, amount: number, mode: string, at?: string, by?: string, extra: Row = {}) {
    if (at) clock = at
    if (by) actor = by
    return insert('collections', 'collections', {
      id: uid(), festival_id: fid, donor_id: donorId, amount_paise: amount, payment_mode: mode, payment_reference: extra.payment_reference ?? null,
      status: 'pending', reference: extra.reference ?? refFrom('CH'), collected_by: actor, collected_on: extra.collected_on ?? now().slice(0, 10),
      verified_by: null, verified_at: null, rejection_reason: null, notes: extra.notes ?? null, created_at: now(), updated_at: now(),
    }).id as string
  },
  verify(id: string, at?: string, by?: string) {
    if (at) clock = at
    if (by) actor = by
    const c = db.collections.find((x) => x.id === id) ?? fail(404, 'not_found', 'Collection not found')
    requirePerm(c.festival_id, 'collections.verify')
    if (c.status !== 'pending') fail(400, 'bad_request', `Only pending collections can be verified (current: ${c.status})`)
    ops.updateCollection(id, 'received')
  },
  /** Mirrors update_collection (015): reverse the live credit, re-post for the new amount; receipts follow. */
  updateCollection(id: string, status?: string | null, amount?: number | null, reason?: string | null) {
    const c = db.collections.find((x) => x.id === id) ?? fail(404, 'not_found', 'Collection not found')
    requirePerm(c.festival_id, 'collections.create')
    if (status && !['received', 'pending', 'cancelled'].includes(status)) fail(422, 'validation_error', 'Status must be received, pending or cancelled')
    if (amount != null) positiveInt(amount)
    const current = ['rejected', 'reversed'].includes(c.status) ? 'cancelled' : c.status
    const target = status || current
    const amt = amount ?? c.amount_paise
    if (target === current && amt === c.amount_paise) return
    const wasIn = c.status === 'received'
    const note = reason?.trim() || null
    const donor = db.donors.find((d) => d.id === c.donor_id)!
    let live = db.transactions.find((t) => t.source_type === 'collection' && t.source_id === id && !db.transactions.some((r) => r.reversal_of === t.id))
    if (live && !(target === 'received' && live.amount_paise === amt)) {
      postLedger(c.festival_id, 'debit', live.amount_paise, 'reversal', id, `REV:${live.id}`,
        `Reversal: ${note ?? (target === 'received' ? 'Chandha amount corrected' : target === 'pending' ? 'Chandha moved back to pending' : 'Chandha cancelled')}`, live.payment_mode, live.id)
      const receipt = db.receipts.find((r) => r.source_type === 'collection' && r.source_id === id && !r.cancelled_at)
      if (receipt) patch('receipts', 'receipts', receipt, { cancelled_at: now(), cancel_reason: note ?? (target === 'received' ? 'Amount corrected' : 'Status changed') })
      live = undefined
    }
    patch('collections', 'collections', c, {
      amount_paise: amt,
      status: target === 'cancelled' ? 'rejected' : target,
      collected_on: target === 'received' && !wasIn ? now().slice(0, 10) : c.collected_on,
      verified_by: target === 'received' ? (wasIn ? c.verified_by : actor) : target === 'cancelled' ? actor : null,
      verified_at: target === 'received' ? (wasIn ? c.verified_at : now()) : target === 'cancelled' ? now() : null,
      rejection_reason: target === 'cancelled' ? note ?? 'Cancelled' : null,
    })
    if (target === 'received' && !live) {
      const n = db.transactions.filter((t) => t.source_type === 'collection' && t.source_id === id).length + 1
      postLedger(c.festival_id, 'credit', amt, 'collection', id, `COL:${id}${n > 1 ? ':' + n : ''}`, `Chandha from ${donor.full_name}`, c.payment_mode)
      issueReceipt(c.festival_id, 'collection', id, donor.full_name, amt, c.payment_mode)
    }
  },
  reject(id: string, reason: string, at?: string, by?: string) {
    if (at) clock = at
    if (by) actor = by
    const c = db.collections.find((x) => x.id === id) ?? fail(404, 'not_found', 'Collection not found')
    requirePerm(c.festival_id, 'collections.verify')
    if (c.status !== 'pending') fail(400, 'bad_request', `Only pending collections can be rejected (current: ${c.status})`)
    if (!reason?.trim()) fail(422, 'validation_error', 'A reason is required to reject a collection')
    patch('collections', 'collections', c, { status: 'rejected', rejection_reason: reason, verified_by: actor, verified_at: now() })
  },
  addAuction(fid: string, a: Row, at?: string, extra: Row = {}) {
    if (at) clock = at
    return insert('auctions', 'auctions', {
      id: uid(), festival_id: fid, item_name: a.item_name, description: a.description ?? null, base_price_paise: a.base_price_paise ?? 0,
      auction_date: a.auction_date ?? today(), status: 'open', winning_bid_id: null, payment_mode: null, payment_reference: null,
      paid_at: null, reference: extra.reference ?? refFrom('AU'), created_by: actor, created_at: now(), updated_at: now(),
    }).id as string
  },
  bid(auctionId: string, name: string, amount: number, at?: string, by?: string, extra: Row = {}) {
    if (extra.donor_id && !extra.bidder_phone) extra = { ...extra, bidder_phone: db.donors.find((d) => d.id === extra.donor_id)?.phone ?? null }
    if (at) clock = at
    if (by) actor = by
    const a = db.auctions.find((x) => x.id === auctionId) ?? fail(404, 'not_found', 'Auction not found')
    if (a.status !== 'open') fail(400, 'bad_request', `Bids are closed for this auction (status: ${a.status})`)
    if (amount < a.base_price_paise) fail(400, 'bad_request', 'Bid must be at least the base price')
    const top = Math.max(0, ...db.bids.filter((b) => b.auction_id === auctionId).map((b) => b.amount_paise))
    if (top && amount <= top) fail(400, 'bad_request', 'Bid must be higher than the current highest bid')
    insert('bids', 'auction_bids', {
      id: uid(), auction_id: auctionId, donor_id: extra.donor_id ?? null, bidder_name: name, bidder_phone: extra.bidder_phone ?? null,
      amount_paise: amount, reference: extra.reference ?? refFrom('BID'), created_by: actor, created_at: now(),
    })
  },
  closeAuction(id: string, at?: string, by?: string) {
    if (at) clock = at
    if (by) actor = by
    const a = db.auctions.find((x) => x.id === id) ?? fail(404, 'not_found', 'Auction not found')
    requirePerm(a.festival_id, 'auctions.manage')
    if (a.status !== 'open') fail(400, 'bad_request', `Only open auctions can be closed (current: ${a.status})`)
    const top = db.bids.filter((b) => b.auction_id === id).sort((x, y) => y.amount_paise - x.amount_paise || x.created_at.localeCompare(y.created_at))[0]
    if (!top) fail(400, 'bad_request', 'Cannot close an auction with no bids. Cancel it instead.')
    patch('auctions', 'auctions', a, { status: 'closed', winning_bid_id: top.id })
  },
  cancelAuction(id: string) {
    const a = db.auctions.find((x) => x.id === id) ?? fail(404, 'not_found', 'Auction not found')
    requirePerm(a.festival_id, 'auctions.manage')
    if (!['open', 'closed'].includes(a.status)) fail(400, 'bad_request', `Only open or closed (unpaid) auctions can be cancelled (current: ${a.status})`)
    patch('auctions', 'auctions', a, { status: 'cancelled' })
  },
  payAuction(id: string, mode: string, at?: string, by?: string, ref: string | null = null) {
    if (at) clock = at
    if (by) actor = by
    const a = db.auctions.find((x) => x.id === id) ?? fail(404, 'not_found', 'Auction not found')
    requirePerm(a.festival_id, 'collections.verify')
    if (a.status !== 'closed') fail(400, 'bad_request', `Payment can only be recorded for a closed auction (current: ${a.status})`)
    if (!MODES.includes(mode)) fail(422, 'validation_error', 'Invalid payment mode')
    const bid = db.bids.find((b) => b.id === a.winning_bid_id)!
    patch('auctions', 'auctions', a, { status: 'paid', payment_mode: mode, payment_reference: ref, paid_at: now() })
    postLedger(a.festival_id, 'credit', bid.amount_paise, 'auction', a.id, `AUC:${a.id}`, `${a.item_name} auction - ${bid.bidder_name}`, mode)
    issueReceipt(a.festival_id, 'auction', a.id, bid.bidder_name, bid.amount_paise, mode)
  },
  addExpense(fid: string, e: Row, at?: string, by?: string, extra: Row = {}) {
    if (at) clock = at
    if (by) actor = by
    const categoryId = e.category_id ?? db.categories.find((c) => c.festival_id === fid && c.name === e.category)?.id
    if (!db.categories.some((c) => c.id === categoryId && c.festival_id === fid)) fail(400, 'bad_request', 'Category does not belong to this festival')
    return insert('expenses', 'expenses', {
      id: uid(), festival_id: fid, category_id: categoryId, title: e.title, vendor: e.vendor ?? null, description: e.description ?? null,
      amount_paise: e.amount ?? e.amount_paise, expense_date: e.date ?? e.expense_date ?? today(), status: 'pending', payment_mode: null,
      payment_reference: null, reference: extra.reference ?? refFrom('EX'), submitted_by: actor, approved_by: null, approved_at: null,
      paid_by: null, paid_at: null, rejection_reason: null, created_at: now(), updated_at: now(),
    }).id as string
  },
  decide(id: string, decision: 'approved' | 'rejected', remarks: string | null, at?: string, by?: string) {
    if (at) clock = at
    if (by) actor = by
    const e = db.expenses.find((x) => x.id === id) ?? fail(404, 'not_found', 'Expense not found')
    requirePerm(e.festival_id, 'expenses.approve')
    if (e.status !== 'pending') fail(400, 'bad_request', `Only pending expenses can be decided (current: ${e.status})`)
    if (decision === 'approved' && e.submitted_by === actor && !permsOf(actor, e.festival_id)?.includes('*'))
      fail(403, 'permission_denied', 'You cannot approve an expense you submitted')
    if (decision === 'rejected' && !remarks?.trim()) fail(422, 'validation_error', 'A reason is required to reject an expense')
    insert('approvals', 'approvals', { id: uid(), expense_id: id, decision, remarks, decided_by: actor, created_at: now() })
    patch('expenses', 'expenses', e, {
      status: decision, approved_by: decision === 'approved' ? actor : null, approved_at: decision === 'approved' ? now() : null,
      rejection_reason: decision === 'rejected' ? remarks : null,
    })
  },
  payExpense(id: string, mode: string, ref: string | null, at?: string, by?: string, paidOn?: string | null) {
    if (at) clock = at
    if (by) actor = by
    const e = db.expenses.find((x) => x.id === id) ?? fail(404, 'not_found', 'Expense not found')
    requirePerm(e.festival_id, 'expenses.pay')
    if (e.status !== 'approved') fail(400, 'bad_request', `Only approved expenses can be paid (current: ${e.status})`)
    if (!MODES.includes(mode)) fail(422, 'validation_error', 'Invalid payment mode')
    if (paidOn && paidOn > today()) fail(422, 'validation_error', 'The paid-on date cannot be in the future')
    patch('expenses', 'expenses', e, { status: 'paid', payment_mode: mode, payment_reference: ref, paid_by: actor, paid_at: paidOn && paidOn !== today() ? `${paidOn}T06:30:00.000Z` : now() })
    const tx = postLedger(e.festival_id, 'debit', e.amount_paise, 'expense', e.id, `EXP:${e.id}`, `${e.title}${e.vendor ? ' - ' + e.vendor : ''}`, mode)
    if (paidOn) tx.transaction_date = paidOn
  },
  reverse(txId: string, reason: string) {
    const t = db.transactions.find((x) => x.id === txId) ?? fail(404, 'not_found', 'Transaction not found')
    requirePerm(t.festival_id, 'transactions.reverse')
    if (t.source_type === 'reversal') fail(400, 'bad_request', 'A reversal entry cannot itself be reversed')
    if (db.transactions.some((x) => x.reversal_of === t.id)) fail(409, 'conflict', 'This transaction has already been reversed')
    if (!reason?.trim()) fail(422, 'validation_error', 'A reason is required for a reversal')
    const rev = postLedger(t.festival_id, t.direction === 'credit' ? 'debit' : 'credit', t.amount_paise, 'reversal', t.source_id,
      `REV:${t.id}`, `Reversal: ${reason}`, t.payment_mode, t.id)
    const table = ({ collection: 'collections', auction: 'auctions', expense: 'expenses' } as const)[t.source_type as 'collection']
    if (table) {
      const src = (db[table] as Row[]).find((x) => x.id === t.source_id)
      if (src) patch(table, table, src, { status: 'reversed' })
      const receipt = db.receipts.find((r) => r.source_id === t.source_id && !r.cancelled_at)
      if (receipt) patch('receipts', 'receipts', receipt, { cancelled_at: now(), cancel_reason: reason })
    }
    return rev
  },
}

function seed(): MockDB {
  db = emptyDB()
  actor = 'u-admin'
  buildSeed(db, ops as any)
  actor = null
  clock = null
  db.audit.sort((a, b) => a.created_at.localeCompare(b.created_at)).forEach((a, i) => (a.id = i + 1))
  db.auditSeq = db.audit.length
  db.currentUserId = null // first visit starts at the login screen
  return db
}

// ------------------------------------------------------------------ query helpers
const userRef = (id: string | null) => {
  const u = db.users.find((x) => x.id === id)
  return u ? { id: u.id, full_name: u.full_name } : null
}
function paginate<T>(rows: T[], q: URLSearchParams, defaultSize = 20) {
  const page = Math.max(1, Number(q.get('page') ?? 1))
  const size = Math.min(1000, Math.max(1, Number(q.get('page_size') ?? defaultSize)))
  return { items: rows.slice((page - 1) * size, page * size), total: rows.length, page, page_size: size }
}
const byNewest = (a: Row, b: Row) => String(b.created_at).localeCompare(String(a.created_at))

function inRange(date: string, q: URLSearchParams) {
  const from = q.get('date_from')
  const to = q.get('date_to')
  return (!from || date >= from) && (!to || date <= to)
}

function balanceOf(fid: string) {
  let credits = 0
  let debits = 0
  let count = 0
  for (const t of db.transactions) {
    if (t.festival_id !== fid) continue
    count++
    if (t.direction === 'credit') credits += t.amount_paise
    else debits += t.amount_paise
  }
  return { credits_paise: credits, debits_paise: debits, balance_paise: credits - debits, entry_count: count }
}

/** Net amount per origin (opening/collection/auction/expense), reversals subtracted. */
function netByOrigin(fid: string) {
  const out: Record<string, number> = { opening: 0, collection: 0, auction: 0, expense: 0 }
  const expenseNet: Record<string, number> = {}
  for (const t of db.transactions) {
    if (t.festival_id !== fid) continue
    const origin = t.reversal_of ? db.transactions.find((o) => o.id === t.reversal_of)!.source_type : t.source_type
    const sign = t.reversal_of ? -1 : 1
    out[origin] = (out[origin] ?? 0) + sign * t.amount_paise
    if (origin === 'expense') {
      const cat = db.expenses.find((e) => e.id === t.source_id)?.category_id
      if (cat) expenseNet[cat] = (expenseNet[cat] ?? 0) + sign * t.amount_paise
    }
  }
  return { out, expenseNet }
}

function donorSummary(d: Row) {
  const mine = db.collections.filter((c) => c.donor_id === d.id && c.status === 'received')
  const prev = d.previous_donor_id ? db.collections.filter((c) => c.donor_id === d.previous_donor_id && c.status === 'received') : null
  return {
    ...d,
    total_paise: mine.reduce((s, c) => s + c.amount_paise, 0),
    collection_count: mine.length,
    last_collected_on: mine.reduce<string | null>((m, c) => (!m || c.collected_on > m ? c.collected_on : m), null),
    has_given: mine.length > 0,
    previous_total_paise: prev && prev.length ? prev.reduce((s, c) => s + c.amount_paise, 0) : null,
    carried_over: !!d.previous_donor_id,
  }
}

/** Same shape as the festival_comparison() database function. */
function festivalComparison(fid: string) {
  const cur = db.festivals.find((f) => f.id === fid)!
  const series = db.festivals
    .filter((f) => (f.series_id ?? f.id) === (cur.series_id ?? cur.id) && f.start_date <= cur.start_date)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))
    .slice(-10)
  return series.map((f) => {
    const { out } = netByOrigin(f.id)
    const donors = db.donors.filter((d) => d.festival_id === f.id)
    const received = (donorId: string) => db.collections.filter((c) => c.donor_id === donorId && c.status === 'received')
    const givers = donors.filter((d) => received(d.id).length > 0)
    const sponsors = db.sponsors.filter((x) => x.festival_id === f.id && x.status !== 'cancelled')
      .sort((a, b) => (b.value_paise ?? -1) - (a.value_paise ?? -1) || a.created_at.localeCompare(b.created_at))
    const byCategory: Record<string, number> = {}
    for (const e of db.expenses.filter((x) => x.festival_id === f.id && x.status === 'paid')) {
      const name = db.categories.find((c) => c.id === e.category_id)?.name ?? 'Other'
      byCategory[name] = (byCategory[name] ?? 0) + e.amount_paise
    }
    return {
      festival_id: f.id, name: f.name, year: f.year, start_date: f.start_date, end_date: f.end_date, is_current: f.id === fid,
      opening_paise: out.opening, collections_paise: out.collection, auctions_paise: out.auction, expenses_paise: out.expense,
      balance_paise: balanceOf(f.id).balance_paise,
      donor_count: donors.length,
      giver_count: givers.length,
      returning_givers: givers.filter((d) => d.previous_donor_id && received(d.previous_donor_id).length > 0).length,
      gift_count: givers.reduce((s, d) => s + received(d.id).length, 0),
      by_category: byCategory,
      festival_date: f.festival_date, is_active: f.is_active,
      winners: db.auctions
        .filter((a) => a.festival_id === f.id && ['closed', 'paid', 'carried_forward'].includes(a.status) && !a.carried_from_auction_id)
        .map((a) => {
          const b = db.bids.find((x) => x.id === a.winning_bid_id)!
          return { auction_id: a.id, item_name: a.item_name, winner_name: b.bidder_name, donor_id: b.donor_id, amount_paise: b.amount_paise, status: a.status, auction_date: a.auction_date }
        })
        .sort((x, y) => y.amount_paise - x.amount_paise),
      sponsor_count: sponsors.length,
      sponsorship_paise: sponsors.reduce((s, x) => s + (x.value_paise ?? 0), 0),
      sponsors: sponsors.map((x) => ({ sponsor_name: x.sponsor_name, item: x.item, status: x.status, kind: x.kind })),
    }
  })
}

/** Is this bid by this donor? Same rule as bid_is_donor() in the database. */
function bidIsDonor(b: Row, d: Row) {
  if (b.donor_id) return b.donor_id === d.id
  if (d.phone && b.bidder_phone === d.phone) return true
  if (b.bidder_name.trim().toLowerCase() !== d.full_name.trim().toLowerCase()) return false
  return !b.bidder_phone || !db.donors.some((o) => o.festival_id === d.festival_id && o.phone === b.bidder_phone && o.id !== d.id)
}

/** Same shape as the donor_history() database function. */
function donorHistory(donorId: string) {
  const start = db.donors.find((d) => d.id === donorId)!
  const seriesOf = (fid: string) => { const f = db.festivals.find((x) => x.id === fid)!; return f.series_id ?? f.id }
  const series = seriesOf(start.festival_id)
  const inSeries = db.donors.filter((d) => seriesOf(d.festival_id) === series)
  const linked = new Set<string>(inSeries.filter((d) => d.id === donorId || (start.phone && d.phone === start.phone)).map((d) => d.id))
  for (let grew = true; grew; ) {
    grew = false
    for (const d of inSeries) {
      if (linked.has(d.id)) continue
      if ((d.previous_donor_id && linked.has(d.previous_donor_id)) || inSeries.some((x) => linked.has(x.id) && x.previous_donor_id === d.id)) {
        linked.add(d.id)
        grew = true
      }
    }
  }
  const perFestival = new Map<string, Row>()
  for (const d of inSeries.filter((x) => linked.has(x.id)).sort((a, b) => Number(b.id === donorId) - Number(a.id === donorId) || a.created_at.localeCompare(b.created_at)))
    if (!perFestival.has(d.festival_id)) perFestival.set(d.festival_id, d)
  const years = [...perFestival.values()].map((r) => {
    const f = db.festivals.find((x) => x.id === r.festival_id)!
    const gifts = db.collections.filter((c) => c.donor_id === r.id).sort((a, b) => b.collected_on.localeCompare(a.collected_on))
    const fBids = db.bids.filter((b) => db.auctions.some((a) => a.id === b.auction_id && a.festival_id === f.id) && bidIsDonor(b, r))
    return {
      festival_id: f.id, festival_name: f.name, year: f.year, donor_id: r.id, is_current: f.id === start.festival_id, start_date: f.start_date,
      chandha_paise: gifts.filter((c) => c.status === 'received').reduce((s, c) => s + c.amount_paise, 0),
      gifts: gifts.map((c) => ({ id: c.id, amount_paise: c.amount_paise, payment_mode: c.payment_mode, collected_on: c.collected_on, status: c.status, reference: c.reference })),
      auctions_won: db.auctions
        .filter((a) => a.festival_id === f.id && ['closed', 'paid', 'carried_forward'].includes(a.status) && !a.carried_from_auction_id && fBids.some((b) => b.id === a.winning_bid_id))
        .sort((a, b) => a.auction_date.localeCompare(b.auction_date))
        .map((a) => ({ auction_id: a.id, item_name: a.item_name, amount_paise: db.bids.find((b) => b.id === a.winning_bid_id)!.amount_paise, status: a.status, auction_date: a.auction_date })),
      bid_count: fBids.length,
      sponsorships: db.sponsors
        .filter((x) => x.festival_id === f.id && x.status !== 'cancelled' && (x.donor_id === r.id || (!x.donor_id && r.phone && x.sponsor_phone === r.phone)))
        .map((x) => ({ id: x.id, item: x.item, kind: x.kind, value_paise: x.value_paise, status: x.status })),
    }
  }).sort((a, b) => b.start_date.localeCompare(a.start_date)).map(({ start_date: _s, ...y }) => y)
  return { donor: start, years }
}

const enrichCollection = (c: Row) => ({
  ...c,
  donor: (() => {
    const d = db.donors.find((x) => x.id === c.donor_id)
    return d ? { id: d.id, full_name: d.full_name, phone: d.phone, area: d.area } : null
  })(),
  collector: userRef(c.collected_by),
  verifier: userRef(c.verified_by),
})

/** Same rules as create_carried_auction(): next year's laddu = bid + interest, unpaid. */
function createCarriedAuction(parentId: string, targetFid: string) {
  const p = db.auctions.find((x) => x.id === parentId)!
  if (p.status !== 'carried_forward' || db.auctions.some((x) => x.carried_from_auction_id === parentId)) return
  const bid = db.bids.find((b) => b.id === p.winning_bid_id)!
  const from = db.festivals.find((f) => f.id === p.festival_id)!
  const to = db.festivals.find((f) => f.id === targetFid)!
  const interest = Math.round((bid.amount_paise * (p.carry_interest_pct ?? 0)) / 100)
  const donor = bid.donor_id ? db.donors.find((d) => d.festival_id === targetFid && d.previous_donor_id === bid.donor_id) : null
  const id = ops.addAuction(targetFid, {
    item_name: p.item_name, base_price_paise: 0, auction_date: to.start_date,
    description: `Carried forward from ${from.name}: ₹${(bid.amount_paise / 100).toLocaleString('en-IN')} + ${p.carry_interest_pct ?? 0}% interest`,
  })
  const child = db.auctions.find((x) => x.id === id)!
  Object.assign(child, { carried_from_auction_id: parentId, carried_principal_paise: bid.amount_paise, carried_interest_paise: interest })
  ops.bid(id, bid.bidder_name, bid.amount_paise + interest, undefined, undefined, { bidder_phone: bid.bidder_phone, donor_id: donor?.id ?? null })
  const nb = db.bids.find((b) => b.auction_id === id)!
  Object.assign(child, { status: 'closed', winning_bid_id: nb.id })
  save()
}
function bringCarriedAuctions(fid: string, prevId: string) {
  for (const a of db.auctions.filter((x) => x.festival_id === prevId && x.status === 'carried_forward')) createCarriedAuction(a.id, fid)
}

function carryLinks(a: Row) {
  const ref = (x: Row | undefined) => {
    if (!x) return null
    const f = db.festivals.find((y) => y.id === x.festival_id)!
    const w = db.bids.find((b) => b.id === x.winning_bid_id)
    return { id: x.id, status: x.status, festival_id: f.id, festival_name: f.name, year: f.year, amount_paise: w?.amount_paise ?? null }
  }
  return {
    carried_from: ref(db.auctions.find((x) => x.id === a.carried_from_auction_id)),
    carried_to: ref(db.auctions.find((x) => x.carried_from_auction_id === a.id)),
  }
}

function auctionView(a: Row, full = false) {
  const bids = db.bids.filter((b) => b.auction_id === a.id).sort((x, y) => y.amount_paise - x.amount_paise)
  const win = bids.find((b) => b.id === a.winning_bid_id)
  return {
    ...a,
    winning_bid: win ? { id: win.id, bidder_name: win.bidder_name, bidder_phone: win.bidder_phone, amount_paise: win.amount_paise, created_at: win.created_at } : null,
    bid_count: bids.length,
    highest_bid_paise: bids[0]?.amount_paise ?? null,
    highest_bidder: bids[0]?.bidder_name ?? null,
    ...(full ? { bids, receipt: db.receipts.find((r) => r.source_type === 'auction' && r.source_id === a.id && !r.cancelled_at) ?? null, ...carryLinks(a) } : {}),
  }
}

function expenseView(e: Row, full = false) {
  const c = db.categories.find((x) => x.id === e.category_id)
  return {
    ...e,
    category: c ? { id: c.id, name: c.name, color: c.color } : null,
    submitter: userRef(e.submitted_by),
    approver: userRef(e.approved_by),
    payer: userRef(e.paid_by),
    ...(full
      ? {
          approvals: db.approvals.filter((a) => a.expense_id === e.id).map((a) => ({ ...a, decider: userRef(a.decided_by) })),
          attachments: db.attachments.filter((f) => f.entity_type === 'expense' && f.entity_id === e.id),
          transactions: db.transactions.filter((t) => t.source_id === e.id).sort((x, y) => x.created_at.localeCompare(y.created_at)),
        }
      : {}),
  }
}

function txView(t: Row) {
  const rev = db.transactions.find((x) => x.reversal_of === t.id)
  return {
    ...t,
    creator: userRef(t.created_by),
    reversed_by: rev ? { id: rev.id, reversal_of: rev.reversal_of, created_at: rev.created_at, description: rev.description } : null,
  }
}

// ------------------------------------------------------------------ routing
type Ctx = { fid: string; perms: string[]; userId: string; q: URLSearchParams; body: any; idem: string | null; params: string[] }
type Handler = (ctx: Ctx) => unknown
const routes: { method: string; pattern: RegExp; festival: boolean; perm?: string; handler: Handler }[] = []
function route(method: string, path: string, handler: Handler, opts: { festival?: boolean; perm?: string } = {}) {
  const pattern = new RegExp('^' + path.replace(/:[a-z_]+/g, '([^/]+)') + '$')
  routes.push({ method, pattern, festival: opts.festival ?? true, perm: opts.perm, handler })
}
const need = (cond: unknown, message: string, status = 422) => {
  if (!cond) fail(status, status === 422 ? 'validation_error' : 'bad_request', message)
}
const positiveInt = (v: unknown, label = 'Amount') =>
  need(Number.isInteger(v) && (v as number) > 0 && (v as number) <= 100_000_000_000, `${label} must be a positive whole number of paise`)

// auth ---------------------------------------------------------------
route('GET', '/auth/me', ({ userId }) => {
  const user = db.users.find((u) => u.id === userId)
  const memberships = db.members
    .filter((m) => m.user_id === userId && m.is_active)
    .map((m) => {
      const role = db.roles.find((r) => r.code === m.role_code)!
      return {
        festival: db.festivals.find((f) => f.id === m.festival_id) as Row,
        role_code: m.role_code,
        role_name: role.name,
        permissions: role.permissions.includes('*') ? ALL_PERMS : role.permissions,
      }
    })
    .filter((m) => m.festival)
    .sort((a, b) => Number(b.festival.is_active) - Number(a.festival.is_active) || b.festival.year - a.festival.year)
  return { user, memberships, active_festival_id: memberships.find((m) => m.festival.is_active)?.festival.id ?? memberships[0]?.festival.id ?? null }
}, { festival: false })

route('PATCH', '/auth/profile', ({ userId, body }) => {
  const u = db.users.find((x) => x.id === userId)!
  if (body.full_name !== undefined) need(String(body.full_name).trim().length > 0, 'Name is required')
  if (body.phone) need(/^[0-9+ -]{6,20}$/.test(body.phone), 'Invalid phone number')
  patch('users', 'users', u, { ...(body.full_name !== undefined && { full_name: body.full_name.trim() }), ...(body.phone !== undefined && { phone: body.phone || null }) })
  return u
}, { festival: false })

// notifications: not available in the demo ----------------------------
route('GET', '/push/config', () => ({ enabled: false, public_key: null }), { festival: false })

// dashboard ----------------------------------------------------------
route('GET', '/dashboard', ({ fid }) => {
  const { out } = netByOrigin(fid)
  const cols = db.collections.filter((c) => c.festival_id === fid)
  const exps = db.expenses.filter((e) => e.festival_id === fid)
  const fest = db.festivals.find((f) => f.id === fid)
  // Same window as dashboard_summary (028): the festival's start to today / its last day, stretched to cover every entry.
  const isOpening = (t: (typeof db.transactions)[number]) =>
    t.source_type === 'opening' || (t.source_type === 'reversal' && db.transactions.find((o) => o.id === t.reversal_of)?.source_type === 'opening')
  const txs = db.transactions.filter((t) => t.festival_id === fid && !isOpening(t))
  const baseUntil = fest && fest.end_date < today() ? fest.end_date : today()
  const dates = txs.map((t) => t.transaction_date).sort()
  const until = dates.length && dates[dates.length - 1] > baseUntil ? dates[dates.length - 1] : baseUntil
  const start = fest?.start_date ?? baseUntil
  const since = dates.length && dates[0] < start ? dates[0] : start
  const daily = new Map<string, { date: string; credits_paise: number; debits_paise: number }>()
  for (const t of txs) {
    if (t.transaction_date < since || t.transaction_date > until) continue
    const d = daily.get(t.transaction_date) ?? { date: t.transaction_date, credits_paise: 0, debits_paise: 0 }
    if (t.direction === 'credit') d.credits_paise += t.amount_paise
    else d.debits_paise += t.amount_paise
    daily.set(t.transaction_date, d)
  }
  return {
    totals: {
      ...balanceOf(fid),
      collections_paise: out.collection,
      auctions_paise: out.auction,
      pending_collections_paise: cols.filter((c) => c.status === 'pending').reduce((s, c) => s + c.amount_paise, 0),
      pending_collections_count: cols.filter((c) => c.status === 'pending').length,
      pending_expenses_paise: exps.filter((e) => ['pending', 'approved'].includes(e.status)).reduce((s, e) => s + e.amount_paise, 0),
      pending_expenses_count: exps.filter((e) => ['pending', 'approved'].includes(e.status)).length,
      donor_count: db.donors.filter((d) => d.festival_id === fid).length,
      open_auctions: db.auctions.filter((a) => a.festival_id === fid && a.status === 'open').length,
    },
    daily_from: since,
    daily_until: until,
    daily: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
    expense_by_category: db.categories
      .filter((c) => c.festival_id === fid)
      .map((c) => ({
        category_id: c.id, name: c.name, color: c.color, budget_paise: c.budget_paise,
        amount_paise: exps.filter((e) => e.category_id === c.id && e.status === 'paid').reduce((s, e) => s + e.amount_paise, 0),
      }))
      .sort((a, b) => b.amount_paise - a.amount_paise),
    recent_transactions: db.transactions.filter((t) => t.festival_id === fid).sort(byNewest).slice(0, 8),
  }
})

// donors -------------------------------------------------------------
route('GET', '/donors', ({ fid, q }) => {
  const term = q.get('search')?.trim()
  const area = q.get('area')
  const given = q.get('given')
  const sort = q.get('sort') ?? 'name'
  const byName = (a: Row, b: Row) => a.full_name.localeCompare(b.full_name)
  const sorts: Record<string, (a: Row, b: Row) => number> = {
    name: byName,
    this_year: (a, b) => b.total_paise - a.total_paise || byName(a, b),
    last_year: (a, b) => (b.previous_total_paise ?? -1) - (a.previous_total_paise ?? -1) || byName(a, b),
    recent: (a, b) => String(b.last_collected_on ?? '').localeCompare(String(a.last_collected_on ?? '')) || byName(a, b),
  }
  const rows = db.donors
    .filter((d) => d.festival_id === fid && matchesSearch(parseSearch(term), { text: [d.full_name, d.area, d.email, d.phone], phones: [d.phone] }) && (!area || d.area === area))
    .map(donorSummary)
    .filter((d) => !given || d.has_given === (given === 'yes'))
    .sort(sorts[sort] ?? byName)
  return paginate(rows, q)
})
route('POST', '/donors', ({ fid, body }) => {
  need(can(fid, 'donors.manage') || can(fid, 'collections.create'), 'You cannot add donors', 403)
  need(body.full_name?.trim(), 'Donor name is required')
  if (body.phone) need(/^[0-9+ -]{6,20}$/.test(body.phone), 'Invalid phone number')
  const id = ops.addDonor(fid, { ...body, full_name: body.full_name.trim() })
  return db.donors.find((d) => d.id === id)
})
route('GET', '/donors/:id', ({ fid, params }) => {
  const d = db.donors.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Donor not found')
  const cols = db.collections.filter((c) => c.donor_id === d.id).sort((a, b) => b.collected_on.localeCompare(a.collected_on))
  return { ...donorSummary(d), collections: cols }
})
route('GET', '/donors/:id/history', ({ fid, params }) => {
  db.donors.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Donor not found')
  return donorHistory(params[0])
})
route('PATCH', '/donors/:id', ({ fid, params, body }) => {
  const d = db.donors.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Donor not found')
  if (body.phone && db.donors.some((x) => x.id !== d.id && x.festival_id === fid && x.phone === body.phone)) fail(409, 'conflict', 'A donor with this phone number already exists.')
  return patch('donors', 'donors', d, body)
}, { perm: 'donors.manage' })

// collections --------------------------------------------------------
function collectionDetail(id: string, fid: string) {
  const c = db.collections.find((x) => x.id === id && x.festival_id === fid) ?? fail(404, 'not_found', 'Collection not found')
  const receipt = db.receipts.find((r) => r.source_type === 'collection' && r.source_id === id && !r.cancelled_at)
    ?? db.receipts.find((r) => r.source_type === 'collection' && r.source_id === id) ?? null
  const official = db.donors.find((d) => d.id === c.donor_id)?.official_name?.trim()
  return {
    ...enrichCollection(c),
    receipt: receipt && official ? { ...receipt, donor_name: official } : receipt,
    transactions: db.transactions.filter((t) => t.source_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at)),
    attachments: db.attachments.filter((f) => f.entity_type === 'collection' && f.entity_id === id),
  }
}
route('GET', '/collections', ({ fid, q }) => {
  const term = q.get('search')?.trim()
  const rows = db.collections
    .filter((c) => c.festival_id === fid)
    .filter((c) => !q.get('status') || (q.get('status') === 'cancelled' ? ['rejected', 'reversed'].includes(c.status) : c.status === q.get('status')))
    .filter((c) => !q.get('payment_mode') || c.payment_mode === q.get('payment_mode'))
    .filter((c) => !q.get('donor_id') || c.donor_id === q.get('donor_id'))
    .filter((c) => inRange(c.collected_on, q))
    .map((c) => enrichCollection(c) as Row)
    .filter((c) => matchesSearch(parseSearch(term), { text: [c.donor?.full_name, c.donor?.area, c.reference, c.notes], phones: [c.donor?.phone], amountPaise: c.amount_paise }))
    .sort(byNewest)
  return paginate(rows, q)
})
route('POST', '/collections', ({ fid, body, idem }) => {
  const reference = refFrom('CH', idem)
  const existing = db.collections.find((c) => c.reference === reference)
  if (idem && existing) return collectionDetail(existing.id, fid)
  positiveInt(body.amount_paise)
  need(MODES.includes(body.payment_mode), 'Invalid payment mode')
  let donorId = body.donor_id
  if (donorId) need(db.donors.some((d) => d.id === donorId && d.festival_id === fid), 'Donor does not belong to this festival')
  else if (body.new_donor?.full_name?.trim()) donorId = ops.addDonor(fid, { ...body.new_donor, full_name: body.new_donor.full_name.trim() })
  else fail(422, 'validation_error', 'Choose an existing donor or enter new donor details.')
  const id = ops.addCollection(fid, donorId, body.amount_paise, body.payment_mode, undefined, undefined, {
    reference, payment_reference: body.payment_reference || null, collected_on: body.collected_on || today(), notes: body.notes || null,
  })
  if (body.verify_now) ops.updateCollection(id, 'received')
  return collectionDetail(id, fid)
}, { perm: 'collections.create' })
route('GET', '/collections/receipts', ({ fid, q }) => {
  const term = q.get('search')?.trim()
  return paginate(db.receipts.filter((r) => r.festival_id === fid && matchesSearch(parseSearch(term), { text: [r.donor_name, r.receipt_no], amountPaise: r.amount_paise })).sort((a, b) => b.issued_at.localeCompare(a.issued_at)), q)
})
route('GET', '/collections/receipts/:id', ({ fid, params }) => {
  const r = db.receipts.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Receipt not found')
  const f = db.festivals.find((x) => x.id === fid)!
  return { ...r, festival: { name: f.name, year: f.year, location: f.location } }
})
route('GET', '/collections/:id', ({ fid, params }) => collectionDetail(params[0], fid))
route('PATCH', '/collections/:id', ({ fid, params, body }) => {
  collectionDetail(params[0], fid)
  if (body.status == null && body.amount_paise == null) fail(422, 'validation_error', 'Send a status or an amount to change')
  ops.updateCollection(params[0], body.status ?? null, body.amount_paise ?? null, body.reason ?? null)
  return collectionDetail(params[0], fid)
}, { perm: 'collections.create' })
route('POST', '/collections/:id/verify', ({ fid, params }) => {
  ops.verify(params[0])
  return collectionDetail(params[0], fid)
}, { perm: 'collections.verify' })
route('POST', '/collections/:id/reject', ({ fid, params, body }) => {
  need((body.reason ?? '').trim().length >= 3, 'Please give a reason (at least 3 characters)')
  ops.reject(params[0], body.reason)
  return collectionDetail(params[0], fid)
}, { perm: 'collections.verify' })

// auctions -----------------------------------------------------------
route('GET', '/auctions', ({ fid, q }) =>
  paginate(db.auctions.filter((a) => a.festival_id === fid && (!q.get('status') || a.status === q.get('status')))
    .sort((a, b) => b.auction_date.localeCompare(a.auction_date) || byNewest(a, b)).map((a) => auctionView(a)), q))
route('POST', '/auctions', ({ fid, body, idem }) => {
  const reference = refFrom('AU', idem)
  const existing = db.auctions.find((a) => a.reference === reference)
  if (idem && existing) return auctionView(existing, true)
  need((body.item_name ?? '').trim().length >= 2, 'Item name is required')
  need(Number.isInteger(body.base_price_paise ?? 0) && (body.base_price_paise ?? 0) >= 0, 'Invalid base price')
  const id = ops.addAuction(fid, { ...body, item_name: body.item_name.trim() }, undefined, { reference })
  return auctionView(db.auctions.find((a) => a.id === id)!, true)
}, { perm: 'auctions.manage' })
route('GET', '/auctions/winners', ({ fid }) =>
  db.auctions.filter((a) => a.festival_id === fid && ['closed', 'paid', 'carried_forward'].includes(a.status) && !a.carried_from_auction_id).sort((a, b) => b.auction_date.localeCompare(a.auction_date)).map((a) => auctionView(a)))
const findAuction = (id: string, fid: string) => db.auctions.find((a) => a.id === id && a.festival_id === fid) ?? fail(404, 'not_found', 'Auction not found')
route('GET', '/auctions/:id', ({ fid, params }) => auctionView(findAuction(params[0], fid), true))
route('POST', '/auctions/:id/bids', ({ fid, params, body, idem }) => {
  const a = findAuction(params[0], fid)
  const reference = refFrom('BID', idem)
  if (!(idem && db.bids.some((b) => b.reference === reference))) {
    need((body.bidder_name ?? '').trim(), 'Bidder name is required')
    positiveInt(body.amount_paise, 'Bid')
    if (body.donor_id) need(db.donors.some((d) => d.id === body.donor_id && d.festival_id === fid), 'Donor does not belong to this festival')
    ops.bid(a.id, body.bidder_name.trim(), body.amount_paise, undefined, undefined, { reference, bidder_phone: body.bidder_phone || null, donor_id: body.donor_id || null })
  }
  return auctionView(a, true)
}, { perm: 'auctions.bid' })
route('POST', '/auctions/:id/close', ({ fid, params }) => {
  ops.closeAuction(findAuction(params[0], fid).id)
  return auctionView(findAuction(params[0], fid), true)
}, { perm: 'auctions.manage' })
route('POST', '/auctions/:id/cancel', ({ fid, params }) => {
  ops.cancelAuction(findAuction(params[0], fid).id)
  return auctionView(findAuction(params[0], fid), true)
}, { perm: 'auctions.manage' })
/** Same rules as update_auction(): status and winning amount, with ledger reversals. */
route('PATCH', '/auctions/:id', ({ fid, params, body }) => {
  const a = findAuction(params[0], fid)
  const { status, amount_paise: amount, payment_mode, reason } = body
  if (status == null && amount == null) fail(422, 'validation_error', 'Send a status or an amount to change')
  if (status && !['open', 'closed', 'paid', 'cancelled'].includes(status)) fail(422, 'validation_error', 'Status must be open, closed, paid or cancelled')
  if (amount != null) positiveInt(amount)
  if (a.status === 'carried_forward') fail(400, 'bad_request', 'This laddu pays next year. Use Undo first, then change it.')
  const cur = a.status === 'reversed' ? 'cancelled' : a.status
  const target = status || cur
  let bid = db.bids.find((b) => b.id === a.winning_bid_id)
  let amt = amount ?? bid?.amount_paise
  if (target === cur && amt === bid?.amount_paise) return auctionView(a, true)
  if (cur === 'paid' || target === 'paid') requirePerm(fid, 'collections.verify')
  if (amount != null && target === 'open') fail(400, 'bad_request', 'Close bidding first to set the winning amount.')
  if (['closed', 'paid'].includes(target) && !bid) {
    bid = db.bids.filter((b) => b.auction_id === a.id).sort((x, y) => y.amount_paise - x.amount_paise || x.created_at.localeCompare(y.created_at))[0]
    if (!bid) fail(400, 'bad_request', 'Cannot close an auction with no bids. Cancel it instead.')
    amt = amount ?? bid!.amount_paise
  }
  const note = reason?.trim() || null
  let live = db.transactions.find((t) => t.source_type === 'auction' && t.source_id === a.id && !db.transactions.some((r) => r.reversal_of === t.id))
  if (live && !(target === 'paid' && live.amount_paise === amt)) {
    postLedger(fid, 'debit', live.amount_paise, 'reversal', a.id, `REV:${live.id}`,
      `Reversal: ${note ?? (target === 'paid' ? 'auction amount corrected' : target === 'cancelled' ? 'auction cancelled' : 'auction payment taken back')}`, live.payment_mode, live.id)
    const receipt = db.receipts.find((r) => r.source_type === 'auction' && r.source_id === a.id && !r.cancelled_at)
    if (receipt) patch('receipts', 'receipts', receipt, { cancelled_at: now(), cancel_reason: note ?? (target === 'paid' ? 'Amount corrected' : 'Status changed') })
    live = undefined
  }
  if (bid && amt !== bid.amount_paise) {
    patch('bids', 'auction_bids', bid, { amount_paise: amt })
    if (a.carried_from_auction_id) {
      const principal = Math.min(a.carried_principal_paise ?? amt!, amt!)
      Object.assign(a, { carried_principal_paise: principal, carried_interest_paise: amt! - principal })
    }
  }
  const mode = payment_mode ?? a.payment_mode
  if (target === 'paid' && !MODES.includes(mode)) fail(400, 'bad_request', 'Choose how the winner paid')
  patch('auctions', 'auctions', a, {
    status: target,
    winning_bid_id: target === 'open' ? null : ['closed', 'paid'].includes(target) ? bid!.id : a.winning_bid_id,
    payment_mode: target === 'paid' ? mode : null,
    payment_reference: target === 'paid' ? a.payment_reference : null,
    paid_at: target === 'paid' ? (cur === 'paid' ? a.paid_at : now()) : null,
  })
  if (target === 'paid' && !live) {
    const n = db.transactions.filter((t) => t.source_type === 'auction' && t.source_id === a.id).length + 1
    postLedger(fid, 'credit', amt!, 'auction', a.id, n > 1 ? `AUC:${a.id}:${n}` : `AUC:${a.id}`, `${a.item_name} auction - ${bid!.bidder_name}`, mode)
    issueReceipt(fid, 'auction', a.id, bid!.bidder_name, amt!, mode)
  }
  return auctionView(a, true)
}, { perm: 'auctions.manage' })
route('POST', '/auctions/:id/carry-forward', ({ fid, params, body }) => {
  const a = findAuction(params[0], fid)
  const pct = Number(body.interest_pct)
  need(Number.isFinite(pct) && pct >= 0 && pct <= 100, 'Interest must be between 0 and 100 percent')
  if (a.status !== 'closed' || !a.winning_bid_id) fail(400, 'bad_request', `Only a closed, unpaid auction can be carried forward (current: ${a.status})`)
  patch('auctions', 'auctions', a, { status: 'carried_forward', carry_interest_pct: Math.round(pct * 100) / 100 })
  const next = db.festivals.filter((f) => f.previous_festival_id === fid).sort((x, y) => x.start_date.localeCompare(y.start_date))[0]
  if (next) createCarriedAuction(a.id, next.id)
  return auctionView(a, true)
}, { perm: 'auctions.manage' })
route('POST', '/auctions/:id/carry-forward/undo', ({ fid, params }) => {
  const a = findAuction(params[0], fid)
  if (a.status !== 'carried_forward') fail(400, 'bad_request', 'This auction was not carried forward.')
  const child = db.auctions.find((x) => x.carried_from_auction_id === a.id)
  if (child) {
    if (child.status !== 'closed') fail(400, 'bad_request', `Next year's laddu is already ${child.status}, so this cannot be undone.`)
    patch('auctions', 'auctions', child, { status: 'cancelled' })
  }
  patch('auctions', 'auctions', a, { status: 'closed', carry_interest_pct: null })
  return auctionView(a, true)
}, { perm: 'auctions.manage' })
route('POST', '/auctions/:id/payment', ({ fid, params, body }) => {
  need(MODES.includes(body.payment_mode), 'Invalid payment mode')
  ops.payAuction(findAuction(params[0], fid).id, body.payment_mode, undefined, undefined, body.payment_reference || null)
  return auctionView(findAuction(params[0], fid), true)
}, { perm: 'collections.verify' })

// expenses -----------------------------------------------------------
route('GET', '/expenses', ({ fid, q }) => {
  const term = q.get('search')?.trim()
  return paginate(db.expenses
    .filter((e) => e.festival_id === fid && (!q.get('status') || e.status === q.get('status')) && (!q.get('category_id') || e.category_id === q.get('category_id')))
    .filter((e) => matchesSearch(parseSearch(term), { text: [e.title, e.vendor, e.reference, e.description], amountPaise: e.amount_paise }))
    .sort((a, b) => b.expense_date.localeCompare(a.expense_date) || byNewest(a, b))
    .map((e) => expenseView(e)), q)
})
route('POST', '/expenses', ({ fid, body, idem }) => {
  const reference = refFrom('EX', idem)
  const existing = db.expenses.find((e) => e.reference === reference)
  if (idem && existing) return expenseView(existing, true)
  need((body.title ?? '').trim().length >= 2, 'Title is required')
  positiveInt(body.amount_paise)
  const id = ops.addExpense(fid, { ...body, title: body.title.trim(), vendor: body.vendor?.trim() || null }, undefined, undefined, { reference })
  return expenseView(db.expenses.find((e) => e.id === id)!, true)
}, { perm: 'expenses.create' })
route('GET', '/expenses/categories', ({ fid }) =>
  db.categories.filter((c) => c.festival_id === fid).sort((a, b) => a.name.localeCompare(b.name)).map((c) => {
    const mine = db.expenses.filter((e) => e.category_id === c.id && ['pending', 'approved', 'paid'].includes(e.status))
    return {
      ...c,
      paid_paise: mine.filter((e) => e.status === 'paid').reduce((s, e) => s + e.amount_paise, 0),
      committed_paise: mine.filter((e) => e.status !== 'paid').reduce((s, e) => s + e.amount_paise, 0),
      expense_count: mine.length,
    }
  }))
const canManageCategories = (fid: string) => need(can(fid, 'settings.manage') || can(fid, 'expenses.approve'), 'Only admins or treasurers can manage categories.', 403)
route('POST', '/expenses/categories', ({ fid, body }) => {
  canManageCategories(fid)
  need((body.name ?? '').trim().length >= 2, 'Category name is required')
  need(/^#[0-9a-fA-F]{6}$/.test(body.color ?? '#f97316'), 'Invalid color')
  if (db.categories.some((c) => c.festival_id === fid && c.name.toLowerCase() === body.name.trim().toLowerCase())) fail(409, 'conflict', 'A category with this name already exists.')
  return insert('categories', 'expense_categories', { id: uid(), festival_id: fid, name: body.name.trim(), color: body.color ?? '#f97316', budget_paise: body.budget_paise ?? null, created_at: now() })
})
route('PATCH', '/expenses/categories/:id', ({ fid, params, body }) => {
  canManageCategories(fid)
  const c = db.categories.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Category not found')
  return patch('categories', 'expense_categories', c, body)
})
const findExpense = (id: string, fid: string) => db.expenses.find((e) => e.id === id && e.festival_id === fid) ?? fail(404, 'not_found', 'Expense not found')
route('GET', '/expenses/:id', ({ fid, params }) => expenseView(findExpense(params[0], fid), true))
route('POST', '/expenses/:id/decision', ({ fid, params, body }) => {
  need(['approved', 'rejected'].includes(body.decision), 'Decision must be approved or rejected')
  ops.decide(findExpense(params[0], fid).id, body.decision, body.remarks ?? null)
  return expenseView(findExpense(params[0], fid), true)
}, { perm: 'expenses.approve' })
route('POST', '/expenses/:id/pay', ({ fid, params, body }) => {
  need(MODES.includes(body.payment_mode), 'Invalid payment mode')
  ops.payExpense(findExpense(params[0], fid).id, body.payment_mode, body.payment_reference || null, undefined, undefined, body.paid_on || null)
  return expenseView(findExpense(params[0], fid), true)
}, { perm: 'expenses.pay' })
// Mirrors update_expense / reopen_expense / reverse_expense_payment (016)
route('PATCH', '/expenses/:id', ({ fid, params, body }) => {
  const e = findExpense(params[0], fid)
  if (!can(fid, 'expenses.approve') && e.submitted_by !== actor) fail(403, 'permission_denied', 'You can only edit expenses you submitted')
  if (e.status === 'reversed') fail(400, 'bad_request', 'A reversed expense cannot be edited')
  need(Object.keys(body).length > 0, 'Nothing to change')
  const amount = body.amount_paise ?? e.amount_paise
  if (body.amount_paise != null) positiveInt(body.amount_paise)
  const category = body.category_id ?? e.category_id
  if (!db.categories.some((c) => c.id === category && c.festival_id === fid)) fail(400, 'bad_request', 'Category does not belong to this festival')
  if (body.title != null) need(String(body.title).trim().length >= 2, 'Title is too short')
  if (e.status === 'paid' && amount !== e.amount_paise) fail(400, 'bad_request', 'This bill is already paid. Reverse the payment first to change the amount.')
  const date = body.expense_date ?? e.expense_date
  if (date > today()) fail(422, 'validation_error', 'Bill date cannot be in the future')
  const reapprove = (e.status === 'approved' && (amount !== e.amount_paise || category !== e.category_id)) || e.status === 'rejected'
  patch('expenses', 'expenses', e, {
    title: body.title?.trim() || e.title,
    vendor: 'vendor' in body ? body.vendor?.trim() || null : e.vendor,
    description: 'description' in body ? body.description?.trim() || null : e.description,
    amount_paise: amount, category_id: category, expense_date: date,
    ...(reapprove ? { status: 'pending', approved_by: null, approved_at: null, rejection_reason: null } : {}),
  })
  return expenseView(e, true)
}, { perm: 'expenses.create' })
route('POST', '/expenses/:id/reopen', ({ fid, params }) => {
  const e = findExpense(params[0], fid)
  if (!['approved', 'rejected'].includes(e.status)) fail(400, 'bad_request', `Only approved or rejected expenses can go back to pending (current: ${e.status})`)
  if (!can(fid, 'expenses.approve') && !(e.status === 'rejected' && e.submitted_by === actor)) fail(403, 'permission_denied', 'You do not have permission to do this')
  patch('expenses', 'expenses', e, { status: 'pending', approved_by: null, approved_at: null, rejection_reason: null })
  return expenseView(e, true)
}, { perm: 'expenses.create' })
route('POST', '/expenses/:id/reverse', ({ fid, params, body }) => {
  const e = findExpense(params[0], fid)
  if (e.status !== 'paid') fail(400, 'bad_request', `Only paid expenses can be reversed (current: ${e.status})`)
  need((body.reason ?? '').trim().length >= 3, 'Please give a reason (at least 3 characters)')
  const tx = db.transactions.find((t) => t.source_type === 'expense' && t.source_id === e.id && !db.transactions.some((r) => r.reversal_of === t.id))
    ?? fail(400, 'bad_request', 'No ledger payment found for this expense')
  ops.reverse(tx.id, body.reason)
  return expenseView(e, true)
}, { perm: 'transactions.reverse' })

// transactions -------------------------------------------------------
route('GET', '/transactions', ({ fid, q }) => {
  const term = q.get('search')?.trim()
  return paginate(db.transactions
    .filter((t) => t.festival_id === fid && (!q.get('direction') || t.direction === q.get('direction')) && (!q.get('source_type') || t.source_type === q.get('source_type')))
    .filter((t) => inRange(t.transaction_date, q) && matchesSearch(parseSearch(term), { text: [t.description, t.reference], amountPaise: t.amount_paise }))
    .sort(byNewest).map(txView), q, 25)
})
route('GET', '/transactions/balance', ({ fid }) => balanceOf(fid))
route('GET', '/transactions/:id', ({ fid, params }) => {
  const t = db.transactions.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Transaction not found')
  const original = t.reversal_of ? db.transactions.find((x) => x.id === t.reversal_of) : null
  const kind = (t.source_type === 'reversal' ? original?.source_type : t.source_type) as string
  const table = ({ collection: 'collections', auction: 'auctions', expense: 'expenses' } as Record<string, keyof MockDB>)[kind]
  const source = table ? (db[table] as Row[]).find((x) => x.id === t.source_id) ?? null : null
  return { ...txView(t), original, source, source_kind: table ? kind : undefined }
})
route('POST', '/transactions/:id/reverse', ({ fid, params, body }) => {
  need((body.reason ?? '').trim().length >= 3, 'Please give a reason (at least 3 characters)')
  const t = db.transactions.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Transaction not found')
  return ops.reverse(t.id, body.reason.trim())
}, { perm: 'transactions.reverse' })

// reports ------------------------------------------------------------
function collectionReport(fid: string, q: URLSearchParams) {
  const cols = db.collections.filter((c) => c.festival_id === fid && inRange(c.collected_on, q))
  const received = cols.filter((c) => c.status === 'received')
  const group = <K extends string>(rows: Row[], key: (r: Row) => K) => {
    const m = new Map<K, { count: number; amount_paise: number }>()
    for (const r of rows) {
      const k = key(r)
      const g = m.get(k) ?? { count: 0, amount_paise: 0 }
      g.count++
      g.amount_paise += r.amount_paise
      m.set(k, g)
    }
    return m
  }
  const donorName = (id: string) => db.donors.find((d) => d.id === id)
  return {
    by_status: [...group(cols, (c) => c.status)].map(([status, g]) => ({ status, ...g })),
    by_mode: [...group(received, (c) => c.payment_mode)].map(([payment_mode, g]) => ({ payment_mode, ...g })),
    by_area: [...group(received, (c) => donorName(c.donor_id)?.area ?? 'Unspecified')].map(([area, g]) => ({ area, ...g })).sort((a, b) => b.amount_paise - a.amount_paise),
    top_donors: [...group(received, (c) => c.donor_id)].map(([donor_id, g]) => ({ donor_id, full_name: donorName(donor_id)?.full_name ?? '?', area: donorName(donor_id)?.area ?? null, ...g }))
      .sort((a, b) => b.amount_paise - a.amount_paise).slice(0, 10),
    auctions: db.auctions.filter((a) => a.festival_id === fid && inRange(a.auction_date, q)).map((a) => {
      const w = db.bids.find((b) => b.id === a.winning_bid_id)
      return { auction_id: a.id, item_name: a.item_name, status: a.status, winner: w?.bidder_name ?? null, amount_paise: w?.amount_paise ?? null }
    }),
  }
}
function expenseReport(fid: string, q: URLSearchParams) {
  const exps = db.expenses.filter((e) => e.festival_id === fid && inRange(e.expense_date, q))
  const statusMap = new Map<string, { count: number; amount_paise: number }>()
  const vendorMap = new Map<string, { count: number; amount_paise: number }>()
  for (const e of exps) {
    const s = statusMap.get(e.status) ?? { count: 0, amount_paise: 0 }
    s.count++
    s.amount_paise += e.amount_paise
    statusMap.set(e.status, s)
    if (e.status === 'paid') {
      const v = vendorMap.get(e.vendor ?? 'Unspecified') ?? { count: 0, amount_paise: 0 }
      v.count++
      v.amount_paise += e.amount_paise
      vendorMap.set(e.vendor ?? 'Unspecified', v)
    }
  }
  return {
    by_category: db.categories.filter((c) => c.festival_id === fid).map((c) => {
      const mine = exps.filter((e) => e.category_id === c.id)
      return {
        category_id: c.id, name: c.name, color: c.color, budget_paise: c.budget_paise,
        paid_paise: mine.filter((e) => e.status === 'paid').reduce((s, e) => s + e.amount_paise, 0),
        committed_paise: mine.filter((e) => ['pending', 'approved'].includes(e.status)).reduce((s, e) => s + e.amount_paise, 0),
        count: mine.filter((e) => ['pending', 'approved', 'paid'].includes(e.status)).length,
      }
    }).sort((a, b) => b.paid_paise - a.paid_paise),
    by_status: [...statusMap].map(([status, g]) => ({ status, ...g })),
    top_vendors: [...vendorMap].map(([vendor, g]) => ({ vendor, ...g })).sort((a, b) => b.amount_paise - a.amount_paise).slice(0, 10),
  }
}
function balanceSheet(fid: string) {
  const { out, expenseNet } = netByOrigin(fid)
  return {
    opening_paise: out.opening, collections_paise: out.collection, auctions_paise: out.auction, expenses_paise: out.expense,
    ...balanceOf(fid),
    expense_lines: Object.entries(expenseNet).filter(([, v]) => v !== 0).map(([cid, amount_paise]) => {
      const c = db.categories.find((x) => x.id === cid)!
      return { category: c.name, color: c.color, amount_paise }
    }).sort((a, b) => b.amount_paise - a.amount_paise),
  }
}
route('GET', '/reports/collections', ({ fid, q }) => collectionReport(fid, q))
route('GET', '/reports/expenses', ({ fid, q }) => expenseReport(fid, q))
route('GET', '/reports/balance-sheet', ({ fid }) => balanceSheet(fid))
route('GET', '/reports/comparison', ({ fid }) => festivalComparison(fid))
route('GET', '/reports/summary', ({ fid, q }) => ({ balance_sheet: balanceSheet(fid), collections: collectionReport(fid, q), expenses: expenseReport(fid, q) }))

// members ------------------------------------------------------------
const memberView = (m: Row) => {
  const u = db.users.find((x) => x.id === m.user_id)
  const r = db.roles.find((x) => x.code === m.role_code)
  return { ...m, user: u ?? null, role: r ? { code: r.code, name: r.name } : null }
}
route('GET', '/members', ({ fid }) => db.members.filter((m) => m.festival_id === fid).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(memberView))
route('POST', '/members', ({ fid, body }) => {
  const email = String(body.email ?? '').trim().toLowerCase()
  need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email address')
  need((body.full_name ?? '').trim(), 'Name is required')
  need(['admin', 'treasurer', 'member'].includes(body.role_code), 'Invalid role')
  let u = db.users.find((x) => x.email === email)
  if (!u) u = insert('users', 'users', { id: uid(), email, full_name: body.full_name.trim(), phone: null, avatar_url: null, created_at: now() })
  if (db.members.some((m) => m.festival_id === fid && m.user_id === u!.id)) fail(409, 'conflict', 'This person is already a committee member.')
  return memberView(insert('members', 'festival_members', { id: uid(), festival_id: fid, user_id: u.id, role_code: body.role_code, is_active: true, created_at: now() }))
}, { perm: 'members.manage' })
route('POST', '/members/:id/resend-invite', ({ fid, params }) => {
  const m = db.members.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Member not found')
  return { sent: 'invite', email: db.users.find((u) => u.id === m.user_id)?.email }
}, { perm: 'members.manage' })
route('POST', '/members/:id/send-password-reset', ({ fid, params }) => {
  const m = db.members.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Member not found')
  return { sent: 'reset', email: db.users.find((u) => u.id === m.user_id)?.email }
}, { perm: 'members.manage' })
route('GET', '/members/roles', () => ({ roles: db.roles, permissions: ALL_PERMS }), { festival: false })
route('PATCH', '/members/roles/:code', ({ params, body }) => {
  need(['treasurer', 'member'].includes(params[0]), 'Only treasurer and member roles can be edited')
  need(Array.isArray(body.permissions) && body.permissions.every((p: string) => ALL_PERMS.includes(p)), 'Unknown permissions')
  const r = db.roles.find((x) => x.code === params[0])!
  return patch('roles', 'roles', r, { permissions: [...new Set<string>(body.permissions)].sort() })
}, { perm: 'settings.manage' })
route('PATCH', '/members/:id', ({ fid, params, body, userId }) => {
  const m = db.members.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Member not found')
  if (m.user_id === userId) fail(403, 'permission_denied', 'You cannot change your own role or status.')
  if (body.role_code) need(['admin', 'treasurer', 'member'].includes(body.role_code), 'Invalid role')
  patch('members', 'festival_members', m, { ...(body.role_code && { role_code: body.role_code }), ...(typeof body.is_active === 'boolean' && { is_active: body.is_active }) })
  return memberView(m)
}, { perm: 'members.manage' })

// uploads ------------------------------------------------------------
route('POST', '/uploads', ({ fid, body }) => {
  const { file_name, mime_type, size_bytes, data_url, entity_type, entity_id } = body
  need(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'].includes(mime_type), 'Only JPG, PNG, WEBP, HEIC images or PDF files are allowed.')
  need(size_bytes > 0 && size_bytes <= 10 * 1024 * 1024, 'File is too large (max 10 MB).')
  return insert('attachments', 'file_attachments', {
    id: uid(), festival_id: fid, entity_type, entity_id, drive_file_id: `demo-${uid()}`, file_name, mime_type, size_bytes,
    web_view_link: data_url ?? null, thumbnail_link: mime_type.startsWith('image/') ? data_url ?? null : null, uploaded_by: actor, created_at: now(),
  })
})

route('DELETE', '/uploads/:id', ({ fid, params }) => {
  const i = db.attachments.findIndex((a) => a.id === params[0] && a.festival_id === fid)
  if (i < 0) fail(404, 'not_found', 'File not found')
  const row = db.attachments[i]
  if (row.uploaded_by !== actor && !can(fid, 'settings.manage')) fail(403, 'permission_denied', 'Only the person who uploaded this file, or an admin, can delete it.')
  db.attachments.splice(i, 1)
  audit('file_attachments', row, null)
  return null
})

// settings -----------------------------------------------------------
route('GET', '/settings/festivals', ({ userId }) =>
  db.festivals.filter((f) => db.members.some((m) => m.festival_id === f.id && m.user_id === userId && m.is_active)).sort((a, b) => b.year - a.year), { festival: false })
route('POST', '/settings/festivals', ({ body }) => {
  need((body.name ?? '').trim().length >= 2, 'Festival name is required')
  need(body.start_date && body.end_date && body.end_date >= body.start_date, 'End date must be on or after the start date')
  const id = ops.createFestival({ ...body, opening_balance_paise: body.opening_balance_paise ?? 0 })
  return db.festivals.find((f) => f.id === id)
}, { festival: false })
route('PATCH', '/settings/festival', ({ fid, body }) => {
  const f = db.festivals.find((x) => x.id === fid)!
  const next = { ...f, ...body }
  need(next.end_date >= next.start_date, 'End date must be on or after the start date')
  return patch('festivals', 'festivals', f, body)
}, { perm: 'settings.manage' })
route('POST', '/settings/festival/activate', ({ fid }) => {
  db.festivals.forEach((f) => f.id !== fid && f.is_active && patch('festivals', 'festivals', f, { is_active: false }))
  return patch('festivals', 'festivals', db.festivals.find((x) => x.id === fid)!, { is_active: true })
}, { perm: 'settings.manage' })
route('POST', '/settings/festival/next', ({ fid, body }) => {
  need((body.name ?? '').trim().length >= 2, 'Festival name is required')
  need(body.start_date && body.end_date && body.end_date >= body.start_date, 'End date must be on or after the start date')
  const id = ops.startNext(fid, body)
  return db.festivals.find((f) => f.id === id)
}, { perm: 'settings.manage' })
route('POST', '/settings/festival/unlink-previous', ({ fid }) => {
  const cur = db.festivals.find((f) => f.id === fid)!
  const prev = cur.previous_festival_id ?? fail(400, 'bad_request', `${cur.name} is not linked to a previous year.`)
  const later = new Set([fid])
  for (let grew = true; grew; ) {
    grew = false
    for (const f of db.festivals) if (f.previous_festival_id && later.has(f.previous_festival_id) && !later.has(f.id)) { later.add(f.id); grew = true }
  }
  db.festivals.filter((f) => later.has(f.id)).forEach((f) => (f.series_id = fid))
  const prevDonors = new Set(db.donors.filter((d) => d.festival_id === prev).map((d) => d.id))
  db.donors.filter((d) => d.festival_id === fid && prevDonors.has(d.previous_donor_id)).forEach((d) => (d.previous_donor_id = null))
  return patch('festivals', 'festivals', cur, { previous_festival_id: null })
}, { perm: 'settings.manage' })
route('POST', '/settings/festival/link-previous', ({ fid, body }) => {
  const cur = db.festivals.find((f) => f.id === fid)!
  const prev = db.festivals.find((f) => f.id === body.previous_festival_id) ?? fail(404, 'not_found', 'Festival not found')
  need(can(prev.id, 'settings.manage'), 'Permission denied: settings.manage', 403)
  if (prev.start_date >= cur.start_date) fail(400, 'bad_request', 'The previous festival must start before this one.')
  const oldSeries = cur.series_id ?? cur.id
  db.festivals.filter((f) => (f.series_id ?? f.id) === oldSeries).forEach((f) => (f.series_id = prev.series_id ?? prev.id))
  const prevDonors = db.donors.filter((d) => d.festival_id === prev.id)
  for (const d of db.donors.filter((x) => x.festival_id === fid && !x.previous_donor_id)) {
    const match = prevDonors.find((p) => (d.phone ? p.phone === d.phone : !p.phone && p.full_name.trim().toLowerCase() === d.full_name.trim().toLowerCase()))
    if (match) d.previous_donor_id = match.id
  }
  const linked = patch('festivals', 'festivals', cur, { previous_festival_id: prev.id })
  bringCarriedAuctions(fid, prev.id)
  return linked
}, { perm: 'settings.manage' })
route('POST', '/settings/festival/previous', ({ fid, body }) => {
  need((body.name ?? '').trim().length >= 2, 'Festival name is required')
  need(body.start_date && body.end_date && body.end_date >= body.start_date, 'End date must be on or after the start date')
  const id = ops.addPrevious(fid, body)
  return db.festivals.find((f) => f.id === id)
}, { perm: 'settings.manage' })
route('POST', '/settings/festival/carry-forward', ({ fid }) => {
  const cur = db.festivals.find((f) => f.id === fid)!
  if (!cur.previous_festival_id) fail(400, 'bad_request', 'Link the previous year first.')
  if (liveOpening(fid)) fail(400, 'bad_request', 'This festival already has an opening balance.')
  const prev = db.festivals.find((f) => f.id === cur.previous_festival_id)!
  const amount = Math.max(0, balanceOf(prev.id).balance_paise)
  if (!amount) fail(400, 'bad_request', `${prev.name} closed with no balance to carry forward.`)
  const n = db.transactions.filter((t) => t.festival_id === fid && t.source_type === 'opening').length
  postLedger(fid, 'credit', amount, 'opening', fid, n ? `OPEN:${fid}:${n + 1}` : `OPEN:${fid}`, `Closing balance carried forward from ${prev.name}`, null)
  return { carried_paise: amount }
}, { perm: 'settings.manage' })
function liveOpening(fid: string) {
  return db.transactions.find((t) => t.festival_id === fid && t.source_type === 'opening' && !db.transactions.some((r) => r.reversal_of === t.id))
}
route('POST', '/settings/festival/opening-balance', ({ fid, body }) => {
  const amount = body.amount_paise
  need(Number.isInteger(amount) && amount >= 0 && amount <= 100_000_000_000, 'Opening balance must be between ₹0 and ₹100 crore.')
  const t = liveOpening(fid)
  if ((t?.amount_paise ?? 0) === amount) return { opening_paise: amount }
  if (t) postLedger(fid, 'debit', t.amount_paise, 'reversal', fid, `REV:${t.id}`, 'Reversal: opening balance changed in Settings', null, t.id)
  if (amount > 0) {
    const n = db.transactions.filter((x) => x.festival_id === fid && x.source_type === 'opening').length
    postLedger(fid, 'credit', amount, 'opening', fid, `OPEN:${fid}${n ? ':' + (n + 1) : ''}`, 'Opening balance', null)
  }
  return { opening_paise: amount }
}, { perm: 'settings.manage' })
route('POST', '/settings/festival/carry-forward/remove', ({ fid }) => {
  const t = liveOpening(fid)
  if (!t) fail(400, 'bad_request', 'This festival has no opening balance to remove.')
  postLedger(fid, 'debit', t!.amount_paise, 'reversal', fid, `REV:${t!.id}`, "Reversal: previous year's balance not carried forward", null, t!.id)
  return { removed_paise: t!.amount_paise }
}, { perm: 'settings.manage' })

// events & sponsors ----------------------------------------------------
const EVENT_KINDS = ['pooja', 'procession', 'auction', 'meeting', 'immersion', 'cultural', 'collection', 'other']
function checkEvent(body: Row, partial = false) {
  if (!partial || body.title !== undefined) need(String(body.title ?? '').trim().length >= 2, 'Title is required')
  if (!partial || body.event_date !== undefined) need(/^\d{4}-\d{2}-\d{2}$/.test(body.event_date ?? ''), 'Choose a date')
  if (body.kind !== undefined) need(EVENT_KINDS.includes(body.kind), 'Invalid event type')
  if (body.remind_days_before !== undefined) need(Number.isInteger(body.remind_days_before) && body.remind_days_before >= 0 && body.remind_days_before <= 60, 'Reminder must be 0–60 days before')
  if (body.status !== undefined) need(['scheduled', 'done', 'cancelled'].includes(body.status), 'Invalid status')
}
route('GET', '/events', ({ fid, q }) => {
  const scope = q.get('scope') ?? 'all'
  const t = today()
  const rows = db.events.filter((e) => e.festival_id === fid)
  const asc = (a: Row, b: Row) => a.event_date.localeCompare(b.event_date) || String(a.start_time ?? '').localeCompare(String(b.start_time ?? ''))
  if (scope === 'upcoming') return rows.filter((e) => e.event_date >= t && e.status === 'scheduled').sort(asc)
  if (scope === 'past') return rows.filter((e) => e.event_date < t || e.status !== 'scheduled').sort((a, b) => -asc(a, b))
  return rows.sort(asc)
})
route('POST', '/events', ({ fid, body }) => {
  checkEvent(body)
  const id = ops.addEvent(fid, { ...body, title: body.title.trim(), start_time: body.start_time ? String(body.start_time).slice(0, 5) + ':00' : null, status: 'scheduled' })
  return db.events.find((e) => e.id === id)
}, { perm: 'settings.manage' })
route('PATCH', '/events/:id', ({ fid, params, body }) => {
  const e = db.events.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Event not found')
  checkEvent(body, true)
  const changes = { ...body, ...(body.start_time !== undefined && { start_time: body.start_time ? String(body.start_time).slice(0, 5) + ':00' : null }) }
  return patch('events', 'festival_events', e, changes)
}, { perm: 'settings.manage' })
const sponsorView = (sp: Row) => {
  const d = sp.donor_id ? db.donors.find((x) => x.id === sp.donor_id) : null
  return { ...sp, donor: d ? { id: d.id, full_name: d.full_name, phone: d.phone, area: d.area } : null }
}
function checkSponsor(body: Row, partial = false) {
  if (!partial || body.sponsor_name !== undefined) need(String(body.sponsor_name ?? '').trim(), 'Sponsor name is required')
  if (!partial || body.item !== undefined) need(String(body.item ?? '').trim().length >= 2, 'What are they sponsoring?')
  if (body.kind !== undefined) need(['cash', 'in_kind'].includes(body.kind), 'Invalid kind')
  if (body.status !== undefined) need(['pledged', 'fulfilled', 'cancelled'].includes(body.status), 'Invalid status')
  if (body.value_paise != null) need(Number.isInteger(body.value_paise) && body.value_paise >= 0, 'Value must be a whole number of paise')
  if (body.sponsor_phone) need(/^[0-9+ -]{6,20}$/.test(body.sponsor_phone), 'Invalid phone number')
}
route('GET', '/sponsors', ({ fid, q }) =>
  db.sponsors
    .filter((x) => x.festival_id === fid && (!q.get('status') || x.status === q.get('status')))
    .sort((a, b) => (b.value_paise ?? -1) - (a.value_paise ?? -1) || a.created_at.localeCompare(b.created_at))
    .map(sponsorView))
route('POST', '/sponsors', ({ fid, body }) => {
  checkSponsor(body)
  const id = ops.addSponsor(fid, { ...body, sponsor_name: body.sponsor_name.trim(), item: body.item.trim() })
  return sponsorView(db.sponsors.find((x) => x.id === id)!)
}, { perm: 'donors.manage' })
route('PATCH', '/sponsors/:id', ({ fid, params, body }) => {
  const sp = db.sponsors.find((x) => x.id === params[0] && x.festival_id === fid) ?? fail(404, 'not_found', 'Sponsor not found')
  checkSponsor(body, true)
  if (body.donor_id) need(db.donors.some((d) => d.id === body.donor_id && d.festival_id === fid), 'Donor does not belong to this festival')
  return sponsorView(patch('sponsors', 'sponsorships', sp, body))
}, { perm: 'donors.manage' })

route('GET', '/audit-logs', ({ fid, q }) => {
  const rows = db.audit
    .filter((a) => a.festival_id === fid && (!q.get('table_name') || a.table_name === q.get('table_name')) && (!q.get('action') || a.action === q.get('action')) && (!q.get('record_id') || a.record_id === q.get('record_id')))
    .slice()
    .reverse()
    .map((a) => ({ ...a, actor: a.actor_id ? (() => { const u = db.users.find((x) => x.id === a.actor_id); return u ? { id: u.id, full_name: u.full_name, email: u.email } : null })() : null }))
  return paginate(rows, q, 30)
}, { perm: 'audit.view' })

// bulk: one request, each row through its single-row route (like the API) --------
function bulkEach(ctx: Ctx, ids: unknown, each: (id: string) => [string, string, any]) {
  need(Array.isArray(ids) && ids.length > 0 && ids.length <= 200, 'Send between 1 and 200 ids')
  need(new Set(ids as string[]).size === (ids as string[]).length, 'The same row is listed twice')
  const done: string[] = []
  const failed: { id: string; error: string }[] = []
  for (const id of ids as string[]) {
    const [method, path, body] = each(id)
    const r = routes.find((x) => x.method === method && x.pattern.test(path))!
    const snapshot = JSON.stringify(db)
    try {
      if (r.perm && !(ctx.perms.includes('*') || ctx.perms.includes(r.perm))) fail(403, 'permission_denied', `Your role cannot perform: ${r.perm}`)
      r.handler({ ...ctx, body, params: path.match(r.pattern)!.slice(1) })
      done.push(id)
    } catch (e) {
      db = JSON.parse(snapshot)
      failed.push({ id, error: e instanceof ApiFail ? e.message : 'Could not be changed' })
    }
  }
  return { done, failed }
}
route('POST', '/collections/bulk-status', (ctx) =>
  bulkEach(ctx, ctx.body.ids, (id) => ['PATCH', `/collections/${id}`, { status: ctx.body.status, reason: ctx.body.reason }]),
{ perm: 'collections.create' })
route('POST', '/expenses/bulk', (ctx) => {
  const b = ctx.body
  const today = new Date().toISOString().slice(0, 10)
  return bulkEach(ctx, b.ids, (id) => {
    switch (b.action) {
      case 'approve': return ['POST', `/expenses/${id}/decision`, { decision: 'approved', remarks: 'Approved' }]
      case 'pending': return ['POST', `/expenses/${id}/reopen`, {}]
      case 'reverse': return ['POST', `/expenses/${id}/reverse`, { reason: b.reason }]
      case 'reject': {
        const e = findExpense(id, ctx.fid)
        if (e.status === 'approved') patch('expenses', 'expenses', e, { status: 'pending', approved_by: null, approved_at: null, rejection_reason: null })
        return ['POST', `/expenses/${id}/decision`, { decision: 'rejected', remarks: b.reason }]
      }
      default: {
        const e = findExpense(id, ctx.fid)
        const own = String(e.expense_date ?? '').slice(0, 10)
        const paidOn = b.own_date ? (own && own < today ? own : today) : b.paid_on ?? null
        return ['POST', `/expenses/${id}/pay`, { payment_mode: b.payment_mode, payment_reference: b.payment_reference, paid_on: paidOn }]
      }
    }
  })
})

// ------------------------------------------------------------------ axios adapter
function handle(method: string, url: string, headers: Record<string, string>, body: any) {
  const [path, query = ''] = url.replace(/^.*\/api\/v1/, '').split('?')
  const q = new URLSearchParams(query)
  const userId = db.currentUserId ?? fail(401, 'unauthenticated', 'Your session has ended. Please sign in again.')
  for (const r of routes) {
    if (r.method !== method) continue
    const m = path.match(r.pattern)
    if (!m) continue
    let fid = ''
    let perms: string[] = []
    if (r.festival) {
      fid = headers['x-festival-id'] ?? q.get('festival_id') ?? fail(400, 'festival_required', 'Select a festival first.')
      perms = permsOf(userId, fid) ?? fail(403, 'permission_denied', 'You are not a member of this festival.')
      if (r.perm && !(perms.includes('*') || perms.includes(r.perm))) {
        const role = db.members.find((x) => x.festival_id === fid && x.user_id === userId)?.role_code
        fail(403, 'permission_denied', `Your role (${role}) cannot perform: ${r.perm}`)
      }
    }
    actor = userId
    clock = null
    // Work on a copy so a failed operation leaves no partial changes (like a DB transaction).
    const snapshot = JSON.stringify(db)
    try {
      const result = r.handler({ fid, perms, userId, q, body, idem: headers['idempotency-key'] ?? null, params: m.slice(1) })
      if (method !== 'GET') save()
      return structuredClone(result)
    } catch (e) {
      db = JSON.parse(snapshot)
      throw e
    } finally {
      actor = null
    }
  }
  return fail(404, 'not_found', `No route for ${method} ${path}`)
}

// imports ------------------------------------------------------------
// Mirrors import_service.py (reading cells) + import_records (017).
const MODE_WORDS: Record<string, string> = {
  cash: 'cash', hand: 'cash', upi: 'upi', phonepe: 'upi', 'phone pe': 'upi', gpay: 'upi', 'g pay': 'upi', 'google pay': 'upi',
  paytm: 'upi', online: 'upi', bank: 'bank_transfer', 'bank transfer': 'bank_transfer', transfer: 'bank_transfer', neft: 'bank_transfer',
  imps: 'bank_transfer', rtgs: 'bank_transfer', cheque: 'cheque', check: 'cheque', chq: 'cheque',
}
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const cellText = (v: unknown) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null)
function cellAmount(v: unknown): number {
  const t = cellText(v)
  if (!t) throw new Error('Amount is missing')
  const n = Number(t.replace(/₹|rs\.?|inr|\/-|rupees?/gi, '').replace(/[, ]/g, '').replace(/\.$/, ''))
  if (!Number.isFinite(n)) throw new Error(`Amount '${t}' is not a number`)
  const paise = Math.round(n * 100)
  if (paise <= 0) throw new Error('Amount must be more than zero')
  return paise
}
function cellDate(v: unknown): string | null {
  const t = cellText(v)?.split('T')[0]
  if (!t) return null
  let y = 0, m = 0, d = 0, r: RegExpMatchArray | null
  if ((r = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) [y, m, d] = [+r[1], +r[2], +r[3]]
  else if ((r = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/))) [d, m, y] = [+r[1], +r[2], +r[3] < 100 ? +r[3] + 2000 : +r[3]]
  else if ((r = t.match(/^(\d{1,2})[- ]([A-Za-z]{3})[A-Za-z]*,?[- ](\d{4})$/)) && MONTHS.includes(r[2].toLowerCase()))
    [d, m, y] = [+r[1], MONTHS.indexOf(r[2].toLowerCase()) + 1, +r[3]]
  else throw new Error(`Date '${t}' is not understood: use DD-MM-YYYY`)
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  if (new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) !== iso) throw new Error(`Date '${t}' is not a real date`)
  return iso
}
function cellYear(v: unknown): number | null {
  if (v == null || v === '') return null
  const r = String(v).match(/(19|20)\d{2}/)
  if (!r) throw new Error(`Year '${v}' is not a year`)
  return +r[0]
}
function cellMode(v: unknown): string | null {
  const t = cellText(v)
  if (!t) return null
  const k = t.toLowerCase().replace(/-/g, ' ')
  const hit = MODE_WORDS[k] ?? Object.entries(MODE_WORDS).find(([w]) => w.length > 2 && k.includes(w))?.[1]
  if (!hit) throw new Error(`Payment mode '${t}' is not understood: use Cash, UPI, Bank transfer or Cheque`)
  return hit
}
function cellPhone(v: unknown): [string | null, string | null] {
  const t = cellText(typeof v === 'number' ? String(Math.trunc(v)) : v)
  if (!t) return [null, null]
  let digits = t.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1)
  return digits.length >= 6 && digits.length <= 15 ? [digits, null] : [null, `Phone '${t}' ignored: not a valid number`]
}
const last10 = (p: string | null) => (p ? p.replace(/\D/g, '').slice(-10) : null)
function findDonor(fid: string | null | undefined, name: string, phone: string | null) {
  if (!fid) return undefined
  const list = db.donors.filter((d) => d.festival_id === fid).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
  return (phone ? list.find((d) => d.phone && last10(d.phone) === last10(phone)) : undefined) ??
    list.find((d) => d.full_name.trim().toLowerCase() === name.trim().toLowerCase() && (!phone || !d.phone))
}
function festivalForYear(cur: Row, year: number, created: Row[]) {
  const series = cur.series_id ?? cur.id
  const found = db.festivals.filter((f) => (f.series_id ?? f.id) === series && f.year === year).sort((a, b) => a.start_date.localeCompare(b.start_date))[0]
  if (found) return found
  const shift = (d: string | null) => (d ? `${year}${d.slice(4)}` : null)
  const name = /\b(19|20)\d{2}\b/.test(cur.name) ? cur.name.replace(/\b(19|20)\d{2}\b/, String(year)) : `${cur.name} ${year}`
  const id = ops.createFestival({ name, year, start_date: shift(cur.start_date), end_date: shift(cur.end_date), festival_date: shift(cur.festival_date),
    location: cur.location, opening_balance_paise: 0, make_active: false })
  const f = db.festivals.find((x) => x.id === id)!
  const inSeries = db.festivals.filter((x) => (x.series_id ?? x.id) === series && x.id !== id)
  const prev = inSeries.filter((x) => x.year < year).sort((a, b) => b.year - a.year)[0]
  const next = inSeries.filter((x) => x.year > year).sort((a, b) => a.year - b.year)[0]
  f.series_id = series
  f.previous_festival_id = prev?.id ?? null
  if (next) next.previous_festival_id = id
  for (const m of db.members.filter((x) => x.festival_id === cur.id && x.is_active && x.user_id !== actor))
    insert('members', 'festival_members', { id: uid(), festival_id: id, user_id: m.user_id, role_code: m.role_code, is_active: true, created_at: now() })
  created.push({ year, name })
  return f
}
function importRows(fid: string, kind: 'chandha' | 'expense', rows: Row[]) {
  need(['chandha', 'expense'].includes(kind), 'Import type must be chandha or expense')
  need(Array.isArray(rows) && rows.length > 0 && rows.length <= 2000, 'Send 1 to 2000 rows')
  const cur = db.festivals.find((f) => f.id === fid)!
  const todayIso = today()
  const maxYear = Math.max(+todayIso.slice(0, 4), cur.year)
  const created: Row[] = []
  const seen = new Map<string, number>()
  const out: Row[] = []
  for (const raw of rows) {
    const line = raw.line
    try {
      const amount = cellAmount(raw.amount)
      const date = cellDate(raw.date)
      if (date && date > todayIso) throw new Error(`Date ${date.split('-').reverse().join('-')} is in the future`)
      const year = cellYear(raw.year) ?? (date ? +date.slice(0, 4) : cur.year)
      if (year < 2000 || year > maxYear) throw new Error(`Year ${year} is not valid (must be ${maxYear} or earlier)`)
      const mode = cellMode(raw.payment_mode)
      const notes = cellText(raw.notes)
      const name = kind === 'chandha' ? cellText(raw.name) : cellText(raw.title) ?? cellText(raw.name)
      if (!name || (kind === 'expense' && name.length < 2)) throw new Error(kind === 'chandha' ? 'Donor name is missing' : 'Bill title is missing')
      const before = created.length
      const f = festivalForYear(cur, year, created)
      const festivalNew = created.length > before || created.some((c) => c.year === year)
      const on = date ?? [f.festival_date ?? f.start_date, todayIso].sort()[0]
      if (kind === 'chandha') {
        const [phone, warning] = cellPhone(raw.phone)
        const key = `${f.id}|${last10(phone) ?? name.toLowerCase()}|${amount}|${date ?? '-'}`
        const occ = (seen.get(key) ?? 0) + 1
        seen.set(key, occ)
        const reference = refFrom('CH-I', `${key}|${occ}`)
        if (db.collections.some((c) => c.reference === reference)) {
          out.push({ line, status: 'duplicate', year, festival: f.name, name, amount_paise: amount, message: 'Already imported earlier' })
          continue
        }
        let donor = findDonor(f.id, name, phone)
        const isNew = !donor
        const matchedBy = donor ? (phone && donor.phone && last10(donor.phone) === last10(phone) ? 'phone' : 'name') : null
        const savedAs: string = donor?.full_name ?? name
        let linked = false
        if (!donor) {
          const prev = findDonor(f.previous_festival_id, name, phone)
          const donorId = ops.addDonor(f.id, { full_name: name, phone, area: cellText(raw.area), previous_donor_id: prev?.id ?? null })
          donor = db.donors.find((d) => d.id === donorId)!
          const nextF = db.festivals.find((x) => x.previous_festival_id === f.id)
          const nextD = findDonor(nextF?.id, name, phone)
          if (nextD && !nextD.previous_donor_id) nextD.previous_donor_id = donor.id
          linked = !!prev
        } else if (!donor.phone && phone) donor.phone = phone
        const id = ops.addCollection(f.id, donor.id, amount, mode ?? 'cash', undefined, undefined, { reference, collected_on: on, notes: notes ?? 'Imported from file' })
        const c = db.collections.find((x) => x.id === id)!
        Object.assign(c, { status: 'received', verified_by: actor, verified_at: now() })
        const tx = postLedger(f.id, 'credit', amount, 'collection', id, `COL:${id}`, `Chandha from ${savedAs}`, c.payment_mode)
        tx.transaction_date = on
        issueReceipt(f.id, 'collection', id, savedAs, amount, c.payment_mode)
        out.push({ line, status: 'ok', year, festival: f.name, festival_new: festivalNew, name, phone, donor: isNew ? 'new' : 'existing',
          matched_by: matchedBy, saved_as: savedAs !== name ? savedAs : null, linked_previous: isNew && linked, amount_paise: amount, date: on, reference, id,
          message: [occ > 1 ? 'Same donor, amount and date as an earlier row: check it is not typed twice' : null, warning].filter(Boolean).join('; ') || null })
      } else {
        const vendor = cellText(raw.vendor)
        const key = `${f.id}|${name.toLowerCase()}|${amount}|${date ?? '-'}|${(vendor ?? '').toLowerCase()}`
        const occ = (seen.get(key) ?? 0) + 1
        seen.set(key, occ)
        const reference = refFrom('EX-I', `${key}|${occ}`)
        if (db.expenses.some((e) => e.reference === reference)) {
          out.push({ line, status: 'duplicate', year, festival: f.name, name, amount_paise: amount, message: 'Already imported earlier' })
          continue
        }
        const wanted = cellText(raw.category)
        const cats = db.categories.filter((c) => c.festival_id === f.id)
        let cat = wanted ? cats.find((c) => c.name.toLowerCase() === wanted.toLowerCase()) : cats.find((c) => c.name === 'Miscellaneous') ?? cats[0]
        let catNew = false
        if (!cat) {
          const n = wanted ?? 'Miscellaneous'
          if (n.length < 2 || n.length > 60) throw new Error('Category name must be 2 to 60 letters')
          cat = { id: uid(), festival_id: f.id, name: n, color: '#64748b', budget_paise: null, created_at: now() }
          db.categories.push(cat)
          catNew = true
        }
        const id = ops.addExpense(f.id, { category_id: cat.id, title: name.slice(0, 160), vendor, description: notes ?? 'Imported from file', amount_paise: amount, date: on },
          undefined, undefined, { reference })
        if (mode) db.expenses.find((e) => e.id === id)!.payment_mode = mode
        out.push({ line, status: 'ok', year, festival: f.name, festival_new: festivalNew, name, category: cat.name, category_new: catNew,
          amount_paise: amount, date: on, reference, id, message: occ > 1 ? 'Same bill, amount and date as an earlier row: check it is not typed twice' : null })
      }
    } catch (e) {
      if (e instanceof ApiFail && e.status === 403) throw e
      out.push({ line, status: 'error', message: (e as Error).message, name: cellText(raw.name) ?? cellText(raw.title) })
    }
  }
  out.sort((a, b) => a.line - b.line)
  const ok = out.filter((r) => r.status === 'ok')
  const years: Record<string, { count: number; amount_paise: number }> = {}
  for (const r of ok) {
    const y = (years[r.year] ??= { count: 0, amount_paise: 0 })
    y.count += 1
    y.amount_paise += r.amount_paise
  }
  const summary: Row = {
    total: out.length, ok: ok.length, duplicate: out.filter((r) => r.status === 'duplicate').length, error: out.filter((r) => r.status === 'error').length,
    amount_paise: ok.reduce((s, r) => s + r.amount_paise, 0), years,
  }
  if (kind === 'chandha') {
    summary.donors_new = new Set(ok.filter((r) => r.donor === 'new').map((r) => `${r.year}|${r.phone ?? r.name.toLowerCase()}`)).size
    summary.donors_existing = ok.filter((r) => r.donor === 'existing').length
  } else summary.categories_new = [...new Set(ok.filter((r) => r.category_new).map((r) => r.category))].sort()
  return { kind, rows: out, festivals_created: created, summary }
}
route('POST', '/imports/preview', ({ fid, body }) => {
  const snapshot = JSON.stringify(db)
  try {
    const result = importRows(fid, body.kind, body.rows)
    result.rows.forEach((r) => delete r.id)
    return { ...result, dry_run: true }
  } finally {
    db = JSON.parse(snapshot) // preview: nothing is kept
  }
}, { perm: 'settings.manage' })
route('POST', '/imports', ({ fid, body }) => ({ ...importRows(fid, body.kind, body.rows), dry_run: false }), { perm: 'settings.manage' })

async function readBody(data: unknown): Promise<any> {
  if (data instanceof FormData) {
    const file = data.get('file') as File | null
    const out: Row = { entity_type: data.get('entity_type'), entity_id: data.get('entity_id') }
    if (file) {
      out.file_name = file.name
      out.mime_type = file.type
      out.size_bytes = file.size
      if (file.size <= 1_500_000) {
        out.data_url = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result as string)
          reader.readAsDataURL(file)
        })
      }
    }
    return out
  }
  if (typeof data === 'string') {
    try {
      return JSON.parse(data)
    } catch {
      return {}
    }
  }
  return data ?? {}
}

export async function mockAdapter(config: InternalAxiosRequestConfig): Promise<AxiosResponse> {
  const method = (config.method ?? 'get').toUpperCase()
  const params = config.params ? new URLSearchParams(Object.entries(config.params).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString() : ''
  const url = `${config.url ?? ''}${params ? (config.url?.includes('?') ? '&' : '?') + params : ''}`
  const headers: Record<string, string> = {}
  const raw = AxiosHeaders.from(config.headers as any).toJSON() as Record<string, unknown>
  for (const [k, v] of Object.entries(raw)) headers[k.toLowerCase()] = String(v)
  const body = await readBody(config.data)

  // Simulated network latency so loading states and animations are visible
  await new Promise((r) => setTimeout(r, method === 'GET' ? 180 + Math.random() * 220 : 350 + Math.random() * 300))

  try {
    const data = handle(method, url, headers, body)
    return { data, status: method === 'POST' ? 201 : 200, statusText: 'OK', headers: {}, config, request: {} }
  } catch (e) {
    const err = e instanceof ApiFail ? e : new ApiFail(500, 'internal_error', (e as Error).message)
    const response: AxiosResponse = {
      data: { error: { code: err.code, message: err.message } }, status: err.status, statusText: err.code, headers: {}, config, request: {},
    }
    throw new AxiosError(err.message, String(err.status), config, {}, response)
  }
}

// Only demo mode touches localStorage; with a real backend this module stays inert.
db = DEMO_MODE ? load() : emptyDB()
