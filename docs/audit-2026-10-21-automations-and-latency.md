# SpotOn audit: unexpected questions and slow WhatsApp replies (21 Oct 2026)

Read-only audit. Nothing in production was changed. The evidence comes from
the code and from read-only queries against the production Supabase project
(`SPOTON`, eu-central-1) and the Vercel project (`spoton-crm`).

Note: the app is **Next.js 16 on Vercel + Supabase**, not React/Vite.

---

## Issue 1: customers are asked for their name, email and company

### Root cause (confirmed)

The questions come from SpotOn itself, not from Meta. They are sent by an
**active Flow called "Lead capture"**, created on 10 Sep 2026 from the
built-in flow template `lead_capture` (`src/lib/flows/templates.ts:228`).

| Flow | Status | Trigger | Runs |
|---|---|---|---|
| Lead capture | **active** | `first_inbound_message` (every brand-new contact) | 6 |
| FAQ bot | active | keyword contains `faq` / `question` / `info` | 0 |
| Welcome menu | draft | keyword `Hi` | 0 |

The flow sends: "Welcome! I'll ask a few quick questions…" → "What's your
name?" → "What's your work email?" → "What's your company name?" → hand-off.
`flow_run_events` show it sending all of these to real contacts (14 Sep and
21 Oct).

### Why it breaks campaigns

1. **It runs before campaign automations.** Flows are checked before
   automations in the webhook (`src/app/api/whatsapp/webhook/route.ts:791`).
   A first-time contact who texts `WINICC2027` starts Lead capture, and the
   flow "consumes" the message. That **suppresses every keyword automation**,
   so the campaign welcome never sends.
2. **It holds the contact until it finishes.** While a run is active, every
   next message is treated as an answer. On 21 Oct at 08:49 a customer sent
   `WINICC27` and got "Almost done — what's your company name?" instead of the
   campaign.
3. **One contact is stuck right now.** A run has been active since 21 Oct
   08:45, waiting on "What's your name?". Whatever this contact sends next,
   including a campaign keyword, will be swallowed.
4. **Inside flows, keyword vs. first-message precedence is decided by creation
   date** (`src/lib/flows/engine.ts:356-381`, oldest first). A catch-all flow
   can beat a keyword flow. Commit `99bea11` fixed this for automations, but
   not for flows.

### Second cause of swallowed campaign messages

**"SPOTON — Universal Welcome"** (`new_message_received`) sends a buttons
message (WINICC2027 / WINCOKE / BMW) with **"wait for reply" turned on**, but
there are no steps after the buttons. The customer's next message is used as
the answer to that wait. The run then ends with nothing to do, and the
campaign keyword automation never fires.

Evidence: on 21 Oct at 08:53:54 a customer sent `WINICC2027` straight after the
welcome buttons. No automation replied, and a human answered 326 s later.

### Other checks

- **Duplicate triggers:** keyword and New Message Received both fired before
  13 Oct (4-message bursts in the data). This is already fixed by commit
  `99bea11`. No duplicates since then.
- **Inbound idempotency:** OK. Messages are upserted with
  `ON CONFLICT (conversation_id, message_id) DO NOTHING`. Replays exit before
  any automation runs (`webhook/route.ts:698-740`).
- **AI auto-reply:** not configured (the `ai_config` table is empty), so it is
  not a source of messages or delay.
- **Automation templates:** none of them ask for name, email or company.
- **Risk:** the FAQ bot flow matches *contains* `info` or `question`. Any
  campaign message containing those words would start the FAQ bot and
  suppress the campaign automations.

---

## Issue 2: slow replies

### Measured (production data, 25 Sep to 21 Oct, 90 inbound → reply pairs)

| Metric | Value |
|---|---|
| First automated reply, median | **8.6 s** |
| First automated reply, p90 | 18.5 s |
| Automation engine start after the customer sends, median | **5.7 s** (before any send) |
| Each extra send in a sequence | 1.2–2.8 s |
| Full welcome → instructions → CTA sequence | 10–18 s |
| Cases over 60 s | only **human** replies, where no automation answered (see Issue 1) |

So automated replies are slow (8–18 s), but not 60 s. The "60 seconds or more"
cases are messages that **no automation answered**, because Lead capture or
the welcome wait swallowed them. Someone then replied by hand minutes later.

### Root cause (confirmed): Vercel and Supabase are in different regions

- Vercel functions: **`iad1` (Washington DC)**, from the project's
  `functionDefaultRegions`.
- Supabase: **`eu-central-1` (Frankfurt)**.

Every database call crosses the Atlantic, which takes about 200–300 ms per
round trip (seen in the gaps between `flow_run_events`).

- The webhook makes about **19 sequential database calls** before the first
  send: config, contact, conversation, message count, insert, unread bump,
  reopen, broadcast reply check, flow run, flow match, wait lookup, ownership
  check and automations fetch (per trigger type), context hydrate, log insert
  and steps fetch.
- Each send step makes about 4 more calls: contact, config, message insert and
  conversation update.

19 × ~250 ms ≈ 5 s, which matches the measured 5.7 s engine start.

### Ruled out

- **Slow ack to Meta:** no. The webhook returns 200 straight away and does the
  work in `after()`.
