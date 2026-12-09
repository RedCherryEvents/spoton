'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { HydratedDraw, HydratedPlace } from '@/lib/campaigns/draw-server'
import { winnerAnnouncement } from '@/lib/campaigns/draw-public'
import { maskMobile } from '@/lib/campaigns/display'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

type ExcludedCounts = Record<'not_completed' | 'test' | 'missing_answers' | 'wrong_answer' | 'repeat_entry', number>

interface PoolSummary {
  eligible: number
  excluded: ExcludedCounts
}

interface DrawsResponse {
  status: string
  campaign_name: string
  has_correct_answer: boolean
  required_fields: string[]
  pool: PoolSummary
  pool_correct_only: PoolSummary | null
  draws: HydratedDraw[]
}

const EXCLUDED_KEYS: (keyof ExcludedCounts)[] = ['not_completed', 'test', 'missing_answers', 'wrong_answer', 'repeat_entry']

/**
 * Winner selection. Rules first (only entries that finished every step),
 * then a random ranked draw of winners + backups. Drawing never contacts
 * anyone; notifying and sharing are separate actions.
 */
export function CampaignWinnerTab({ campaignId }: { campaignId: string }) {
  const t = useTranslations('Campaigns.winner')
  const [data, setData] = useState<DrawsResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [winners, setWinners] = useState(3)
  const [backups, setBackups] = useState(2)
  const [correctOnly, setCorrectOnly] = useState(true)
  // Bumped after any change to refetch.
  const [version, setVersion] = useState(0)
  const reload = () => setVersion((v) => v + 1)

  useEffect(() => {
    let cancelled = false
    fetch(`/api/campaigns/${campaignId}/draws`)
      .then(async (res) => ({ ok: res.ok, body: await res.json().catch(() => ({})) }))
      .then(({ ok, body }) => {
        if (cancelled) return
        if (!ok) {
          setError(body.error || t('loadError'))
          return
        }
        setError(null)
        setData(body)
      })
      .catch(() => {
        if (!cancelled) setError(t('loadError'))
      })
    return () => {
      cancelled = true
    }
  }, [campaignId, t, version])

  async function call(url: string, method: string, body: unknown) {
    setBusy(true)
    try {
      const res = await fetch(url, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      const json = await res.json().catch(() => ({}))
      return { ok: res.ok, json }
    } finally {
      setBusy(false)
    }
  }

  if (error) return <p className="text-sm text-muted-foreground">{error}</p>
  if (!data) return null
  const closed = data.status === 'closed'
  const useCorrect = data.has_correct_answer && correctOnly
  const pool = useCorrect && data.pool_correct_only ? data.pool_correct_only : data.pool
  const places = Math.min(winners + backups, pool.eligible)

  async function runDraw() {
    if (!window.confirm(t('confirmDraw', { winners, backups, count: pool.eligible }))) return
    const { ok, json } = await call(`/api/campaigns/${campaignId}/draws`, 'POST', {
      winners,
      backups,
      correct_only: useCorrect,
    })
    if (!ok) {
      toast.error(json.error || t('drawError'))
      return
    }
    toast.success(t('drawn'))
    reload()
  }

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-medium">{t('title')}</h2>
        <p className="text-xs text-muted-foreground">{t('hint')}</p>

        <div className="rounded-lg border border-border p-3 text-sm">
          <p className="font-medium">{t('rulesTitle')}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">
            <li>{t('ruleCompleted')}</li>
            <li>{t('ruleTest')}</li>
            {data.required_fields.length > 0 && <li>{t('ruleRequired', { count: data.required_fields.length })}</li>}
            <li>{t('ruleOnePerPerson')}</li>
            {data.has_correct_answer && (
              <li>
                <label className="inline-flex items-center gap-2">
                  <input type="checkbox" checked={correctOnly} onChange={(e) => setCorrectOnly(e.target.checked)} />
                  {t('ruleCorrect')}
                </label>
              </li>
            )}
            <li>{t('ruleRandom')}</li>
          </ul>
          <p className="mt-2">{t('eligible', { count: pool.eligible })}</p>
          <p className="text-xs text-muted-foreground">
            {EXCLUDED_KEYS.filter((k) => pool.excluded[k] > 0)
              .map((k) => t(`excluded.${k}`, { count: pool.excluded[k] }))
              .join(' · ') || t('excludedNone')}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-28">
            <Label htmlFor="draw-winners">{t('winnersCount')}</Label>
            <Input
              id="draw-winners"
              type="number"
              min={1}
              max={50}
              value={winners}
              onChange={(e) => setWinners(Math.max(1, Math.min(50, Number(e.target.value) || 1)))}
            />
          </div>
          <div className="w-28">
            <Label htmlFor="draw-backups">{t('backupsCount')}</Label>
            <Input
              id="draw-backups"
              type="number"
              min={0}
              max={20}
              value={backups}
              onChange={(e) => setBackups(Math.max(0, Math.min(20, Number(e.target.value) || 0)))}
            />
          </div>
          <p className="pb-2 text-xs text-muted-foreground">{t('placesSummary', { count: places, winners, backups })}</p>
        </div>

        {closed ? (
          <Button size="sm" onClick={() => void runDraw()} disabled={busy || pool.eligible === 0}>
            {data.draws.length ? t('redraw') : t('draw')}
          </Button>
        ) : (
          <p className="text-xs text-amber-500">{t('closeFirst')}</p>
        )}
      </section>

      {data.draws.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('none')}</p>
      ) : (
        data.draws.map((d) => (
          <DrawCard
            key={d.id}
            draw={d}
            campaignId={campaignId}
            campaignName={data.campaign_name}
            closed={closed}
            busy={busy}
            call={call}
            reload={reload}
          />
        ))
      )}
    </div>
  )
}

