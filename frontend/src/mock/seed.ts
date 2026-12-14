/**
 * Sample data for demo mode. Dates are relative to today so the dashboard
 * always looks alive. Built by replaying the same operations the real API
 * uses (verify, pay, ...) so the ledger is consistent by construction.
 */
import type { MockDB } from './mockServer'

export const DEMO_USERS = [
  { id: 'u-admin', email: 'admin@demo.in', full_name: 'Raghav Sharma', role_code: 'admin' as const, phone: '9848012345' },
  { id: 'u-treasurer', email: 'treasurer@demo.in', full_name: 'Lakshmi Prasad', role_code: 'treasurer' as const, phone: '9848023456' },
  { id: 'u-member', email: 'member@demo.in', full_name: 'Kiran Kumar', role_code: 'member' as const, phone: '9848034567' },
  { id: 'u-member2', email: 'sai@demo.in', full_name: 'Sai Charan', role_code: 'member' as const, phone: '9848045678' },
]

const FIRST = ['Ramesh', 'Lakshmi', 'Srinivas', 'Padma', 'Venkatesh', 'Anjali', 'Krishna', 'Sai', 'Divya', 'Mahesh', 'Suresh', 'Kavya',
  'Ravi', 'Sunitha', 'Prakash', 'Swathi', 'Naresh', 'Bhavani', 'Gopal', 'Madhavi', 'Harsha', 'Pooja', 'Vamsi', 'Sravani', 'Arjun',
  'Meena', 'Rajesh', 'Anitha', 'Vijay', 'Keerthi', 'Mohan', 'Radha', 'Sandeep', 'Usha', 'Teja', 'Geetha', 'Naveen', 'Jyothi']
const LAST = ['Reddy', 'Rao', 'Naidu', 'Sharma', 'Goud', 'Varma', 'Chowdary', 'Murthy', 'Kumar', 'Devi', 'Prasad', 'Shetty']
const AREAS = ['Main Street', 'Temple Road', 'Gandhi Nagar', 'Station Road', 'Lake View Colony', 'Market Area']

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

export function dateOffset(days: number, hour = 10): string {
  const d = new Date()
  d.setHours(hour, Math.floor((Math.abs(days) * 37) % 60), 0, 0)
  d.setDate(d.getDate() + days)
  return d.toISOString()
}

