import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { asJsonError, loadOwnedCampaign } from '@/lib/campaigns/access'
import { appendEntryEvent } from '@/lib/campaigns/events'
import { appOrigin, generateReportToken } from '@/lib/campaigns/share'
import { drawsNotReadyResponse, isDrawSchemaError, rankedIds, type DrawRow } from '@/lib/campaigns/draw-server'

/**
 * PATCH a draw. Admins only.
 *   { action: 'disqualify', entry_id, reason }  strike a place out; the next backup moves up
 *   { action: 'reinstate', entry_id }           undo a disqualification
 *   { action: 'share' }                         create (or replace) the public results link
 *   { action: 'unshare' }                       turn the public link off
 * The ranking itself never changes.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; drawId: string }> },
) {
  try {
    const ctx = await requireRole('admin')
    const { id, drawId } = await params
    const campaign = await loadOwnedCampaign(ctx, id)
    const body = (await request.json().catch(() => null)) as
      | { action?: unknown; entry_id?: unknown; reason?: unknown }
      | null
    const action = typeof body?.action === 'string' ? body.action : ''

    const { data: draw, error } = await ctx.supabase
      .from('campaign_draws')
      .select('*')
      .eq('id', drawId)
      .eq('campaign_id', campaign.id)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (error) {
      if (isDrawSchemaError(error)) return drawsNotReadyResponse()
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    if (!draw) return NextResponse.json({ error: 'Draw not found.' }, { status: 404 })
    const row = draw as DrawRow

    if (action === 'share' || action === 'unshare') {
      const token = action === 'share' ? generateReportToken() : null
      const { error: upErr } = await ctx.supabase
        .from('campaign_draws')
        .update(
          token
            ? { share_token_hash: token.hash, shared_at: new Date().toISOString() }
            : { share_token_hash: null, shared_at: null },
        )
        .eq('id', row.id)
        .eq('account_id', ctx.accountId)
      if (upErr) {
        if (isDrawSchemaError(upErr)) return drawsNotReadyResponse()
        return NextResponse.json({ error: upErr.message }, { status: 500 })
      }
      return NextResponse.json({
        ok: true,
        url: token ? `${appOrigin(request).replace(/\/+$/, '')}/draw/${token.token}` : null,
      })
    }

    if (action !== 'disqualify' && action !== 'reinstate') {
      return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
    }
    const entryId = typeof body?.entry_id === 'string' ? body.entry_id : ''
    if (!rankedIds(row).includes(entryId)) {
      return NextResponse.json({ error: 'That entry is not one of this draw’s places.' }, { status: 400 })
    }
    const reason =
      typeof body?.reason === 'string' && body.reason.trim() ? body.reason.trim().slice(0, 300) : 'Not specified'

    const disqualified = { ...(row.disqualified ?? {}) }
    if (action === 'disqualify') {
      disqualified[entryId] = { reason, at: new Date().toISOString(), by: ctx.userId } as {
        reason: string
        at: string
      }
    } else {
      delete disqualified[entryId]
    }

    const { error: upErr } = await ctx.supabase
      .from('campaign_draws')
      .update({ disqualified })
      .eq('id', row.id)
      .eq('account_id', ctx.accountId)
    if (upErr) {
      if (isDrawSchemaError(upErr)) return drawsNotReadyResponse()
      return NextResponse.json({ error: upErr.message }, { status: 500 })
    }

    const { data: entry } = await ctx.supabase
      .from('campaign_entries')
      .select('id, metadata')
      .eq('id', entryId)
      .eq('account_id', ctx.accountId)
      .maybeSingle()
    if (entry) {
      await ctx.supabase
        .from('campaign_entries')
        .update({
          metadata: appendEntryEvent(entry.metadata as Record<string, unknown> | null, {
            type: action === 'disqualify' ? 'winner_disqualified' : 'winner_reinstated',
            label: action === 'disqualify' ? `Disqualified from draw: ${reason}` : 'Reinstated in draw',
            detail: `draw ${row.id}`,
          }),
          updated_at: new Date().toISOString(),
        })
        .eq('id', entryId)
        .eq('account_id', ctx.accountId)
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    return asJsonError(err) ?? toErrorResponse(err)
  }
}
