/**
 * Shows the app in Telugu without touching every component: English text in the
 * page is looked up in a dictionary and replaced in place, and anything React
 * renders later is translated as it appears. Text people typed (inputs,
 * textareas) and anything marked data-no-translate is left as it is.
 */
type Dict = Record<string, string | null>

const ATTRS = ['placeholder', 'aria-label', 'title', 'alt']
const SKIP = 'input,textarea,select,script,style,code,pre,[contenteditable],[data-no-translate]'
const NUM = /₹\s?-?[\d,]+(?:\.\d+)?(?:K|L|Cr)?|-?\d[\d,]*(?:\.\d+)?/g
const TOKEN = String.raw`(?:₹\s?-?[\d,]+(?:\.\d+)?(?:K|L|Cr)?|-?\d[\d,]*(?:\.\d+)?|[\u0C00-\u0C7F]+)`
const RUN = new RegExp(`${TOKEN}(?:[\\s,:]+${TOKEN})*`, 'g')

let exact = new Map<string, string>()
let patterns: { re: RegExp; out: string }[] = []
const cache = new Map<string, string | null>()

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Only patterns with enough fixed wording are used: "{0} for {1}" would also
 * match a bill title someone typed and garble it.
 */
function safePattern(en: string) {
  const literal = en.replace(/\{\w+\}/g, ' ')
  const letters = (literal.match(/[A-Za-z]/g) ?? []).length
  const words = literal.split(/\s+/).filter((w) => /[A-Za-z]{2}/.test(w)).length
  const endsWithOne = /^[^{]+\{\w+\}$/.test(en)
  return (letters >= 12 && words >= 2) || (endsWithOne && letters >= 6)
}

function load(dict: Dict) {
  exact = new Map()
  patterns = []
  for (const [en, te] of Object.entries(dict)) {
    if (!te) continue
    exact.set(en, te)
    if (/\{\w+\}/.test(en) && safePattern(en)) {
      const names: string[] = []
      const src = escapeRe(en).replace(/\\\{(\w+)\\\}/g, (_, n: string) => {
        names.push(n)
        return '(.+?)'
      })
      const re = new RegExp(`^${src}$`)
      patterns.push({ re, out: te })
      ;(re as RegExp & { names?: string[] }).names = names
    }
  }
}

/** Telugu for one piece of English text, or null to leave it unchanged. */
export function translateText(text: string): string | null {
  if (!/[A-Za-z]/.test(text)) return null
  const hit = cache.get(text)
  if (hit !== undefined) return hit
  const lead = text.match(/^\s*/)![0]
  const trail = text.match(/\s*$/)![0]
  const core = text.trim().replace(/\s+/g, ' ')
  let out: string | null = exact.get(core) ?? null

  if (out == null) {
    // "38 donors", "₹1,500 from 2025": numbers become {0}, {1}…
    const nums: string[] = []
    const key = core.replace(NUM, (m) => `{${nums.push(m) - 1}}`)
    if (nums.length && exact.has(key)) out = exact.get(key)!.replace(/\{(\d+)\}/g, (_, i: string) => nums[+i] ?? '')
  }
  if (out == null) {
    // Numbers next to text that is already Telugu (a date like "12 డిసెం 2026") count as one value.
    const vals: string[] = []
    const key = core.replace(RUN, (m) => `{${vals.push(m) - 1}}`)
    if (vals.length && exact.has(key)) out = exact.get(key)!.replace(/\{(\d+)\}/g, (_, i: string) => vals[+i] ?? '')
  }
  if (out == null) {
    for (const p of patterns) {
      const m = core.match(p.re)
      if (!m) continue
      const names = (p.re as RegExp & { names?: string[] }).names ?? []
      const vals: Record<string, string> = {}
      names.forEach((n, i) => {
        const v = m[i + 1]
        vals[n] = exact.get(v) ?? v
      })
      out = p.out.replace(/\{(\w+)\}/g, (_, n: string) => vals[n] ?? '')
      break
    }
  }
  const res = out == null ? null : lead + out + trail
  if (cache.size > 20000) cache.clear()
  cache.set(text, res)
  return res
}

function skipped(el: Element | null) {
  return !el || !!el.closest(SKIP)
}

function doText(node: Text) {
  const v = node.nodeValue
  if (!v || skipped(node.parentElement)) return
  const t = translateText(v)
  if (t != null && t !== v) node.nodeValue = t
}

function doAttrs(el: Element) {
  if (el.closest('[data-no-translate]')) return
  for (const a of ATTRS) {
    const v = el.getAttribute(a)
    if (!v) continue
    const t = translateText(v)
    if (t != null && t !== v) el.setAttribute(a, t)
  }
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) return doText(root as Text)
  if (root.nodeType !== Node.ELEMENT_NODE) return
  const el = root as Element
  doAttrs(el)
  if (el.matches(SKIP)) return
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  let n: Node | null
  while ((n = w.nextNode())) {
    if (n.nodeType === Node.TEXT_NODE) doText(n as Text)
    else doAttrs(n as Element)
  }
}

export function startTranslator(dict: Dict) {
  load(dict)
  walk(document.body)
  const title = translateText(document.title)
  if (title) document.title = title
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') doText(m.target as Text)
      else if (m.type === 'attributes') doAttrs(m.target as Element)
      else m.addedNodes.forEach(walk)
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
  const t = document.querySelector('title')
  if (t)
    new MutationObserver(() => {
      const x = translateText(document.title)
      if (x && x !== document.title) document.title = x
    }).observe(t, { childList: true, characterData: true, subtree: true })
}
