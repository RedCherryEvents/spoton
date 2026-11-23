# SpotOn: "Hi" got no reply (23 Nov 2026)

## Cause

The automations were running, but they were set up to stay silent:

- **"Hi" / "Hey":** the Universal Welcome sends only once per contact (the
  "SPOT ON welcomed" tag). Both test numbers already had the tag, so each
  greeting ended at the "already welcomed" step without sending anything.
- **Menu buttons:** two of the three led nowhere. WINICC2027 – ICC points at a
  campaign that ended on 15 Oct and had no closed message. BMWTEST2026 points
  at a campaign still in Draft.

## Changes (applied to production data, approved 23 Nov)

Backup of the previous settings: `docs/greeting-fix-2026-11-23/backup-before.json`.

1. **New automation, "SPOT ON — Greeting menu":** a keyword_match on hi, hello,
   hey, hallo, menu and start (exact match: the whole message or its first word).
   It sends the campaign menu every time, then adds the welcomed tag. Other free
   text still gets the welcome only once.
2. **Universal Welcome menu buttons:** now **SAVE – OUTsurance** and
   **SHARE – Share a Coke**, both live campaigns. ICC (ended) and BMW (draft)
   were removed.
3. **ICC2027 closed message:** "Thanks for your interest! The ICC2027
   competition has closed. Send Hi to see what's running now."

## Verified

The routing was checked with the app's keyword matcher against the live keyword
settings: greetings go to the Greeting menu, the two buttons go to their
campaigns, and "his" and "this is great" do not trigger the menu.

Live test, 23 Nov at 09:03:09 UTC: "Hi" got the menu at 09:03:14 (about 5 s,
the first message after about 13 minutes idle).

## Open items (Meta account, not SpotOn)

- **Payment method error (141006):** blocks business-initiated messages
  (broadcasts and templates). Add a working payment method in Meta Business
  settings.
- **Business verification and display name approval are pending.** The number
  stays at 250 conversations a day until they are approved.

## Update: BMW button added (23 Nov)

A third button, **BMW – Test Drive**, was added to both the Universal Welcome
and the Greeting menu. Backup: `docs/greeting-fix-2026-11-23/backup-before-bmw-button.json`.
A tap routes to the BMW automation.

**BMW campaign set live (approved 23 Nov):** status changed from Draft to Active,
with no start or end date. Backup: `docs/greeting-fix-2026-11-23/backup-before-bmw-live.json`.
The app's entry check now reports all three menu campaigns (BMW, OUTsurance,
Share a Coke) as open to the public.
