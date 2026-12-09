import { createHash, randomInt } from 'node:crypto'
import { parseAnswers } from './answers'
import { isCorrectAnswer } from './display'

export { maskPhone, publicName, winnerAnnouncement } from './draw-public'

// Winner draws for competitions.
//
// Two stages, always in this order:
//   1. Rules: only entries that finished everything the campaign asks
//      for go into the pool (see EXCLUSION_REASONS). One ticket per
//      person, so entering early, late or many times changes nothing.
//   2. Random: the pool is sorted by entry id (not by time) and shuffled
//      with crypto.randomInt. The first `winners` places win; the next
//      `backups` are reserves, in order, if a winner can't claim.
//
// The pool, its hash and every random index are stored with the draw
// (campaign_draws), so anyone can later re-run the shuffle and check it.

export interface DrawCandidate {
  id: string
  status: string
  contact_id?: string | null
  created_at?: string | null
  answers?: unknown
  metadata?: Record<string, unknown> | null
}

export interface DrawRules {
  /** Field keys that must have an answer (the campaign's required fields). */
  requiredFieldKeys?: string[]
  /** When set, only entries with the correct answer go in the pool. */
  correctAnswer?: { field_key: string; value: string } | null
  /** One ticket per contact (default true). */
  onePerContact?: boolean
}

export const EXCLUSION_REASONS = [
  'not_completed',
  'test',
  'missing_answers',
  'wrong_answer',
  'repeat_entry',
] as const
export type ExclusionReason = (typeof EXCLUSION_REASONS)[number]

/** Why an entry is not in the pool, or null when it is eligible (ignoring repeats). */
export function exclusionReason(entry: DrawCandidate, rules: DrawRules = {}): ExclusionReason | null {
  if (entry.status !== 'completed') return 'not_completed'
  if (entry.metadata?.test === true) return 'test'
  const answers = parseAnswers(entry.answers)
  for (const key of rules.requiredFieldKeys ?? []) {
    if (!String(answers[key]?.value ?? '').trim()) return 'missing_answers'
  }
  const correct = rules.correctAnswer
  if (correct?.field_key && correct.value) {
    if (!isCorrectAnswer(answers[correct.field_key]?.value, correct.value)) return 'wrong_answer'
  }
  return null
}

export interface DrawPool {
  /** Eligible entry ids, sorted. */
  ids: string[]
  /** How many entries each rule kept out. */
  excluded: Record<ExclusionReason, number>
}

/**
 * Apply the rules. With onePerContact, a person with several qualifying
 * entries keeps one ticket (their first); the rest count as repeat_entry.
 */
export function buildDrawPool(entries: DrawCandidate[], rules: DrawRules = {}): DrawPool {
  const excluded = Object.fromEntries(EXCLUSION_REASONS.map((r) => [r, 0])) as Record<ExclusionReason, number>
  const qualifying: DrawCandidate[] = []
  for (const entry of entries) {
    const reason = exclusionReason(entry, rules)
    if (reason) excluded[reason] += 1
    else qualifying.push(entry)
  }

  let kept = qualifying
  if (rules.onePerContact !== false) {
    const byContact = new Map<string, DrawCandidate>()
    kept = []
    // Earliest first, so the ticket is the person's first qualifying entry.
    const ordered = [...qualifying].sort(
      (a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) || a.id.localeCompare(b.id),
    )
    for (const entry of ordered) {
      const key = entry.contact_id
      if (!key) {
        kept.push(entry)
        continue
      }
      if (byContact.has(key)) {
        excluded.repeat_entry += 1
        continue
      }
      byContact.set(key, entry)
      kept.push(entry)
    }
  }

  return { ids: kept.map((e) => e.id).sort(), excluded }
}

/** Completed, non-test entry ids, sorted (no other rules). */
export function eligiblePoolIds(entries: DrawCandidate[], rules: DrawRules = { onePerContact: false }): string[] {
  return buildDrawPool(entries, rules).ids
}

/** sha256 of the sorted ids joined by "," (hex). */
export function poolHash(sortedIds: string[]): string {
  return createHash('sha256').update(sortedIds.join(',')).digest('hex')
}

