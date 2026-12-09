import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse, type AccountContext } from '@/lib/auth/account'
import { asJsonError, loadOwnedCampaign } from '@/lib/campaigns/access'
import { appendEntryEvent } from '@/lib/campaigns/events'
import { engineSendTemplate } from '@/lib/automations/meta-send'
import { drawsNotReadyResponse, isDrawSchemaError, placesFor, type DrawRow } from '@/lib/campaigns/draw-server'

interface NotifyOutcome {
  entry_id: string
  ok: boolean
  message_id?: string
  error?: string
}

/**
 * POST: notify drawn winners. Admins only; each winner at most once per draw.
 *
 * Body: { template_name, language?, params?, name_param?, entry_id? | all? }
 *   entry_id  one place (a winner, or a backup who moved up)
 *   all       every current winner not yet notified
 *   name_param  fill the template's {{1}} with the winner's first name
 *
 * Sends an approved WhatsApp template (the 24-hour window has usually
 * closed by draw time, so free text won't do). This is the only path
 * that contacts a winner. Backups are never contacted from here unless
 * they have moved up into a winning place.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; drawId: string }> },
) {
  try {
    const ctx = await requireRole('admin')
    const { id, drawId } = await params
    const campaign = await loadOwnedCampaign(ctx, id)
    if (campaign.status !== 'closed') {
      return NextResponse.json({ error: 'The campaign must be Closed to notify winners.' }, { status: 400 })
    }

    const body = (await request.json().catch(() => null)) as {
      template_name?: unknown
      language?: unknown
      params?: unknown
      name_param?: unknown
      entry_id?: unknown
      all?: unknown
    } | null
    const templateName = typeof body?.template_name === 'string' ? body.template_name.trim() : ''
    if (!templateName) {
      return NextResponse.json({ error: 'Pick the approved WhatsApp template to send.' }, { status: 400 })
    }
    const language = typeof body?.language === 'string' && body.language.trim() ? body.language.trim() : undefined
    const fixedParams = Array.isArray(body?.params)
      ? body.params.filter((p): p is string => typeof p === 'string')
      : undefined
    const nameParam = body?.name_param === true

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

    const winners = placesFor(draw as DrawRow).filter((p) => p.role === 'winner')
    let targets: string[]
    if (body?.all === true) {
      targets = winners.map((p) => p.entry_id)
    } else {
      const entryId = typeof body?.entry_id === 'string' ? body.entry_id : (draw as DrawRow).winner_entry_id
      if (!winners.some((p) => p.entry_id === entryId)) {
        return NextResponse.json(
          { error: 'Only a current winner can be notified. Disqualify a winner first to move a backup up.' },
          { status: 400 },
        )
      }
      targets = [entryId]
    }

    // A pre-046 single-winner draw already notified: don't send again.
    if ((draw as DrawRow).notified_at) {
      targets = targets.filter((t) => t !== (draw as DrawRow).winner_entry_id)
    }

    const results: NotifyOutcome[] = []
    for (const entryId of targets) {
      results.push(
        await notifyOne(ctx, {
          drawId: draw.id,
          entryId,
          templateName,
          language,
          params: fixedParams,
          nameParam,
        }),
      )
    }

    const schemaMissing = results.find((r) => r.error === 'schema')
    if (schemaMissing) return drawsNotReadyResponse()
    const sent = results.filter((r) => r.ok)
    const failed = results.filter((r) => !r.ok && r.error !== 'already')
    if (body?.all !== true && failed.length) {
      const status = failed[0].error?.startsWith('WhatsApp') ? 502 : 400
      return NextResponse.json({ error: failed[0].error }, { status })
    }
    if (body?.all !== true && sent.length === 0) {
      return NextResponse.json({ error: 'This winner has already been notified.' }, { status: 409 })
    }
    return NextResponse.json({ ok: failed.length === 0, sent: sent.length, failed, results })
  } catch (err) {
    return asJsonError(err) ?? toErrorResponse(err)
  }
}

async function notifyOne(
  ctx: AccountContext,
  args: {
    drawId: string
    entryId: string
    templateName: string
    language?: string
    params?: string[]
    nameParam: boolean
  },
): Promise<NotifyOutcome> {
  const { data: entry } = await ctx.supabase
    .from('campaign_entries')
    .select('id, contact_id, metadata, contact:contacts(name)')
    .eq('id', args.entryId)
    .eq('account_id', ctx.accountId)
    .maybeSingle()
  if (!entry?.contact_id) return { entry_id: args.entryId, ok: false, error: 'The winning entry has no contact.' }

  const { data: conversation } = await ctx.supabase
    .from('conversations')
    .select('id')
    .eq('account_id', ctx.accountId)
    .eq('contact_id', entry.contact_id)
    .maybeSingle()
  if (!conversation) return { entry_id: args.entryId, ok: false, error: "The winner's conversation was not found." }

  // Claim first: the unique (draw_id, entry_id) stops a second send.
  const { data: claim, error: claimErr } = await ctx.supabase
    .from('campaign_draw_notifications')
    .insert({
      draw_id: args.drawId,
      entry_id: args.entryId,
      account_id: ctx.accountId,
      notified_by: ctx.userId,
      template_name: args.templateName,
      language: args.language ?? null,
    })
    .select('id')
    .single()
  if (claimErr || !claim) {
    if (claimErr && isDrawSchemaError(claimErr)) return { entry_id: args.entryId, ok: false, error: 'schema' }
    return { entry_id: args.entryId, ok: false, error: 'already' }
  }

  const contactRaw = (Array.isArray(entry.contact) ? entry.contact[0] : entry.contact) as { name?: string } | null
  const firstName = String(contactRaw?.name ?? '').trim().split(/\s+/)[0] || 'there'
  const templateParams = args.nameParam ? [firstName, ...(args.params ?? [])] : args.params

  let messageId: string
  try {
    const sent = await engineSendTemplate({
      accountId: ctx.accountId,
      userId: ctx.userId,
      conversationId: conversation.id,
      contactId: entry.contact_id,
      templateName: args.templateName,
      language: args.language,
      params: templateParams,
    })
    messageId = sent.whatsapp_message_id
  } catch (err) {
    // Release the claim so it can be retried with a working template.
    await ctx.supabase.from('campaign_draw_notifications').delete().eq('id', claim.id)
    return {
      entry_id: args.entryId,
      ok: false,
      error: `WhatsApp did not accept the template: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  const now = new Date().toISOString()
  await ctx.supabase.from('campaign_draw_notifications').update({ message_id: messageId }).eq('id', claim.id)
  await ctx.supabase
    .from('campaign_entries')
    .update({
      metadata: appendEntryEvent(entry.metadata as Record<string, unknown> | null, {
        type: 'winner_notified',
        label: `Winner notified (template ${args.templateName})`,
        detail: messageId,
      }),
      updated_at: now,
    })
    .eq('id', entry.id)
    .eq('account_id', ctx.accountId)

  return { entry_id: args.entryId, ok: true, message_id: messageId }
}
