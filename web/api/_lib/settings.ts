import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { HttpError } from './http.js'
import { deriveKey, type Principal } from './auth.js'
import { normalizeClaim } from './core/index.js'
import { generate, type OwnKey } from './gemini.js'
import { appendLedger } from './ledger.js'
import type { Store } from './store.js'
import type { Project, ProjectSettings } from './types.js'

/** cap: 1500 credits is $30, what Claude Code's cost page gives as a heavy day for one developer (9 in 10 stay below it). */
export const LIMITS = { cap: 1500, tries: 3, lines: 400 }
export const settingsOf = (p: Project | null) => {
  const s = p?.settings ?? {}
  return {
    every: s.every ?? ('step' as const), rules: s.rules ?? [], areas: s.areas ?? [], limits: { ...LIMITS, ...s.limits },
    gmail: s.gmail ?? { on: true, pdf: true }, discord: s.discord ?? { on: false, pdf: true }, slack: s.slack ?? { on: false, pdf: true },
  }
}

// A Discord webhook link or a Slack bot token lets anyone post, so both are stored encrypted with a key made from AUTH_SECRET and never sent back.
const key = () => deriveKey('aurora-channel-secrets-v1')
export function seal(text: string): string {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(), iv), body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url')
}
export function unseal(sealed: string | null | undefined): string | null {
  if (!sealed) return null
  try {
    const b = Buffer.from(sealed, 'base64url'), d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12))
    d.setAuthTag(b.subarray(12, 28))
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8')
  } catch { return null } // AUTH_SECRET changed: the place has to be connected again
}
export const DISCORD_HOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d{5,30}\/[A-Za-z0-9_-]{20,120}$/
const SLACK_TOKEN = /^xoxb-[A-Za-z0-9-]{20,200}$/, SLACK_CHANNEL = /^[CG][A-Z0-9]{6,20}$/

export async function saveSettings(store: Store, me: Principal, change: (s: ProjectSettings) => ProjectSettings) {
  for (let i = 0; i < 8; i++) {
    const p = await store.project(me.projectId); if (!p) throw new HttpError(404, 'not_found', 'That space no longer exists.')
    const rev = p.settings?.rev ?? null, done = await store.swapSettings(me.projectId, { ...change(structuredClone(p.settings ?? {})), rev: (rev ?? 0) + 1 }, rev)
    if (done) return done
  }
  throw new HttpError(409, 'busy', 'Someone else changed the settings at the same moment. Try again.')
}
export const addRule = (s: ProjectSettings, text: string, from: string): ProjectSettings => {
  const rules = s.rules ?? []
  if (rules.some(r => r.text.toLowerCase() === text.toLowerCase())) return s
  return { ...s, rules: [...rules, { id: crypto.randomUUID().slice(0, 8), text, from, at: new Date().toISOString() }].slice(-50) }
}

/** The team's own model key, opened for one call. Null when there is none, or when AUTH_SECRET changed since it was saved. */
export function ownKey(p: Project | null): OwnKey | null { const h = p?.settings?.hardy, key = unseal(h?.secret); return h && key ? { provider: h.provider, key, model: h.model } : null }
/** What the screens may see of it: never the key. */
export const keyView = (p: Project | null) => { const h = p?.settings?.hardy; return h ? { provider: h.provider, last4: h.last4, model: h.model, by: h.by, at: h.at, works: !!unseal(h.secret) } : null }
const MODEL_ID = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]{1,80}$/i