export function buildSeed(db: MockDB, ops: {
  createFestival: (input: { name: string; year: number; start_date: string; end_date: string; festival_date: string; location: string; opening_balance_paise: number }, at: string) => string
  startNext: (from: string, input: Record<string, unknown>, at: string, by: string) => string
  addDonor: (fid: string, d: { full_name: string; phone: string; area: string }, at: string) => string
  addCollection: (fid: string, donorId: string, amount: number, mode: string, at: string, by: string) => string
  verify: (id: string, at: string, by: string) => void
  reject: (id: string, reason: string, at: string, by: string) => void
  addAuction: (fid: string, a: { item_name: string; description: string; base_price_paise: number; auction_date: string }, at: string) => string
  bid: (auctionId: string, name: string, amount: number, at: string, by: string) => void
  closeAuction: (id: string, at: string, by: string) => void
  payAuction: (id: string, mode: string, at: string, by: string) => void
  addExpense: (fid: string, e: { category: string; title: string; vendor: string; amount: number; date: string }, at: string, by: string) => string
  decide: (id: string, decision: 'approved' | 'rejected', remarks: string, at: string, by: string) => void
  payExpense: (id: string, mode: string, ref: string, at: string, by: string) => void
}) {
  const r = rng(20260914)
  const pick = <T,>(arr: T[]) => arr[Math.floor(r() * arr.length)]

  db.users = DEMO_USERS.map(({ role_code: _r, ...u }) => ({ ...u, avatar_url: null, created_at: dateOffset(-60) }))
  db.currentUserId = 'u-admin'

  const year = new Date().getFullYear()
  const names: { full_name: string; phone: string; area: string }[] = []
  const used = new Set<string>()
  for (let i = 0; i < 38; i++) {
    let name = `${FIRST[i % FIRST.length]} ${pick(LAST)}`
    while (used.has(name)) name = `${pick(FIRST)} ${pick(LAST)}`
    used.add(name)
    names.push({ full_name: name, phone: `98${String(48000000 + i * 7919).slice(0, 8)}`, area: pick(AREAS) })
  }

  // Last year's festival: finished, so "compare years" and "gave last year" have data.
  const ly = (days: number, hour?: number) => dateOffset(days - 365, hour)
  const prev = ops.createFestival(
    {
      name: `Vinayaka Chavithi ${year - 1}`,
      year: year - 1,
      start_date: ly(-28).slice(0, 10),
      end_date: ly(20).slice(0, 10),
      festival_date: ly(6).slice(0, 10),
      location: 'Sri Vinayaka Youth Association, Gandhi Nagar',
      opening_balance_paise: 1_500_000,
    },
    ly(-28, 9),
  )
  for (const u of DEMO_USERS.slice(1)) {
    db.members.push({ id: `m-prev-${u.id}`, festival_id: prev, user_id: u.id, role_code: u.role_code, is_active: true, created_at: ly(-27) })
  }
  const prevAmounts = [501, 1001, 1116, 2001, 1500, 2500, 5001, 750, 3000]
  names.slice(0, 34).forEach((n, i) => {
    const id = ops.addDonor(prev, n, ly(-27 + Math.floor(i / 2)))
    if (i % 9 === 8) return // a few were added but never gave
    const day = -25 + Math.floor((i / 34) * 30)
    const c = ops.addCollection(prev, id, pick(prevAmounts) * 100, r() < 0.6 ? 'cash' : 'upi', ly(day, 10), pick(['u-member', 'u-member2']))
    ops.verify(c, ly(day, 20), 'u-treasurer')
  })
  const pa = ops.addAuction(prev, { item_name: 'Ganesh Laddu (21 kg)', description: 'Main prasadam laddu', base_price_paise: 1_000_000, auction_date: ly(6).slice(0, 10) }, ly(-2))
  ops.bid(pa, 'Ramesh Reddy', 1_200_000, ly(6, 18), 'u-member')
  ops.bid(pa, 'Srinivas Rao', 1_811_600, ly(6, 19), 'u-member')
  ops.closeAuction(pa, ly(6, 20), 'u-admin')
  ops.payAuction(pa, 'cash', ly(7, 11), 'u-treasurer')
  const prevExps: [string, string, string, number, number][] = [
    ['Idol & Decoration', 'Ganesh idol (8 ft)', 'Sri Sai Idol Works', 2_800_000, -20],
    ['Pandal & Tent', 'Pandal structure & cloth', 'Lakshmi Tent House', 1_600_000, -18],
    ['Lighting & Sound', 'Lighting & sound — 9 days', 'Bright Lights', 1_350_000, -12],
    ['Pooja Samagri', 'Flowers & pooja items', 'Gandhi Market', 380_000, -4],
    ['Prasadam & Food', 'Annadanam groceries', 'Venkateswara Kirana', 1_100_000, 2],
    ['Immersion', 'Tractor for immersion', 'Ravi Transports', 600_000, 15],
  ]
  for (const [category, title, vendor, amount, day] of prevExps) {
    const id = ops.addExpense(prev, { category, title, vendor, amount, date: ly(day).slice(0, 10) }, ly(day, 11), 'u-member')
    ops.decide(id, 'approved', 'OK', ly(day, 15), 'u-admin')
    ops.payExpense(id, pick(['cash', 'upi']), `TXN${Math.floor(r() * 1e6)}`, ly(day, 17), 'u-treasurer')
  }

  // This year: started from last year — donors, committee, budgets and closing balance carried over.
  const fid = ops.startNext(
    prev,
    {
      name: `Vinayaka Chavithi ${year}`,
      year,
      start_date: dateOffset(-28).slice(0, 10),
      end_date: dateOffset(20).slice(0, 10),
      festival_date: dateOffset(6).slice(0, 10),
      location: 'Sri Vinayaka Youth Association, Gandhi Nagar',
      carry_balance: true, copy_donors: true, copy_members: true, copy_categories: true, make_active: true,
    },
    dateOffset(-28, 9),
    'u-admin',
  )

  // Carried-over donors in name order, plus four people new this year.
  const donorIds: string[] = db.donors.filter((d) => d.festival_id === fid).map((d) => d.id as string)
  names.slice(34).forEach((n, i) => donorIds.push(ops.addDonor(fid, n, dateOffset(-20 + i * 3))))
  const amounts = [501, 1001, 1116, 2001, 2116, 2500, 5001, 5116, 10001, 1500, 750, 3000]
  const collectors = ['u-member', 'u-member2', 'u-treasurer']
  for (let i = 0; i < 64; i++) {
    const day = -26 + Math.floor((i / 64) * 27)
    const at = dateOffset(day, 9 + (i % 10))
    const by = pick(collectors)
    const amount = pick(amounts) * 100
    const id = ops.addCollection(fid, donorIds[(i * 7) % 30], amount, r() < 0.55 ? 'cash' : r() < 0.85 ? 'upi' : 'bank_transfer', at, by)
    if (i < 56) ops.verify(id, dateOffset(day, 20), 'u-treasurer')
    else if (i === 57) ops.reject(id, 'Duplicate entry — already recorded by Sai', dateOffset(day, 21), 'u-treasurer')
  }

  // Auctions
  const a1 = ops.addAuction(fid, { item_name: 'Ganesh Laddu (21 kg)', description: 'Main prasadam laddu from last year’s pooja', base_price_paise: 1_000_000, auction_date: dateOffset(-12).slice(0, 10) }, dateOffset(-14))
  ops.bid(a1, 'Ramesh Reddy', 1_100_000, dateOffset(-12, 18), 'u-member')
  ops.bid(a1, 'Srinivas Rao', 1_500_000, dateOffset(-12, 18), 'u-member')
  ops.bid(a1, 'Venkatesh Naidu', 2_100_000, dateOffset(-12, 19), 'u-member')
  ops.bid(a1, 'Mahesh Goud', 2_511_600, dateOffset(-12, 19), 'u-member')
  ops.closeAuction(a1, dateOffset(-12, 20), 'u-admin')
  ops.payAuction(a1, 'upi', dateOffset(-10, 11), 'u-treasurer')

  const a2 = ops.addAuction(fid, { item_name: 'Silver Kalasam', description: 'Decorated kalasam used in daily pooja', base_price_paise: 500_000, auction_date: dateOffset(-3).slice(0, 10) }, dateOffset(-5))
  ops.bid(a2, 'Padma Devi', 600_000, dateOffset(-3, 19), 'u-member2')
  ops.bid(a2, 'Arjun Varma', 811_600, dateOffset(-3, 19), 'u-member2')
  ops.closeAuction(a2, dateOffset(-3, 20), 'u-admin')

  const a3 = ops.addAuction(fid, { item_name: 'Ganesh Laddu (11 kg)', description: 'Second laddu — auction on immersion day', base_price_paise: 500_000, auction_date: dateOffset(6).slice(0, 10) }, dateOffset(-1))
  ops.bid(a3, 'Kavya Shetty', 550_000, dateOffset(0, 9), 'u-member')
  ops.bid(a3, 'Harsha Kumar', 700_000, dateOffset(0, 9), 'u-member')

  // Expenses
  const exps: [string, string, string, number, number, 'paid' | 'approved' | 'pending' | 'rejected'][] = [
    ['Idol & Decoration', 'Ganesh idol (9 ft) — advance', 'Sri Sai Idol Works', 2_500_000, -24, 'paid'],
    ['Pandal & Tent', 'Pandal structure & cloth', 'Lakshmi Tent House', 1_850_000, -20, 'paid'],
    ['Lighting & Sound', 'LED lighting — 10 days', 'Bright Lights', 1_200_000, -15, 'paid'],
    ['Pooja Samagri', 'Flowers, garlands & pooja items', 'Gandhi Market', 420_000, -9, 'paid'],
    ['Prasadam & Food', 'Annadanam — day 1 groceries', 'Venkateswara Kirana', 960_000, -6, 'paid'],
    ['Cultural Events', 'Kids drawing competition prizes', 'Book Palace', 185_000, -4, 'paid'],
    ['Idol & Decoration', 'Idol balance payment', 'Sri Sai Idol Works', 2_000_000, -2, 'approved'],
    ['Lighting & Sound', 'DJ & sound system for procession', 'Beat Masters', 1_500_000, -1, 'pending'],
    ['Immersion', 'Tractor & crane for immersion', 'Ravi Transports', 800_000, 0, 'pending'],
    ['Miscellaneous', 'Fancy crackers', 'Sivakasi Agencies', 650_000, -5, 'rejected'],
    ['Prasadam & Food', 'Milk & curd — 5 days', 'Vijaya Dairy', 275_000, -3, 'paid'],
  ]
  for (const [category, title, vendor, amount, day, status] of exps) {
    const id = ops.addExpense(fid, { category, title, vendor, amount, date: dateOffset(day).slice(0, 10) }, dateOffset(day, 11), pick(['u-member', 'u-member2']))
    if (status === 'rejected') ops.decide(id, 'rejected', 'Not allowed as per committee decision', dateOffset(day, 15), 'u-admin')
    if (status === 'approved' || status === 'paid') ops.decide(id, 'approved', 'OK', dateOffset(day, 15), 'u-admin')
    if (status === 'paid') ops.payExpense(id, pick(['cash', 'upi', 'bank_transfer']), `TXN${Math.floor(r() * 1e6)}`, dateOffset(day, 17), 'u-treasurer')
  }
}