- **AI call:** no. AI is not configured.
- **Retry loops:** no. The only retry is a phone-number-variant retry on a
  Meta rejection.
- **Polling or cron delays:** no. Reply waits are resumed by the inbound
  webhook. Note that no cron is scheduled in Vercel, so `wait` (delay) steps
  and reply-wait timeouts are never processed. This is a latent problem, and
  no current automation uses a delay step.
- **"Delivered" status:** OK. Outbound messages are stored as `sent`, and only
  Meta's status webhook moves them to `delivered` or `read`.

### Limitation

Vercel runtime logs were not pulled, so the split of the 5.7 s between Meta's
webhook delivery (usually under 1 s) and our processing is estimated by
counting database calls, not measured per request.

---

## Proposed fixes (not applied, waiting for approval)

**Your configuration (these change automations you set up, so they need your OK):**

1. Set the **Lead capture** flow to draft, and end the one stuck run.
2. **Universal Welcome:** turn off "wait for reply" on its buttons step. A tap
   on `WINICC2027` then reaches the WINICC2027 keyword automation.
3. Move Vercel functions to **`fra1`** (next to Supabase). This is a project
   setting or a `regions` entry in config, not new infrastructure. Expected
   result: about 10–20 ms per database call, and a first reply in about 2–3 s.

**Code (small, with tests):**

4. Flows: check keyword flows before `first_inbound_message` flows, so a
   campaign keyword always wins.
5. Let a campaign keyword escape a pending reply wait when the wait has no
   further steps, and ignore reply waits that have already expired.
6. Cut sequential database calls in the webhook: run independent lookups in
   parallel, fetch active automations once for all trigger types, and drop the
   duplicate contact ownership check on the webhook path.
7. Optional: schedule `/api/automations/cron` and `/api/flows/cron`. Per-minute
   schedules need Vercel Pro or an external scheduler.

---

## Applied (5 Nov 2026)

**Already done on 26 Oct (commit `7a0c5b5`):** Lead capture set to draft, Universal
Welcome rebuilt (sends once per contact, no reply wait), expired reply waits no longer
capture messages, keyword automations beat first-message flows.

**This change (tests: 1064 passing; typecheck and build clean; not yet deployed):**

| Fix | Files |
|---|---|
| Keyword flows always beat first-message flows, whatever their creation order | `src/lib/flows/engine.ts` |
| A reply wait with no steps after it is released instead of swallowing the next message | `src/lib/automations/engine.ts`, webhook route |
| Webhook: parse, reply-context lookup and first-message count run together; unread bump, reopen, broadcast-reply flag and routing load run together; automations fetched once for all trigger types; duplicate contact ownership query skipped | `src/app/api/whatsapp/webhook/route.ts`, `src/lib/automations/inbound-routing.ts`, `src/lib/automations/engine.ts` |
| Automation context lookups and the log insert run together | `src/lib/automations/engine.ts` |
| Every send: contact and config loaded together, message row and conversation summary written together | `src/lib/whatsapp/engine-send-base.ts`, both `meta-send.ts` files |
| Functions run in `fra1` (Frankfurt), next to Supabase `eu-central-1` | `vercel.json` |

**Sequential database round trips (keyword message from a returning contact):**

| | Before | After |
|---|---|---|
| Before the first send | ~19 | ~11 |
| Per send | 4 | 2 |
| Cost of one round trip | ~250 ms (Washington DC → Frankfurt) | ~5–15 ms (same region, expected) |

The expected first reply is about 1–3 s, mostly Meta's own webhook delivery and send API.
This is an estimate. The after figure must be measured once deployed, using the same query
as the audit.

**Not done:** scheduling the automation/flow cron endpoints (optional item 7).

---

## Deployment and outage (20 Nov 2026)

- The changes above shipped in commit `d0af348` and went to production on 5 Nov
  (functions in `fra1`). Redeployed on 20 Nov, also in `fra1`.
- **Outage:** the SPOTON Supabase project was paused (status `INACTIVE`). It was
  restored on 20 Nov. While it was paused, inbound WhatsApp messages could not be
  stored and no automation could reply.
- **Likely cause:** the last message of any kind arrived on 2 Nov. Free-plan
  Supabase projects pause after about a week without activity. With live
  campaigns running, put the project on a paid plan so it cannot pause again.
- **Reply time, measured.** Before: Washington DC functions, 163 automated replies
  from 25 Sep to 2 Nov. After: Frankfurt functions, live test on 20 Nov from
  08:56 UTC.

  | | Before | After |
  |---|---|---|
  | First automated reply, warm | median 8.6 s (p90 12.2 s) | **2.6 s, 2.7 s** |
  | First reply right after the database restore (cold start) | – | 8.3 s |
  | Each extra message in a sequence | ~2.0 s | **~1.0 s** |

  The test was "Hi", then a tap on SAVE – OUTsurance, then an answer. Each message
  got exactly one reply, no flow started, and the delivered/read statuses came from
  Meta's status webhook. OUTsurance's "What's your name?" is that campaign's own
  configured question; the old Lead capture flow did not run. Times are measured
  from Meta's message timestamp, which is whole seconds, so they can read up to 1 s
  high. Warm replies now meet the 2–5 s target.
- **Remaining limitation:** the first message after the function or database has
  been idle can still take around 8 s (cold start).
