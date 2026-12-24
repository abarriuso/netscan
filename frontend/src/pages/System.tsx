import { useEffect, useRef } from 'react'
import PageTitle from '@/components/PageTitle'
import Section from '@/components/Section'
import { Figure } from '@/components/metrics'
import { usePoll } from '@/hooks/useNetscan'
import { useI18n } from '@/i18n/context'
import { api } from '@/lib/api'
import PanelError from '@/sections/PanelError'

/** NetScan itself: the external tools it can use, and its log. */
export default function System() {
  const { t } = useI18n()
  return (
    <>
      <PageTitle title={t('tabSystem')} hint={t('systemHint')} />
      <Tools />
      <Log />
    </>
  )
}

function Tools() {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(api.capabilities, 60_000)
  const tools = Object.entries(data?.tools ?? {})
  return (
    <Section
      title={t('capsTitle')}
      hint={t('capsHint')}
      aside={
        tools.length > 0 && (
          <dl>
            <Figure label={t('capsInstalled')} value={`${tools.filter(([, tool]) => tool.available).length} / ${tools.length}`} />
          </dl>
        )
      }
    >
      <PanelError error={error} onRetry={refresh} />
      <ul>
        {tools.map(([name, tool]) => (
          <li key={name} className={`grid gap-x-8 gap-y-1 border-t border-white/[0.06] py-4 first:border-t-0 md:grid-cols-[minmax(9rem,14rem)_minmax(0,1fr)_auto] md:items-baseline ${tool.available ? '' : 'text-muted-foreground'}`}>
            <span className="flex items-baseline gap-3 text-lg font-light tracking-tight">
              <i className={`h-1.5 w-1.5 -translate-y-0.5 rounded-full ${tool.available ? 'bg-primary' : 'bg-white/25'}`} />
              {name}
            </span>
            <span className="text-[0.8125rem]">{t('toolPurpose', name, tool.purpose)}</span>
            <span className="text-xs text-muted-foreground md:text-right">{[!tool.available && t('notInstalled'), tool.license].filter(Boolean).join(' · ')}</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

const logs = () => api.logs(300)

/** The colour of a line by the level NetScan's logger writes in it:
 *  "2026-08-28 17:07:33,587 INFO netscan: ...". */
function toneOf(line: string): string {
  const level = /\s(WARNING|ERROR|CRITICAL)\s/.exec(line)?.[1]
  return level === undefined ? 'text-muted-foreground' : level === 'WARNING' ? 'text-warn' : 'text-destructive'
}

/** The end of netscan.log, following it unless it has been scrolled up. */
function Log() {
  const { t } = useI18n()
  const { data, error, refresh } = usePoll(logs, 5000)
  const box = useRef<HTMLDivElement>(null)
  const follow = useRef(true)

  useEffect(() => {
    if (box.current && follow.current) box.current.scrollTop = box.current.scrollHeight
  }, [data])

  return (
    <Section title={t('logTitle')} hint={t('logHint')} aside={data && <p className="break-all font-mono text-xs text-muted-foreground">{data.path}</p>}>
      <PanelError error={error} onRetry={refresh} />
      <div
        ref={box}
        tabIndex={0}
        role="log"
        aria-label={t('logTitle')}
        aria-live="off"
        onScroll={({ currentTarget: el }) => {
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
        className="max-h-[32rem] overflow-y-auto font-mono text-xs leading-[1.85]"
      >
        {data?.lines.length === 0 && <p className="text-muted-foreground">{t('noActivity')}</p>}
        {data?.lines.map((line, i) => (
          <p key={i} className={`whitespace-pre-wrap break-words ${toneOf(line)}`}>
            {line}
          </p>
        ))}
      </div>
    </Section>
  )
}
