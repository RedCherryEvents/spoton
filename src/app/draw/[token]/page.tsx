'use client'

import { Suspense, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { Loader2, Trophy } from 'lucide-react'
import { BrandLogo } from '@/components/brand-logo'

interface PublicDraw {
  campaign: { name: string; client: string | null }
  drawn_at: string
  pool_size: number
  pool_hash: string
  rules: { required_fields?: string[]; one_per_person?: boolean; correct_answer_only?: boolean }
  winners: { place: number; name: string; phone: string }[]
  backups: number
}

/**
 * Public winners page, opened from a WhatsApp share. With ?reveal=1 it
 * becomes a live reveal for a screen-share or video: each tap uncovers
 * the next winner, last place first.
 */
export default function PublicDrawPage() {
  return (
    <Suspense fallback={null}>
      <PublicDraw />
    </Suspense>
  )
}

function PublicDraw() {
  const params = useParams<{ token: string }>()
  const revealMode = useSearchParams().get('reveal') === '1'
  const [draw, setDraw] = useState<PublicDraw | null>(null)
  const [error, setError] = useState(false)
  const [shown, setShown] = useState(0)

  useEffect(() => {
    void fetch(`/api/public/draws/${params.token}`)
      .then(async (res) => {
        if (!res.ok) throw new Error()
        setDraw(await res.json())
      })
      .catch(() => setError(true))
  }, [params.token])

  if (error) {
    return (
      <div className="mx-auto max-w-lg px-6 py-24 text-center">
        <BrandLogo className="mx-auto h-8" />
        <p className="mt-8 text-sm text-muted-foreground">These results aren’t available. The link may have been turned off.</p>
      </div>
    )
  }
  if (!draw) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const total = draw.winners.length
  const visible = revealMode ? shown : total
  // Reveal last place first, so the top winner comes last.
  const isVisible = (place: number) => place > total - visible
  const rules = [
    'Completed every step of the campaign',
    draw.rules.required_fields?.length ? 'Answered every required question' : null,
    draw.rules.correct_answer_only ? 'Gave the correct answer' : null,
    draw.rules.one_per_person !== false ? 'One chance per person — entering early or late makes no difference' : null,
    'Test entries excluded',
  ].filter(Boolean) as string[]

  return (
    <div className="mx-auto max-w-2xl px-6 py-10">
      <header className="text-center">
        <BrandLogo className="mx-auto h-8" />
        <p className="mt-6 text-xs font-semibold tracking-[0.16em] text-primary">WINNERS</p>
        <h1 className="mt-2 text-2xl font-semibold">{draw.campaign.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Drawn {new Date(draw.drawn_at).toLocaleString()} · from {draw.pool_size} qualifying{' '}
          {draw.pool_size === 1 ? 'entry' : 'entries'}
        </p>
      </header>

      <ol className="mt-8 space-y-3">
        {draw.winners.map((w) => (
          <li
            key={w.place}
            className="flex items-center gap-4 rounded-xl border border-border bg-card px-5 py-4 transition-all duration-500"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
              {w.place === 1 ? <Trophy className="h-5 w-5" /> : <span className="font-semibold">{w.place}</span>}
            </span>
            {isVisible(w.place) ? (
              <div className="animate-in fade-in zoom-in-95">
                <p className="text-lg font-semibold">{w.name}</p>
                <p className="text-sm text-muted-foreground">{w.phone}</p>
              </div>
            ) : (
              <p className="text-lg font-semibold tracking-widest text-muted-foreground">• • • • •</p>
            )}
          </li>
        ))}
      </ol>

      {revealMode && visible < total ? (
        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={() => setShown((s) => s + 1)}
            className="rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
          >
            Reveal {total - visible === 1 ? 'the winner' : `place ${total - visible}`}
          </button>
        </div>
      ) : null}

      {draw.backups > 0 && (
        <p className="mt-4 text-center text-xs text-muted-foreground">
          {draw.backups} reserve {draw.backups === 1 ? 'entry was' : 'entries were'} also drawn in order, in case a
          winner can’t be confirmed.
        </p>
      )}

      <section className="mt-10 rounded-xl border border-border p-5 text-sm">
        <h2 className="font-medium">How the winners were chosen</h2>
        <p className="mt-2 text-muted-foreground">Only entries that met every rule went into the draw:</p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
          {rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className="mt-3 text-muted-foreground">
          The winners were then picked at random by a secure random-number generator. The full list of qualifying
          entries is recorded; its fingerprint is:
        </p>
        <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{draw.pool_hash}</p>
      </section>
      <p className="mt-6 text-center text-xs text-muted-foreground">Winners will be contacted directly on WhatsApp.</p>
    </div>
  )
}
