import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { asJsonError, loadOwnedCampaign } from '@/lib/campaigns/access'
import { DEFAULT_BACKUPS, drawRanked } from '@/lib/campaigns/draw'
import {
  drawRulesFor,
  drawsNotReadyResponse,
  hydrateDraws,
  isDrawSchemaError,
  loadDrawInputs,
  poolSummary,
  type DrawRow,
} from '@/lib/campaigns/draw-server'
import { appendEntryEvent } from '@/lib/campaigns/events'

function hasCorrectAnswer(campaign: { settings?: { correct_answer?: { field_key?: string; value?: string } } }) {
  const c = campaign.settings?.correct_answer
  return Boolean(c?.field_key && c.value)
}

/**
 * GET: the draw audit trail with every ranked place, plus how many
 * entries qualify under the rules (with and without the correct-answer
 * rule) and how many each rule keeps out.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await getCurrentAccount()
    const { id } = await params
    const campaign = await loadOwnedCampaign(ctx, id)

    const inputs = await loadDrawInputs(ctx.supabase, ctx.accountId, campaign.id)
    const withCorrect = hasCorrectAnswer(campaign)

    const { data: draws, error } = await ctx.supabase
      .from('campaign_draws')
      .select('*')
      .eq('campaign_id', campaign.id)
      .eq('account_id', ctx.accountId)
      .order('drawn_at', { ascending: false })
    if (error) {
      if (isDrawSchemaError(error)) return drawsNotReadyResponse()
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    return NextResponse.json({
      status: campaign.status,
      campaign_name: campaign.name,
      has_correct_answer: withCorrect,
      required_fields: inputs.requiredFieldKeys,
      pool: poolSummary(inputs, drawRulesFor(campaign, inputs.requiredFieldKeys, false)),
      pool_correct_only: withCorrect ? poolSummary(inputs, drawRulesFor(campaign, inputs.requiredFieldKeys, true)) : null,
      draws: await hydrateDraws(ctx.supabase, ctx.accountId, (draws ?? []) as DrawRow[]),
    })
  } catch (err) {
    return asJsonError(err) ?? toErrorResponse(err)
  }
}

/**
 * POST { winners?, backups?, correct_only?, note? }: run a ranked draw.
 * Admins only, and only once the campaign is Closed.
 *
 * Rules first (Completed, not a test, every required answer given, one
 * ticket per person, and the correct answer when correct_only), then a
 * crypto-random ranking of winners + backups. Entry time plays no part.
 * Nothing is sent to anyone: notifying winners is a separate action.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireRole('admin')
    const { id } = await params
    const campaign = await loadOwnedCampaign(ctx, id)
    if (campaign.status !== 'closed') {
      return NextResponse.json({ error: 'Close the campaign before drawing winners.' }, { status: 400 })
    }
    const body = (await request.json().catch(() => ({}))) as {
      note?: unknown
      winners?: unknown
      backups?: unknown
      correct_only?: unknown
    }
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 500) : null
    const winners = Number(body.winners ?? 1)
    const backups = body.backups === undefined ? DEFAULT_BACKUPS : Number(body.backups)
    if (!Number.isInteger(winners) || winners < 1) {
      return NextResponse.json({ error: 'Choose at least 1 winner.' }, { status: 400 })
    }
    if (!Number.isInteger(backups) || backups < 0) {
      return NextResponse.json({ error: 'Backups must be 0 or more.' }, { status: 400 })
    }
    const correctOnly = body.correct_only === undefined ? hasCorrectAnswer(campaign) : body.correct_only === true

    const inputs = await loadDrawInputs(ctx.supabase, ctx.accountId, campaign.id)
    const rules = drawRulesFor(campaign, inputs.requiredFieldKeys, correctOnly)
    const result = drawRanked(inputs.entries, { winners, backups, rules })
    if (!result) {
      return NextResponse.json(
        { error: 'No entries meet the draw rules (Completed, not a test, all required answers given).' },
        { status: 400 },
      )
    }

    const { excluded, ...stored } = result
    const { data: draw, error } = await ctx.supabase
      .from('campaign_draws')
      .insert({
        campaign_id: campaign.id,
        account_id: ctx.accountId,
        drawn_by: ctx.userId,
        method: 'random',
        note,
        ...stored,
        rules: {
          completed_only: true,
          exclude_test: true,
          required_fields: rules.requiredFieldKeys ?? [],
          one_per_person: true,
          correct_answer_only: Boolean(rules.correctAnswer),
          requested_winners: winners,
          requested_backups: backups,
        },
        excluded,
      })
      .select('*')
      .single()
    if (error) {
      if (isDrawSchemaError(error)) return drawsNotReadyResponse()
      return NextResponse.json({ error: error.message }, { status: 500 })
    }

    // Note each place on its entry's timeline.
    await Promise.all(
      result.ranked_entry_ids.map((entryId, i) => {
        const entry = inputs.entries.find((e) => e.id === entryId)
        const rank = i + 1
        const role = rank <= result.winners_count ? 'winner' : 'backup'
        return ctx.supabase
          .from('campaign_entries')
          .update({
            metadata: appendEntryEvent(entry?.metadata ?? null, {
              type: role === 'winner' ? 'winner_drawn' : 'backup_drawn',
              label: `Drawn #${rank} (${role}, not yet notified)`,
              detail: `draw ${draw.id}`,
            }),
            updated_at: new Date().toISOString(),
          })
          .eq('id', entryId)
          .eq('account_id', ctx.accountId)
      }),
    )

    return NextResponse.json({ draw }, { status: 201 })
  } catch (err) {
    return asJsonError(err) ?? toErrorResponse(err)
  }
}