export const MAX_WINNERS = 50
export const MAX_BACKUPS = 20
export const DEFAULT_BACKUPS = 2

export interface RankedDrawResult {
  pool_entry_ids: string[]
  pool_size: number
  pool_hash: string
  /** Index chosen at each step of the shuffle (see rankFromIndices). */
  random_indices: number[]
  /** Rank 1 first: winners, then backups. */
  ranked_entry_ids: string[]
  winners_count: number
  backups_count: number
  /** Same as random_indices[0] / ranked_entry_ids[0], for older readers. */
  random_index: number
  winner_entry_id: string
}

/**
 * Re-create the ranking from the stored pool and indices: at step i,
 * take remaining[indices[i]] out of the remaining ids. Anyone can run
 * this against a stored draw to check it.
 */
export function rankFromIndices(poolIds: string[], indices: number[]): string[] {
  const remaining = [...poolIds]
  const ranked: string[] = []
  for (const index of indices) {
    if (!Number.isInteger(index) || index < 0 || index >= remaining.length) {
      throw new Error(`random index ${index} out of range 0..${remaining.length - 1}`)
    }
    ranked.push(remaining.splice(index, 1)[0])
  }
  return ranked
}

/**
 * Draw `winners` + `backups` places, ranked, without repeats. If the pool
 * is smaller than that, everyone in it is ranked. `pick` is injectable for
 * tests; in production it is crypto.randomInt (cryptographically secure).
 */
export function drawRanked(
  entries: DrawCandidate[],
  options: { winners?: number; backups?: number; rules?: DrawRules } = {},
  pick: (max: number) => number = (max) => randomInt(max),
): (RankedDrawResult & { excluded: DrawPool['excluded'] }) | null {
  const winners = clampInt(options.winners, 1, MAX_WINNERS, 1)
  const backups = clampInt(options.backups, 0, MAX_BACKUPS, DEFAULT_BACKUPS)
  const { ids, excluded } = buildDrawPool(entries, options.rules)
  if (ids.length === 0) return null

  const places = Math.min(winners + backups, ids.length)
  const indices: number[] = []
  for (let i = 0; i < places; i++) indices.push(pick(ids.length - i))
  const ranked = rankFromIndices(ids, indices)

  return {
    pool_entry_ids: ids,
    pool_size: ids.length,
    pool_hash: poolHash(ids),
    random_indices: indices,
    ranked_entry_ids: ranked,
    winners_count: Math.min(winners, ranked.length),
    backups_count: Math.max(0, ranked.length - winners),
    random_index: indices[0],
    winner_entry_id: ranked[0],
    excluded,
  }
}

/** One winner, kept for callers of the original single draw. */
export function drawWinner(
  entries: DrawCandidate[],
  pick: (max: number) => number = (max) => randomInt(max),
) {
  const result = drawRanked(entries, { winners: 1, backups: 0, rules: { onePerContact: false } }, pick)
  if (!result) return null
  return {
    pool_entry_ids: result.pool_entry_ids,
    pool_size: result.pool_size,
    pool_hash: result.pool_hash,
    random_index: result.random_index,
    winner_entry_id: result.winner_entry_id,
  }
}

export type PlaceRole = 'winner' | 'backup' | 'disqualified'

export interface DrawPlace {
  rank: number
  entry_id: string
  role: PlaceRole
  /** True for a backup that moved up into a winning place. */
  promoted: boolean
}

/**
 * Who currently holds each place. Disqualified entries drop out; the
 * best-ranked backups move up so there are always `winnersCount`
 * winners while backups last.
 */
export function resolvePlaces(
  rankedIds: string[],
  winnersCount: number,
  disqualifiedIds: Iterable<string> = [],
): DrawPlace[] {
  const out = new Set(disqualifiedIds)
  let winnersSoFar = 0
  return rankedIds.map((entry_id, i) => {
    const rank = i + 1
    if (out.has(entry_id)) return { rank, entry_id, role: 'disqualified' as const, promoted: false }
    if (winnersSoFar < winnersCount) {
      winnersSoFar += 1
      return { rank, entry_id, role: 'winner' as const, promoted: rank > winnersCount }
    }
    return { rank, entry_id, role: 'backup' as const, promoted: false }
  })
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.floor(n)))
}