function DrawCard({
  draw,
  campaignId,
  campaignName,
  closed,
  busy,
  call,
  reload,
}: {
  draw: HydratedDraw
  campaignId: string
  campaignName: string
  closed: boolean
  busy: boolean
  call: (url: string, method: string, body: unknown) => Promise<{ ok: boolean; json: Record<string, unknown> }>
  reload: () => void
}) {
  const t = useTranslations('Campaigns.winner')
  const [template, setTemplate] = useState('')
  const [language, setLanguage] = useState('en')
  const [nameParam, setNameParam] = useState(true)
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const base = `/api/campaigns/${campaignId}/draws/${draw.id}`
  const currentWinners = draw.places.filter((p) => p.role === 'winner')
  const unnotified = currentWinners.filter((p) => !p.notification)

  async function notify(entryId: string | null) {
    if (!template.trim()) {
      toast.error(t('templateRequired'))
      return
    }
    const count = entryId ? 1 : unnotified.length
    if (!window.confirm(t('confirmNotify', { template, count }))) return
    const { ok, json } = await call(`${base}/notify`, 'POST', {
      template_name: template,
      language: language || undefined,
      name_param: nameParam,
      ...(entryId ? { entry_id: entryId } : { all: true }),
    })
    if (!ok) {
      toast.error(String(json.error || t('notifyError')))
    } else if (Array.isArray(json.failed) && json.failed.length) {
      toast.error(t('notifyPartial', { sent: Number(json.sent ?? 0), failed: json.failed.length }))
    } else {
      toast.success(t('notified', { count: Number(json.sent ?? 1) }))
    }
    reload()
  }

  async function disqualify(place: HydratedPlace) {
    const reason = window.prompt(t('disqualifyPrompt'))
    if (reason === null) return
    const { ok, json } = await call(base, 'PATCH', { action: 'disqualify', entry_id: place.entry_id, reason })
    if (!ok) toast.error(String(json.error || t('actionError')))
    else toast.success(t('disqualified'))
    reload()
  }

  async function reinstate(place: HydratedPlace) {
    const { ok, json } = await call(base, 'PATCH', { action: 'reinstate', entry_id: place.entry_id })
    if (!ok) toast.error(String(json.error || t('actionError')))
    reload()
  }

  async function share(): Promise<string | null> {
    if (shareUrl) return shareUrl
    if (draw.shared && !window.confirm(t('confirmReshare'))) return null
    const { ok, json } = await call(base, 'PATCH', { action: 'share' })
    if (!ok || typeof json.url !== 'string') {
      toast.error(String(json.error || t('actionError')))
      return null
    }
    setShareUrl(json.url)
    reload()
    return json.url
  }

  function announcement(url: string | null) {
    return winnerAnnouncement(
      campaignName,
      currentWinners.map((p) => ({ name: p.entry?.contact?.name ?? null, phone: p.entry?.contact?.phone ?? null })),
      url,
    )
  }

  async function shareOnWhatsApp() {
    // Open the window first (inside the click) so pop-up blockers allow it.
    const win = window.open('about:blank', '_blank')
    const url = await share()
    if (!url) {
      win?.close()
      return
    }
    const href = `https://wa.me/?text=${encodeURIComponent(announcement(url))}`
    if (win) win.location.assign(href)
    else window.location.assign(href)
  }

  async function copyAnnouncement() {
    const url = await share()
    if (!url) return
    await navigator.clipboard.writeText(announcement(url))
    toast.success(t('copied'))
  }

  async function present() {
    const win = window.open('about:blank', '_blank')
    const url = await share()
    if (!url) {
      win?.close()
      return
    }
    if (win) win.location.assign(`${url}?reveal=1`)
  }

  async function unshare() {
    const { ok, json } = await call(base, 'PATCH', { action: 'unshare' })
    if (!ok) toast.error(String(json.error || t('actionError')))
    setShareUrl(null)
    reload()
  }

  return (
    <section className="space-y-3 rounded-xl border border-border bg-card p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-medium">
          {t('drawHeading', { winners: draw.winners_count ?? 1, backups: draw.backups_count ?? 0 })}
        </h3>
        <span className="text-xs text-muted-foreground">{new Date(draw.drawn_at).toLocaleString()}</span>
      </div>

      <ol className="space-y-2">
        {draw.places.map((place) => (
          <PlaceRow
            key={place.entry_id}
            place={place}
            canAct={closed}
            busy={busy}
            onDisqualify={() => void disqualify(place)}
            onReinstate={() => void reinstate(place)}
            onNotify={() => void notify(place.entry_id)}
          />
        ))}
      </ol>

      <dl className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
        <div>{t('poolSize', { count: draw.pool_size })}</div>
        <div className="break-all sm:col-span-2">
          {t('hash')}: {draw.pool_hash}
        </div>
        {draw.note ? <div className="sm:col-span-2">{draw.note}</div> : null}
      </dl>

      <div className="space-y-2 border-t border-border pt-3">
        <p className="text-xs font-medium">{t('shareTitle')}</p>
        <p className="text-xs text-muted-foreground">{t('shareHint')}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => void shareOnWhatsApp()}>
            {t('shareWhatsApp')}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void copyAnnouncement()}>
            {t('copyAnnouncement')}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void present()}>
            {t('present')}
          </Button>
          {draw.shared && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void unshare()}>
              {t('unshare')}
            </Button>
          )}
        </div>
        {shareUrl && <p className="break-all text-xs text-muted-foreground">{shareUrl}</p>}
      </div>

      {closed && unnotified.length > 0 ? (
        <div className="space-y-2 border-t border-border pt-3">
          <p className="text-xs text-muted-foreground">{t('notifyHint')}</p>
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <Label htmlFor={`tpl-${draw.id}`}>{t('template')}</Label>
              <Input id={`tpl-${draw.id}`} value={template} onChange={(e) => setTemplate(e.target.value)} />
            </div>
            <div className="w-24">
              <Label htmlFor={`lang-${draw.id}`}>{t('language')}</Label>
              <Input id={`lang-${draw.id}`} value={language} onChange={(e) => setLanguage(e.target.value)} />
            </div>
            <Button size="sm" disabled={busy} onClick={() => void notify(null)}>
              {t('notifyAll', { count: unnotified.length })}
            </Button>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={nameParam} onChange={(e) => setNameParam(e.target.checked)} />
            {t('nameParam')}
          </label>
        </div>
      ) : null}
    </section>
  )
}

