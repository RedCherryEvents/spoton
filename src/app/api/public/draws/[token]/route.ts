import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { hashReportToken } from '@/lib/campaigns/share'
import { maskPhone, publicName } from '@/lib/campaigns/draw'
import { hydrateDraws, type DrawRow } from '@/lib/campaigns/draw-server'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'

/**
 * Public winner announcement for a shared draw. Shows first name +
 * initial and a masked number per winner, never answers or full
 * numbers. Backups are counted, not named.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const limited = checkRateLimit(`draw-public:${ip}`, RATE_LIMITS.invitationPeek)
  if (!limited.success) return rateLimitResponse(limited)
  if (!token || token.length < 20) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const db = supabaseAdmin()
  const { data: draw, error } = await db
    .from('campaign_draws')
    .select('*')
    .eq('share_token_hash', hashReportToken(token))
    .maybeSingle()
  if (error || !draw) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const { data: campaign } = await db
    .from('campaigns')
    .select('name, settings')
    .eq('id', draw.campaign_id)
    .eq('account_id', draw.account_id)
    .maybeSingle()
  if (!campaign) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const [hydrated] = await hydrateDraws(db, draw.account_id, [draw as DrawRow])
  const winners = hydrated.places
    .filter((p) => p.role === 'winner')
    .map((p, i) => ({
      place: i + 1,
      name: publicName(p.entry?.contact?.name) ?? 'Winner',
      phone: maskPhone(p.entry?.contact?.phone),
    }))

  return NextResponse.json(
    {
      campaign: {
        name: campaign.name,
        client: (campaign.settings as { client_name?: string } | null)?.client_name ?? null,
      },
      drawn_at: draw.drawn_at,
      pool_size: draw.pool_size,
      pool_hash: draw.pool_hash,
      rules: draw.rules ?? {},
      winners,
      backups: hydrated.places.filter((p) => p.role === 'backup').length,
    },
    { headers: { 'cache-control': 'no-store' } },
  )
}
