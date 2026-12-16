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

type Ops = {
  createFestival: (input: { name: string; year: number; start_date: string; end_date: string; festival_date: string; location: string; opening_balance_paise: number }, at: string) => string
  startNext: (from: string, input: Record<string, unknown>, at: string, by: string) => string
  addDonor: (fid: string, d: { full_name: string; phone: string; area: string }, at: string) => string
  addCollection: (fid: string, donorId: string, amount: number, mode: string, at: string, by: string) => string
  verify: (id: string, at: string, by: string) => void
  reject: (id: string, reason: string, at: string, by: string) => void
  addAuction: (fid: string, a: { item_name: string; description: string; base_price_paise: number; auction_date: string }, at: string) => string
  bid: (auctionId: string, name: string, amount: number, at: string, by: string, extra?: { donor_id?: string | null }) => void
  closeAuction: (id: string, at: string, by: string) => void
  payAuction: (id: string, mode: string, at: string, by: string) => void
  addExpense: (fid: string, e: { category: string; title: string; vendor: string; amount: number; date: string }, at: string, by: string) => string
  decide: (id: string, decision: 'approved' | 'rejected', remarks: string, at: string, by: string) => void
  payExpense: (id: string, mode: string, ref: string, at: string, by: string) => void
  addEvent: (fid: string, e: Record<string, unknown>, at: string) => string
  addSponsor: (fid: string, s: Record<string, unknown>, at: string) => string
}

const LOCATION = 'Sri Vinayaka Youth Association, Gandhi Nagar'

/** Events every year, by days from Chavithi (festival day). Carried to each next year automatically. */
const EVENTS: [string, string, number, string | null, number, string | null][] = [
  ['Committee meeting', 'meeting', -32, '19:00', 2, 'Community hall'],
  ['Chandha collection drive', 'collection', -22, '08:00', 1, 'All streets'],
  ['Pandal decoration starts', 'other', -4, '09:00', 3, null],
  ['Ganesh pratishtapana', 'pooja', 0, '06:30', 7, 'Mandapam'],
  ['Laddu auction', 'auction', 0, '18:00', 2, 'Mandapam'],
  ['Cultural night', 'cultural', 3, '19:30', 1, 'Stage'],
  ['Nimajjanam procession', 'immersion', 10, '16:00', 2, 'From mandapam to the lake'],
]

