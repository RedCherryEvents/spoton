#!/usr/bin/env node
// Make the chosen language reach every customer message, in place.
//
//   node scripts/apply-language-everywhere.mjs           # dry run (reads only)
//   node scripts/apply-language-everywhere.mjs --apply   # write (backup first)
//
// What it changes, and nothing else:
//   1. Every automation step whose English wording matches a SPOT ON
//      preset message (campaign questions, retries, confirmations, the
//      "Join the SPOT ON channel" closing) gets that message's
//      translations. Steps are updated in place: ids, order, on/off,
//      triggers and open reply waits are untouched.
//   2. "SPOT ON — Greeting menu" also fires on greetings in each language
//      (sawubona, molo, dumela, haai, …).
//   3. Campaigns whose duplicate / not-open replies match the preset get
//      those replies in each language (settings.translations).
//
// Unlike the setup-* scripts it never sets anything to draft or off,
// so it is safe on live campaigns. Needs Node 22.18+ and .env.local.

import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { bmwSteps, GREETING_MENU } from '../src/lib/campaigns/presets/spoton-campaigns.ts'
import { shareACokeSteps, SHARE_A_COKE_CAMPAIGN } from '../src/lib/campaigns/presets/share-a-coke.ts'
import { outsuranceSteps } from '../src/lib/campaigns/presets/outsurance.ts'
import { keywordTextMatches } from '../src/lib/automations/keyword-match.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(path.join(root, 'package.json'))
const { createClient } = require('@supabase/supabase-js')
const APPLY = process.argv.includes('--apply')
const fail = (m) => {
  console.error(`\n✖ ${m}`)
  process.exit(1)
}

