/** The app's display language. English is the source text; Telugu is applied on top. */
export type Lang = 'en' | 'te'

const KEY = 'vf-lang'

export function getLang(): Lang {
  try {
    return localStorage.getItem(KEY) === 'te' ? 'te' : 'en'
  } catch {
    return 'en'
  }
}

/** Switch language. The page reloads so every screen, date and number is redrawn in it. */
export function setLang(lang: Lang) {
  if (lang === getLang()) return
  localStorage.setItem(KEY, lang)
  window.location.reload()
}

export const LANG_LABEL: Record<Lang, string> = { en: 'English', te: 'తెలుగు' }
