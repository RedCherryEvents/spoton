// Winner display helpers with no Node imports, so the browser can use
// them too (the admin share button builds the announcement text).

import { maskMobile } from './display'

/** Masked number for public display (same as the campaign overview). */
export const maskPhone = maskMobile

/** "Thabo Nkosi" → "Thabo N."; empty → null. */
export function publicName(name: string | null | undefined): string | null {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return null
  if (parts.length === 1) return parts[0]
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`
}

export interface AnnouncedWinner {
  name: string | null
  phone: string | null
}

/** The WhatsApp announcement: campaign, numbered winners (masked), link. */
export function winnerAnnouncement(campaignName: string, winners: AnnouncedWinner[], url?: string | null): string {
  const lines = winners.map((w, i) => `${i + 1}. ${publicName(w.name) ?? 'Winner'} (${maskPhone(w.phone)})`)
  return [
    `🎉 ${campaignName}: the winners are in!`,
    '',
    ...lines,
    '',
    'Congratulations! Winners will be contacted directly on WhatsApp.',
    url ? `See how the winners were drawn: ${url}` : null,
  ]
    .filter((l) => l !== null)
    .join('\n')
}