function PlaceRow({
  place,
  canAct,
  busy,
  onDisqualify,
  onReinstate,
  onNotify,
}: {
  place: HydratedPlace
  canAct: boolean
  busy: boolean
  onDisqualify: () => void
  onReinstate: () => void
  onNotify: () => void
}) {
  const t = useTranslations('Campaigns.winner')
  const answers = Object.values(place.entry?.answers ?? {})
  const badge =
    place.role === 'winner'
      ? place.promoted
        ? t('roleMovedUp')
        : t('roleWinner')
      : place.role === 'backup'
        ? t('roleBackup')
        : t('roleDisqualified')
  const badgeClass =
    place.role === 'winner'
      ? 'bg-emerald-500/15 text-emerald-400'
      : place.role === 'backup'
        ? 'bg-sky-500/15 text-sky-400'
        : 'bg-red-500/15 text-red-400'

  return (
    <li className={`rounded-lg border border-border p-3 ${place.role === 'disqualified' ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">#{place.rank}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${badgeClass}`}>{badge}</span>
        <span className="font-medium">{place.entry?.contact?.name || t('unknownContact')}</span>
        <span className="text-muted-foreground">{place.entry?.contact?.phone ?? maskMobile(null)}</span>
        <span className="ml-auto flex gap-2">
          {canAct && place.role === 'winner' && !place.notification && (
            <Button size="sm" variant="outline" disabled={busy} onClick={onNotify}>
              {t('notify')}
            </Button>
          )}
          {canAct && place.role !== 'disqualified' && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={onDisqualify}>
              {t('disqualify')}
            </Button>
          )}
          {canAct && place.role === 'disqualified' && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={onReinstate}>
              {t('reinstate')}
            </Button>
          )}
        </span>
      </div>
      {answers.length > 0 && (
        <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
          {answers.map((a) => (
            <li key={a.label}>
              <span className="text-foreground">{a.label}:</span> {a.value}
            </li>
          ))}
        </ul>
      )}
      {place.entry?.created_at && (
        <p className="mt-1 text-xs text-muted-foreground">
          {t('enteredAt', { date: new Date(place.entry.created_at).toLocaleString() })}
        </p>
      )}
      {place.disqualified_reason && (
        <p className="mt-1 text-xs text-red-400">{t('disqualifiedReason', { reason: place.disqualified_reason })}</p>
      )}
      {place.notification && (
        <p className="mt-1 text-xs text-emerald-400">
          {t('notifiedAt', {
            date: new Date(place.notification.notified_at).toLocaleString(),
            template: place.notification.template_name,
          })}
        </p>
      )}
    </li>
  )
}
