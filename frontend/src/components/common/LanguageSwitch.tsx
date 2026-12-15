import { Languages } from 'lucide-react'
import { getLang, LANG_LABEL, setLang, type Lang } from '@/i18n/language'
import { cn } from '@/lib/utils'

/** English / తెలుగు segmented switch. Labels are in their own language, so nobody gets lost. */
export function LanguageSwitch({ className }: { className?: string }) {
  const cur = getLang()
  return (
    <div role="radiogroup" aria-label="Language / భాష" data-no-translate className={cn('inline-flex items-center gap-1 rounded-full border bg-card p-1', className)}>
      <Languages className="mx-1.5 h-4 w-4 text-muted-foreground" aria-hidden />
      {(['en', 'te'] as Lang[]).map((l) => (
        <button
          key={l}
          type="button"
          role="radio"
          aria-checked={cur === l}
          onClick={() => setLang(l)}
          className={cn('min-h-9 rounded-full px-3.5 text-sm font-semibold transition', cur === l ? 'bg-primary text-primary-foreground shadow-soft' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}
        >
          {LANG_LABEL[l]}
        </button>
      ))}
    </div>
  )
}
