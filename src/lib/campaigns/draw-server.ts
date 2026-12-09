import type { SupabaseClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import type { Campaign, CampaignAnswerMap } from '@/types'
import { parseAnswers } from './answers'
import { isMissingRelationError } from './schema-error'
import {
  buildDrawPool,
  resolvePlaces,
  type DrawCandidate,
  type DrawPlace,
  type DrawRules,
  type ExclusionReason,
} from './draw'

// Loading and shaping winner draws on the server (admin routes and the
// public results page share this).

export const DRAWS_NOT_READY =
  'Ranked winner draws need migration 046 (supabase/migrations/046_campaign_draw_ranked_winners.sql). Apply it, then reload.'

/** A missing table or column: the draw migrations haven't been applied. */
export function isDrawSchemaError(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false
  return (
    isMissingRelationError(error) ||
    error.code === 'PGRST204' ||
    error.code === '42703' ||
    /column .* does not exist|Could not find the '.*' column/i.test(error.message ?? '')
  )
}

export function drawsNotReadyResponse(): NextResponse {
  return NextResponse.json({ error: DRAWS_NOT_READY }, { status: 503 })
}

export interface DrawInputs {
  entries: DrawCandidate[]
  requiredFieldKeys: string[]
}

export async function loadDrawInputs(db: SupabaseClient, accountId: string, campaignId: string): Promise<DrawInputs> {
  const [entriesRes, fieldsRes] = await Promise.all([
    db
      .from('campaign_entries')
      .select('id, status, contact_id, created_at, answers, metadata')
      .eq('campaign_id', campaignId)
      .eq('account_id', accountId),
    db
      .from('campaign_field_definitions')
      .select('key, required')
      .eq('campaign_id', campaignId)
      .eq('account_id', accountId),
  ])
  if (entriesRes.error) throw new Error(entriesRes.error.message)
  return {
    entries: (entriesRes.data ?? []) as DrawCandidate[],
    requiredFieldKeys: (fieldsRes.data ?? []).filter((f) => f.required).map((f) => String(f.key)),
  }
}

/** The rules a draw uses: required answers, one per person, and (optionally) correct answers only. */
export function drawRulesFor(campaign: Campaign, requiredFieldKeys: string[], correctOnly: boolean): DrawRules {
  const correct = campaign.settings?.correct_answer
  return {
    requiredFieldKeys,
    onePerContact: true,
    correctAnswer: correctOnly && correct?.field_key && correct.value ? correct : null,
  }
}

export function poolSummary(inputs: DrawInputs, rules: DrawRules) {
  const pool = buildDrawPool(inputs.entries, rules)
  return { eligible: pool.ids.length, excluded: pool.excluded as Record<ExclusionReason, number> }
}

export interface DrawRow {
  id: string
  campaign_id: string
  account_id: string
  drawn_at: string
  pool_size: number
  pool_hash: string
  pool_entry_ids: string[]
  random_index: number
  winner_entry_id: string
  note?: string | null
  winners_count?: number | null
  backups_count?: number | null
  ranked_entry_ids?: string[] | null
  random_indices?: number[] | null
  rules?: Record<string, unknown> | null
  excluded?: Record<string, number> | null
  disqualified?: Record<string, { reason?: string; at?: string }> | null
  share_token_hash?: string | null
  shared_at?: string | null
  // Single-winner notification (draws before migration 046)
  notified_at?: string | null
  notification_template?: string | null
}

export interface PlaceEntry {
  id: string
  created_at: string
  answers: CampaignAnswerMap
  contact: { name: string | null; phone: string | null } | null
}

export interface PlaceNotification {
  notified_at: string
  template_name: string
  message_id: string | null
}

export interface HydratedPlace extends DrawPlace {
  entry: PlaceEntry | null
  notification: PlaceNotification | null
  disqualified_reason: string | null
}

export function rankedIds(draw: DrawRow): string[] {
  return Array.isArray(draw.ranked_entry_ids) && draw.ranked_entry_ids.length
    ? draw.ranked_entry_ids
    : [draw.winner_entry_id]
}

export function placesFor(draw: DrawRow): DrawPlace[] {
  return resolvePlaces(rankedIds(draw), draw.winners_count ?? 1, Object.keys(draw.disqualified ?? {}))
}

/** Attach entries, contacts, notifications and current places to each draw. */
export async function hydrateDraws(db: SupabaseClient, accountId: string, draws: DrawRow[]) {
  const allIds = [...new Set(draws.flatMap(rankedIds))]
  const drawIds = draws.map((d) => d.id)
  const [entriesRes, notesRes] = await Promise.all([
    allIds.length
      ? db
          .from('campaign_entries')
          .select('id, answers, created_at, contact:contacts(name, phone)')
          .eq('account_id', accountId)
          .in('id', allIds)
      : Promise.resolve({ data: [] as unknown[], error: null }),
    drawIds.length
      ? db
          .from('campaign_draw_notifications')
          .select('draw_id, entry_id, notified_at, template_name, message_id')
          .eq('account_id', accountId)
          .in('draw_id', drawIds)
      : Promise.resolve({ data: [] as unknown[], error: null }),
  ])

  const entries = new Map<string, PlaceEntry>()
  for (const raw of (entriesRes.data ?? []) as Record<string, unknown>[]) {
    const contactRaw = Array.isArray(raw.contact) ? raw.contact[0] : raw.contact
    const contact = contactRaw as { name?: string | null; phone?: string | null } | null
    entries.set(String(raw.id), {
      id: String(raw.id),
      created_at: String(raw.created_at ?? ''),
      answers: parseAnswers(raw.answers),
      contact: contact ? { name: contact.name ?? null, phone: contact.phone ?? null } : null,
    })
  }
  // Older databases have no notifications table yet: treat as none.
  const notes = notesRes.error ? [] : ((notesRes.data ?? []) as Record<string, unknown>[])

  return draws.map((draw) => {
    const places: HydratedPlace[] = placesFor(draw).map((place) => {
      const note = notes.find((n) => n.draw_id === draw.id && n.entry_id === place.entry_id)
      const legacy =
        !note && draw.notified_at && place.entry_id === draw.winner_entry_id
          ? { notified_at: draw.notified_at, template_name: draw.notification_template ?? '', message_id: null }
          : null
      return {
        ...place,
        entry: entries.get(place.entry_id) ?? null,
        notification: note
          ? {
              notified_at: String(note.notified_at),
              template_name: String(note.template_name ?? ''),
              message_id: (note.message_id as string | null) ?? null,
            }
          : legacy,
        disqualified_reason: draw.disqualified?.[place.entry_id]?.reason ?? null,
      }
    })
    const { share_token_hash, ...rest } = draw
    return { ...rest, shared: Boolean(share_token_hash), places }
  })
}

export type HydratedDraw = Awaited<ReturnType<typeof hydrateDraws>>[number]