/** One settings change. Rules are for everyone; places, limits and file owners are the admin's. */
export async function changeSettings(store: Store, me: Principal, b: Record<string, unknown>) {
  const o = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null)
  const say = (what: string) => appendLedger(store, { who: me.name, what, allowed_by: me.name, model: 'none', kind: 'manual', project_id: me.projectId })
  if (typeof b.addRule === 'string') {
    const text = b.addRule.trim().slice(0, 300); if (text.length < 3) throw new HttpError(400, 'bad_rule', 'Write the rule in a few words.')
    await saveSettings(store, me, s => addRule(s, text, me.name)); await say(`Added the rule "${text}"`); return
  }
  if (typeof b.dropRule === 'string') {
    let gone = ''
    await saveSettings(store, me, s => ({ ...s, rules: (s.rules ?? []).filter(r => { if (r.id === b.dropRule) { gone = r.text; return false } return true }) }))
    if (gone) await say(`Removed the rule "${gone}"`); return
  }
  if (me.role !== 'admin') throw new HttpError(403, 'not_admin', 'Only the admin can change this.')
  if (b.every === 'step' || b.every === 'end') { const every = b.every; await saveSettings(store, me, s => ({ ...s, every })); return }
  const lim = o(b.limits)
  if (lim) {
    const n = (v: unknown, lo: number, hi: number, name: string) => { const x = Number(v); if (!Number.isInteger(x) || x < lo || x > hi) throw new HttpError(400, 'bad_limit', `${name} must be a whole number from ${lo} to ${hi}.`); return x }
    const limits = { cap: n(lim.cap, 10, 20_000, 'Credits a job'), tries: n(lim.tries, 1, 10, 'Tries'), lines: n(lim.lines, 20, 5000, 'Lines') }
    await saveSettings(store, me, s => ({ ...s, limits })); await say(`Changed the limits: ${limits.cap} credits a job, ${limits.tries} tries, ${limits.lines} lines a step`); return
  }
  if (Array.isArray(b.areas)) {
    const names = new Set((await store.members(me.projectId)).map(m => m.name.toLowerCase())), repo = typeof b.project === 'string' && b.project !== 'first' ? b.project.slice(0, 80) : null, areas: Array<{ path: string; owner: string; repo?: string | null }> = []
    for (const a of b.areas.slice(0, 100)) {
      const x = o(a), path = typeof x?.path === 'string' && !/[*?]/.test(x.path) ? normalizeClaim(x.path) : null, owner = String(x?.owner ?? '').toLowerCase()
      if (!path) throw new HttpError(400, 'bad_area', 'Write a folder or file, like src/auth.')
      if (!names.has(owner)) throw new HttpError(400, 'bad_area', 'Pick a person in this team.')
      areas.push({ path, owner, ...(repo ? { repo } : {}) })
    }
    await saveSettings(store, me, s => ({ ...s, areas: [...(s.areas ?? []).filter(a => (a.repo ?? null) !== repo), ...areas] })); await say('Changed who owns which files'); return
  }
  const hk = o(b.hardyKey)
  if (hk) {
    if (hk.remove === true) { await saveSettings(store, me, s => ({ ...s, hardy: null })); await say("Removed the team's own model key for Hardy"); return }
    const provider = hk.provider === 'openrouter' ? 'openrouter' as const : hk.provider === 'gemini' ? 'gemini' as const : null, secret = String(hk.key ?? '').trim(), model = provider === 'openrouter' ? String(hk.model ?? '').trim() : null
    if (!provider) throw new HttpError(400, 'bad_provider', 'Pick Gemini or OpenRouter.')
    if (!/^[\x21-\x7e]{20,300}$/.test(secret) || (provider === 'openrouter' && !secret.startsWith('sk-or-'))) throw new HttpError(400, 'bad_key', provider === 'openrouter' ? 'That is not an OpenRouter key. It starts with sk-or-' : 'That does not look like a Gemini key. Copy the whole key from Google AI Studio.')
    if (provider === 'openrouter' && !MODEL_ID.test(model!)) throw new HttpError(400, 'bad_model', 'Write the model the way OpenRouter does, like maker/model-name.')
    // Tried once before it is saved, so a wrong key is found here and not in the middle of the night.
    try { await generate([{ role: 'user', text: 'Answer with the word ready.' }], { system: 'Answer with one word.', maxTokens: 20, timeoutMs: 15_000, own: { provider, key: secret, model } }) }
    catch (e) { if (!(e instanceof HttpError && e.code === 'rate_limited')) throw new HttpError(400, 'key_failed', `${provider === 'openrouter' ? 'OpenRouter' : 'Gemini'} did not accept that key${provider === 'openrouter' ? ' or model name' : ''}. Nothing was saved.`) }
    await saveSettings(store, me, s => ({ ...s, hardy: { provider, secret: seal(secret), last4: secret.slice(-4), model, by: me.name, at: new Date().toISOString() } })); await say(`Saved the team's own ${provider === 'openrouter' ? 'OpenRouter' : 'Gemini'} key for Hardy`); return
  }
  const ch = o(b.channel)
  if (ch && (ch.id === 'gmail' || ch.id === 'discord' || ch.id === 'slack')) {
    const id = ch.id
    let secret: string | null | undefined, room: string | null | undefined
    if (id === 'discord' && typeof ch.link === 'string') { const l = ch.link.trim(); if (!DISCORD_HOOK.test(l)) throw new HttpError(400, 'bad_link', 'That is not a Discord webhook link. It starts with https://discord.com/api/webhooks/'); secret = seal(l) }
    if (id === 'slack' && typeof ch.token === 'string') {
      const t = ch.token.trim(), c = String(ch.room ?? '').trim()
      if (!SLACK_TOKEN.test(t)) throw new HttpError(400, 'bad_token', 'That is not a Slack bot token. It starts with xoxb-')
      if (!SLACK_CHANNEL.test(c)) throw new HttpError(400, 'bad_channel', 'Paste the channel ID, like C0123ABCDEF. It is at the bottom of the channel details in Slack.')
      secret = seal(t); room = c
    }
    if (ch.disconnect === true) { secret = null; room = null }
    await saveSettings(store, me, s => {
      const cur = settingsOf({ settings: s } as Project)[id] as { on: boolean; pdf: boolean; secret?: string | null; channel?: string | null }
      const next = { ...cur, ...(typeof ch.on === 'boolean' ? { on: ch.on } : {}), ...(typeof ch.pdf === 'boolean' ? { pdf: ch.pdf } : {}), ...(secret !== undefined ? { secret, on: secret !== null } : {}), ...(room !== undefined ? { channel: room } : {}) }
      if (id !== 'gmail' && next.on && !next.secret) throw new HttpError(409, 'not_connected', `Connect ${id === 'slack' ? 'Slack' : 'Discord'} first.`)
      return { ...s, [id]: next }
    })
    if (secret !== undefined) await say(`${secret ? 'Connected' : 'Disconnected'} ${id === 'slack' ? 'Slack' : 'Discord'} for reports`)
    return
  }
  throw new HttpError(400, 'bad_request', 'Nothing to change.')
}