export function buildSeed(db: MockDB, ops: Ops) {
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
  const donorOf = (fid: string, i: number) => db.donors.find((d) => d.festival_id === fid && d.full_name === names[i].full_name)!
  const markPastEvents = (fid: string, until: string) =>
    db.events.filter((e) => e.festival_id === fid && e.event_date < until).forEach((e) => (e.status = 'done'))

  // ---- Two years ago: the first year the committee used the app. Festival day = 6 days from today, n years back.
  const y2 = (days: number, hour?: number) => dateOffset(days - 730, hour)
  const old = ops.createFestival(
    { name: `Vinayaka Chavithi ${year - 2}`, year: year - 2, start_date: y2(-28).slice(0, 10), end_date: y2(20).slice(0, 10), festival_date: y2(6).slice(0, 10), location: LOCATION, opening_balance_paise: 800_000 },
    y2(-28, 9),
  )
  db.festivals.find((f) => f.id === old)!.committee_name = 'Sri Vinayaka Yuvajana Sangham'
  for (const u of DEMO_USERS.slice(1)) db.members.push({ id: `m-old-${u.id}`, festival_id: old, user_id: u.id, role_code: u.role_code, is_active: true, created_at: y2(-27) })
  const oldAmounts = [501, 1001, 1116, 1500, 2001, 2500, 750]
  names.slice(0, 28).forEach((n, i) => {
    const id = ops.addDonor(old, n, y2(-27 + Math.floor(i / 2)))
    if (i % 7 === 6) return
    const day = -25 + Math.floor((i / 28) * 30)
    const c = ops.addCollection(old, id, pick(oldAmounts) * 100, r() < 0.7 ? 'cash' : 'upi', y2(day, 10), pick(['u-member', 'u-member2']))
    ops.verify(c, y2(day, 20), 'u-treasurer')
  })
  for (const [title, kind, day, time, remind, location] of EVENTS)
    ops.addEvent(old, { title, kind, event_date: y2(6 + day).slice(0, 10), start_time: time ? `${time}:00` : null, remind_days_before: remind, location }, y2(-28, 10))
  markPastEvents(old, y2(30).slice(0, 10))
  ops.addSponsor(old, { donor_id: donorOf(old, 2).id, sponsor_name: names[2].full_name, item: 'Ganesh idol', kind: 'in_kind', value_paise: 3_000_000, status: 'fulfilled' }, y2(-26))
  ops.addSponsor(old, { sponsor_name: 'Sri Sai Traders', sponsor_phone: '9440012345', item: 'Lighting & sound', kind: 'cash', value_paise: 1_200_000, status: 'fulfilled' }, y2(-24))
  ops.addSponsor(old, { donor_id: donorOf(old, 7).id, sponsor_name: names[7].full_name, item: 'Annadanam — day 1', kind: 'in_kind', value_paise: 900_000, status: 'fulfilled' }, y2(-20))
  const oa = ops.addAuction(old, { item_name: 'Ganesh Laddu (21 kg)', description: 'Main prasadam laddu', base_price_paise: 800_000, auction_date: y2(6).slice(0, 10) }, y2(-2))
  ops.bid(oa, names[1].full_name, 1_000_000, y2(6, 18), 'u-member', { donor_id: donorOf(old, 1).id })
  ops.bid(oa, names[4].full_name, 1_511_600, y2(6, 19), 'u-member', { donor_id: donorOf(old, 4).id })
  ops.closeAuction(oa, y2(6, 20), 'u-admin')
  ops.payAuction(oa, 'cash', y2(7, 11), 'u-treasurer')
  const oldExps: [string, string, string, number, number][] = [
    ['Pandal & Tent', 'Pandal structure & cloth', 'Lakshmi Tent House', 1_200_000, -18],
    ['Pooja Samagri', 'Flowers & pooja items', 'Gandhi Market', 300_000, -4],
    ['Prasadam & Food', 'Annadanam groceries', 'Venkateswara Kirana', 800_000, 2],
    ['Immersion', 'Tractor for immersion', 'Ravi Transports', 500_000, 15],
  ]
  for (const [category, title, vendor, amount, day] of oldExps) {
    const id = ops.addExpense(old, { category, title, vendor, amount, date: y2(day).slice(0, 10) }, y2(day, 11), 'u-member')
    ops.decide(id, 'approved', 'OK', y2(day, 15), 'u-admin')
    ops.payExpense(id, pick(['cash', 'upi']), `TXN${Math.floor(r() * 1e6)}`, y2(day, 17), 'u-treasurer')
  }

  // ---- Last year: started from the year before — donors, committee, events, sponsors and balance carried.
  const ly = (days: number, hour?: number) => dateOffset(days - 365, hour)
  const prev = ops.startNext(
    old,
    { name: `Vinayaka Chavithi ${year - 1}`, year: year - 1, start_date: ly(-28).slice(0, 10), end_date: ly(20).slice(0, 10), festival_date: ly(6).slice(0, 10), location: LOCATION },
    ly(-28, 9),
    'u-admin',
  )
  names.slice(28, 34).forEach((n, i) => ops.addDonor(prev, n, ly(-24 + i * 2)))
  markPastEvents(prev, ly(30).slice(0, 10))
  db.sponsors.filter((x) => x.festival_id === prev).forEach((x) => (x.status = 'fulfilled'))
  ops.addSponsor(prev, { donor_id: donorOf(prev, 11).id, sponsor_name: names[11].full_name, item: 'Flowers for 9 days', kind: 'in_kind', value_paise: 400_000, status: 'fulfilled' }, ly(-15))
  const prevAmounts = [501, 1001, 1116, 2001, 1500, 2500, 5001, 750, 3000]
  names.slice(0, 34).forEach((_, i) => {
    if (i % 9 === 8) return // a few never gave
    const day = -25 + Math.floor((i / 34) * 30)
    const c = ops.addCollection(prev, donorOf(prev, i).id, pick(prevAmounts) * 100, r() < 0.6 ? 'cash' : 'upi', ly(day, 10), pick(['u-member', 'u-member2']))
    ops.verify(c, ly(day, 20), 'u-treasurer')
  })
  const pa = ops.addAuction(prev, { item_name: 'Ganesh Laddu (21 kg)', description: 'Main prasadam laddu', base_price_paise: 1_000_000, auction_date: ly(6).slice(0, 10) }, ly(-2))
  ops.bid(pa, names[4].full_name, 1_200_000, ly(6, 18), 'u-member', { donor_id: donorOf(prev, 4).id })
  ops.bid(pa, names[1].full_name, 1_811_600, ly(6, 19), 'u-member', { donor_id: donorOf(prev, 1).id })
  ops.closeAuction(pa, ly(6, 20), 'u-admin')
  ops.payAuction(pa, 'cash', ly(7, 11), 'u-treasurer')
  const pk = ops.addAuction(prev, { item_name: 'Silver Kalasam', description: 'Decorated kalasam used in daily pooja', base_price_paise: 400_000, auction_date: ly(14).slice(0, 10) }, ly(10))
  ops.bid(pk, names[4].full_name, 611_600, ly(14, 19), 'u-member2', { donor_id: donorOf(prev, 4).id })
  ops.closeAuction(pk, ly(14, 20), 'u-admin')
  ops.payAuction(pk, 'upi', ly(15, 11), 'u-treasurer')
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

  // ---- This year: started from last year in one step.
  const fid = ops.startNext(
    prev,
    {
      name: `Vinayaka Chavithi ${year}`, year, start_date: dateOffset(-28).slice(0, 10), end_date: dateOffset(20).slice(0, 10), festival_date: dateOffset(6).slice(0, 10), location: LOCATION,
      carry_balance: true, copy_donors: true, copy_members: true, copy_categories: true, copy_events: true, copy_sponsors: true, make_active: true,
    },
    dateOffset(-28, 9),
    'u-admin',
  )
  markPastEvents(fid, dateOffset(0).slice(0, 10))
  // Two sponsors have confirmed again this year; the rest are still to confirm.
  db.sponsors.filter((x) => x.festival_id === fid).slice(0, 2).forEach((x) => (x.status = 'fulfilled'))
  ops.addSponsor(fid, { sponsor_name: 'Vijaya Dairy', sponsor_phone: '9440098765', item: 'Milk for prasadam', kind: 'in_kind', value_paise: 250_000, status: 'pledged' }, dateOffset(-6))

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

  // Auctions (bidders picked from the donor list, so wins show on donor profiles)
  const bidder = (i: number) => ({ name: names[i].full_name, extra: { donor_id: donorOf(fid, i).id } })
  const a1 = ops.addAuction(fid, { item_name: 'Ganesh Laddu (21 kg)', description: 'Main prasadam laddu from last year’s pooja', base_price_paise: 1_000_000, auction_date: dateOffset(-12).slice(0, 10) }, dateOffset(-14))
  for (const [i, amount, h] of [[0, 1_100_000, 18], [2, 1_500_000, 18], [6, 2_100_000, 19], [1, 2_511_600, 19]] as const) {
    const b = bidder(i)
    ops.bid(a1, b.name, amount, dateOffset(-12, h), 'u-member', b.extra)
  }
  ops.closeAuction(a1, dateOffset(-12, 20), 'u-admin')
  ops.payAuction(a1, 'upi', dateOffset(-10, 11), 'u-treasurer')

  const a2 = ops.addAuction(fid, { item_name: 'Silver Kalasam', description: 'Decorated kalasam used in daily pooja', base_price_paise: 500_000, auction_date: dateOffset(-3).slice(0, 10) }, dateOffset(-5))
  ops.bid(a2, names[3].full_name, 600_000, dateOffset(-3, 19), 'u-member2', bidder(3).extra)
  ops.bid(a2, names[4].full_name, 811_600, dateOffset(-3, 19), 'u-member2', bidder(4).extra)
  ops.closeAuction(a2, dateOffset(-3, 20), 'u-admin')

  const a3 = ops.addAuction(fid, { item_name: 'Ganesh Laddu (11 kg)', description: 'Second laddu — auction on immersion day', base_price_paise: 500_000, auction_date: dateOffset(6).slice(0, 10) }, dateOffset(-1))
  ops.bid(a3, 'Kavya Shetty', 550_000, dateOffset(0, 9), 'u-member')
  ops.bid(a3, names[9].full_name, 700_000, dateOffset(0, 9), 'u-member', bidder(9).extra)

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