const env = { ...process.env }
for (const line of fs.readFileSync(path.join(root, '.env.local'), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
  if (m && env[m[1]] === undefined) env[m[1]] = m[2].trim().replace(/^"|"$/g, '')
}
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

console.log(APPLY ? 'Mode: APPLY (in place; nothing switched off)' : 'Mode: dry run (pass --apply to write)')

// ---- 1. English wording → translations, from the presets
const WORDING_KEYS = ['text', 'body', 'retry_text']
const dictionary = new Map()
const norm = (v) => String(v ?? '').replace(/\r\n/g, '\n').trim()
function collect(steps) {
  for (const s of steps) {
    const t = s.step_config?.translations
    if (t) {
      for (const key of WORDING_KEYS) {
        const english = s.step_config[key]
        if (typeof english !== 'string') continue
        const perLang = {}
        for (const [code, variant] of Object.entries(t)) if (variant?.[key]) perLang[code] = variant[key]
        if (Object.keys(perLang).length) dictionary.set(`${key}\u0000${norm(english)}`, perLang)
      }
    }
    collect(s.branches?.yes ?? [])
    collect(s.branches?.no ?? [])
  }
}
collect(shareACokeSteps('x'))
collect(outsuranceSteps('x'))
collect(bmwSteps('x'))
console.log(`${dictionary.size} preset messages have translations`)

// The account: the one that owns the Greeting menu.
const { data: greetingRows } = await db.from('automations').select('*').eq('name', GREETING_MENU.name)
if (greetingRows?.length !== 1) fail(`expected one "${GREETING_MENU.name}", found ${greetingRows?.length ?? 0}`)
const greeting = greetingRows[0]
const accountId = greeting.account_id

const { data: automations } = await db
  .from('automations')
  .select('id, name, is_active, trigger_type, trigger_config')
  .eq('account_id', accountId)
const { data: steps } = await db
  .from('automation_steps')
  .select('*')
  .in('automation_id', automations.map((a) => a.id))

const stepUpdates = []
for (const step of steps) {
  const cfg = step.step_config ?? {}
  const translations = JSON.parse(JSON.stringify(cfg.translations ?? {}))
  let changed = false
  for (const key of WORDING_KEYS) {
    if (typeof cfg[key] !== 'string') continue
    const perLang = dictionary.get(`${key}\u0000${norm(cfg[key])}`)
    if (!perLang) continue
    for (const [code, text] of Object.entries(perLang)) {
      if (translations[code]?.[key] === text) continue
      translations[code] = { ...(translations[code] ?? {}), [key]: text }
      changed = true
    }
  }
  if (changed) {
    const auto = automations.find((a) => a.id === step.automation_id)
    stepUpdates.push({ step, auto, config: { ...cfg, translations } })
  }
}
for (const u of stepUpdates) {
  const preview = norm(u.step.step_config.text ?? u.step.step_config.body ?? u.step.step_config.retry_text).slice(0, 60)
  console.log(`• ${u.auto?.name ?? u.step.automation_id} — ${u.step.step_type}: "${preview}…"`)
}
console.log(`${stepUpdates.length} steps will get translations`)

// ---- 2. Greeting keywords in every language
const currentKeywords = (greeting.trigger_config?.keywords ?? []).map(String)
const lower = new Set(currentKeywords.map((k) => k.toLowerCase()))
const addKeywords = GREETING_MENU.keywords.filter((k) => !lower.has(k.toLowerCase()))
for (const a of automations) {
  if (a.id === greeting.id || !a.is_active || a.trigger_type !== 'keyword_match') continue
  for (const k of addKeywords) {
    if (keywordTextMatches(a.trigger_config ?? {}, k)) fail(`active automation "${a.name}" already fires on "${k}"`)
  }
}
console.log(addKeywords.length ? `Greeting menu: add ${addKeywords.join(', ')}` : 'Greeting menu: keywords already complete')

// ---- 3. Campaign duplicate / not-open replies
const { data: campaigns } = await db.from('campaigns').select('id, name, code, settings').eq('account_id', accountId)
const settingsUpdates = []
const presetSettings = SHARE_A_COKE_CAMPAIGN.settings
for (const c of campaigns ?? []) {
  if (c.code !== SHARE_A_COKE_CAMPAIGN.code) continue
  const s = c.settings ?? {}
  const translations = JSON.parse(JSON.stringify(s.translations ?? {}))
  let changed = false
  for (const key of ['duplicate_message', 'closed_message']) {
    if (norm(s[key]) !== norm(presetSettings[key])) {
      console.log(`  (skip ${c.name} ${key}: English wording was edited, translate it by hand)`)
      continue
    }
    for (const [code, variant] of Object.entries(presetSettings.translations)) {
      if (!variant[key] || translations[code]?.[key] === variant[key]) continue
      translations[code] = { ...(translations[code] ?? {}), [key]: variant[key] }
      changed = true
    }
  }
  if (changed) settingsUpdates.push({ campaign: c, settings: { ...s, translations } })
}
console.log(`${settingsUpdates.length} campaign(s) get translated duplicate / not-open replies`)

if (!APPLY) process.exit(0)

const dir = path.join(root, 'docs', 'language-everywhere')
fs.mkdirSync(dir, { recursive: true })
const backup = path.join(dir, `before-${Date.now()}.json`)
fs.writeFileSync(
  backup,
  JSON.stringify(
    {
      steps: stepUpdates.map((u) => u.step),
      greeting: { id: greeting.id, trigger_config: greeting.trigger_config },
      campaigns: settingsUpdates.map((u) => ({ id: u.campaign.id, settings: u.campaign.settings })),
    },
    null,
    1,
  ),
)
console.log('backup →', path.relative(root, backup))

for (const u of stepUpdates) {
  const res = await db.from('automation_steps').update({ step_config: u.config }).eq('id', u.step.id)
  if (res.error) fail(`step ${u.step.id}: ${res.error.message} (backup has the originals)`)
}
console.log(`✔ ${stepUpdates.length} steps translated`)

if (addKeywords.length) {
  const res = await db
    .from('automations')
    .update({
      trigger_config: { ...greeting.trigger_config, keywords: [...currentKeywords, ...addKeywords] },
      description: GREETING_MENU.description,
    })
    .eq('id', greeting.id)
  if (res.error) fail(`greeting menu: ${res.error.message}`)
  console.log('✔ greeting keywords added')
}

for (const u of settingsUpdates) {
  const res = await db.from('campaigns').update({ settings: u.settings }).eq('id', u.campaign.id)
  if (res.error) fail(`campaign ${u.campaign.name}: ${res.error.message}`)
  console.log(`✔ ${u.campaign.name}: translated replies saved`)
}
