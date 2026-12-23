import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setFormatLocale } from '@/lib/format'
import { I18nContext, LANG_KEY, detectLang, translator } from './context'
import { STRINGS, type Lang } from './strings'

export default function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const initial = detectLang()
    setFormatLocale(STRINGS[initial].locale)
    return initial
  })

  const setLang = useCallback((next: Lang) => {
    // Before the state: what renders next already formats numbers in the new language.
    setFormatLocale(STRINGS[next].locale)
    setLangState(next)
    try {
      localStorage.setItem(LANG_KEY, next)
    } catch {
      /* storage disabled — the choice lasts for this tab only */
    }
  }, [])

  const value = useMemo(
    () => ({ lang, setLang, t: translator(lang), locale: STRINGS[lang].locale }),
    [lang, setLang],
  )

  // Keep <html lang> in sync for screen readers and browser translation.
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
