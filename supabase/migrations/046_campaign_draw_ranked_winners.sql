-- ============================================================
-- 046_campaign_draw_ranked_winners.sql
--
-- Winner draws pick several places at once: N winners plus backups,
-- ranked 1..N+backups (e.g. 3 winners + 2 backups = 5 places). The
-- rules applied, the counts each rule kept out, and every random index
-- are stored so the ranking can be re-checked from the pool.
--
-- Also:
--   * disqualified: places an admin struck out (the next backup moves up)
--   * campaign_draw_notifications: one row per notified winner, so
--     several winners of one draw can each be notified exactly once
--   * share_token_hash: a public results link for the audience
-- Idempotent. Older single-winner draws keep working (1 winner, 0 backups).
-- ============================================================

ALTER TABLE campaign_draws
  ADD COLUMN IF NOT EXISTS winners_count INTEGER NOT NULL DEFAULT 1 CHECK (winners_count > 0),
  ADD COLUMN IF NOT EXISTS backups_count INTEGER NOT NULL DEFAULT 0 CHECK (backups_count >= 0),
  -- Rank 1 first. NULL on draws made before this migration (= [winner_entry_id]).
  ADD COLUMN IF NOT EXISTS ranked_entry_ids JSONB,
  -- Index picked at each step of the shuffle (see rankFromIndices).
  ADD COLUMN IF NOT EXISTS random_indices JSONB,
  -- The eligibility rules used, and how many entries each kept out.
  ADD COLUMN IF NOT EXISTS rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS excluded JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- entry_id -> { reason, at, by }
  ADD COLUMN IF NOT EXISTS disqualified JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- sha256 of the public results token; NULL = not shared.
  ADD COLUMN IF NOT EXISTS share_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS shared_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_campaign_draws_share_token
  ON campaign_draws(share_token_hash) WHERE share_token_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS campaign_draw_notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  draw_id UUID NOT NULL REFERENCES campaign_draws(id) ON DELETE CASCADE,
  entry_id UUID NOT NULL REFERENCES campaign_entries(id),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  notified_by UUID NOT NULL REFERENCES auth.users(id),
  notified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  template_name TEXT NOT NULL,
  language TEXT,
  message_id TEXT,
  -- The unique pair is the claim: a second send for the same winner fails.
  UNIQUE (draw_id, entry_id)
);

CREATE INDEX IF NOT EXISTS idx_campaign_draw_notifications_draw
  ON campaign_draw_notifications(draw_id);

ALTER TABLE campaign_draw_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS campaign_draw_notifications_select ON campaign_draw_notifications;
DROP POLICY IF EXISTS campaign_draw_notifications_insert ON campaign_draw_notifications;
DROP POLICY IF EXISTS campaign_draw_notifications_update ON campaign_draw_notifications;
DROP POLICY IF EXISTS campaign_draw_notifications_delete ON campaign_draw_notifications;
CREATE POLICY campaign_draw_notifications_select ON campaign_draw_notifications FOR SELECT
  USING (is_account_member(account_id));
CREATE POLICY campaign_draw_notifications_insert ON campaign_draw_notifications FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));
CREATE POLICY campaign_draw_notifications_update ON campaign_draw_notifications FOR UPDATE
  USING (is_account_member(account_id, 'admin'));
-- Delete only releases a claim whose send failed (message_id still NULL).
CREATE POLICY campaign_draw_notifications_delete ON campaign_draw_notifications FOR DELETE
  USING (is_account_member(account_id, 'admin') AND message_id IS NULL);

NOTIFY pgrst, 'reload schema';
