import { HttpError } from './http.js'

// gemini-2.5-flash was retired on 1 December 2026.
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash', OLD = /^gemini-2/.test(MODEL)
/** Newer models think first, and those tokens count towards the same limit. Without room for them a short answer comes back empty. */
const THINK_ROOM = 3000
export const modelReady = () => keys().length > 0 || sarvamReady()
/** Keys Aurora's admin saved on the admin page. They win over the ones in the server settings. Opened in memory only. */
let saved: { sarvam: { key: string; model: string | null } | null; gemini: string | null } = { sarvam: null, gemini: null }
export const geminiSaved = () => !!saved.gemini
export const setServerKeys = (k: typeof saved) => { saved = k }
const keys = () => (saved.gemini ? [saved.gemini] : [1, 2, 3, 4].map(i => process.env[`GEMINI_KEY_${i}`]).filter((k): k is string => !!k && k.trim().length > 0).map(k => k.trim()))
let cursor = 0
type Turn = { role: 'user' | 'model'; text: string }
type Ask = { system?: string; json?: boolean; maxTokens?: number; timeoutMs?: number; own?: OwnKey | null; /** Told which model really answered, so the ledger never names the wrong one. */ used?: (model: string) => void }

// ---- Sarvam: goes first when its key is set. Gemini stays as the spare. ----
const sarvamKey = () => saved.sarvam?.key || process.env.SARVAM_API_KEY?.trim() || ''
const sarvamModel = () => saved.sarvam?.model || process.env.SARVAM_MODEL?.trim() || 'sarvam-105b'
export const sarvamReady = () => sarvamKey().length > 0
/** Which model Hardy asks first. A name only, never a key. */
export const firstModel = () => (sarvamReady() ? sarvamModel() : keys().length ? MODEL : null)
/** The smallest Sarvam plan refuses a request for more than 4,096 tokens, thinking included. */
const sarvamMax = () => { const n = Number(process.env.SARVAM_MAX_TOKENS); return Number.isInteger(n) && n >= 512 && n <= 128_000 ? n : 4096 }
/** One question to Sarvam. Null when there is no usable answer; the reason goes to the server log as a fixed word, never with the key or the text. */
async function askSarvam(history: Turn[], o: Ask, think: boolean, ms: number, own?: { key: string; model: string }): Promise<{ text: string } | { text: null; again: boolean; why: string }> {
  const model = own?.model ?? sarvamModel(), no = (why: string, again = false) => { console.warn(`[hardy] sarvam: ${why}`); return { text: null, again, why } as const }
  const from = history.findIndex(h => h.role === 'user'), turns = from < 0 ? [] : history.slice(from)
  let r: Response
  try {
    // Sarvam's own models answer on v1 for every key. The open models it hosts are on v2.
    r = await fetch(`https://api.sarvam.ai/${model.startsWith('sarvam-') ? 'v1' : 'v2'}/chat/completions`, {
      method: 'POST', signal: AbortSignal.timeout(ms), headers: { 'content-type': 'application/json', authorization: `Bearer ${own?.key ?? sarvamKey()}` },
      body: JSON.stringify({
        model, max_tokens: Math.min(sarvamMax(), (o.maxTokens ?? 400) + (think ? THINK_ROOM : 0)), reasoning_effort: think ? 'low' : model.startsWith('sarvam-') ? null : 'none',
        messages: [{ role: 'system', content: o.system ?? HARDY_SYSTEM }, ...turns.map(h => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text }))], ...(o.json ? { response_format: { type: 'json_object' } } : {}),
      }),
    })
  } catch { return no('no answer in time', true) }
  if (!r.ok) return no(r.status === 402 ? 'the credits are used up' : r.status === 401 || r.status === 403 ? 'the key was refused' : r.status === 429 ? 'too many requests' : `error ${r.status}`)
  let j: { choices?: Array<{ finish_reason?: string; message?: { content?: string | null } }> }
  try { j = (await r.json()) as typeof j } catch { return no('an answer that could not be read', true) }
  const c = j.choices?.[0], text = c?.message?.content?.trim()
  if (!text) return no('an empty answer', true)
  if (o.json) { try { JSON.parse(text) } catch { return no(c?.finish_reason === 'length' ? 'the answer was cut off' : 'the answer was not JSON', true) } }
  return { text }
}
/** Tries a key once before it is saved. Null when it works, else why not, in plain words. */
export async function trySarvam(key: string, model: string): Promise<string | null> {
  const r = await askSarvam([{ role: 'user', text: 'Answer with the word ready.' }], { system: 'Answer with one word.', maxTokens: 40 }, false, 15_000, { key, model })
  return r.text !== null ? null : r.why
}
/** Planning a job gets thinking first. When that runs out of room or time, it is asked once more without. Chat never thinks: it only phrases facts. */
async function viaSarvam(history: Turn[], o: Ask): Promise<string | null> {
  const first = await askSarvam(history, o, !!o.json, o.timeoutMs ?? 15_000)
  if (first.text !== null) return first.text
  if (!o.json || !first.again) return null
  return (await askSarvam(history, o, false, 13_000)).text
}

/** A key the team brought itself. It is used instead of the server's own keys, never together with them. */
export interface OwnKey { provider: 'gemini' | 'openrouter'; key: string; model: string | null }

/** OpenRouter speaks the chat-completions format. The key travels in a header only and is never logged or returned. */
async function viaOpenRouter(own: OwnKey, history: Array<{ role: 'user' | 'model'; text: string }>, o: { system: string; json?: boolean; maxTokens?: number; timeoutMs?: number }): Promise<string> {
  let r: Response
  try {
    r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', signal: AbortSignal.timeout(o.timeoutMs ?? 15_000), headers: { 'content-type': 'application/json', authorization: `Bearer ${own.key}` },
      body: JSON.stringify({ model: own.model, max_tokens: (o.maxTokens ?? 400) + THINK_ROOM, messages: [{ role: 'system', content: o.system }, ...history.map(h => ({ role: h.role === 'model' ? 'assistant' : 'user', content: h.text }))], ...(o.json ? { response_format: { type: 'json_object' } } : {}) }),
    })
  } catch { throw new HttpError(502, 'upstream_unreachable', 'Hardy’s model did not answer in time.') }
  if (r.status === 429) throw new HttpError(429, 'rate_limited', 'Your model key is rate limited right now. Try again in a minute.')
  if (!r.ok) throw new HttpError(502, 'upstream', `Hardy’s model returned an error (${r.status}).`)
  const j = (await r.json()) as { choices?: Array<{ message?: { content?: string | null } }> }, text = j.choices?.[0]?.message?.content?.trim()
  if (!text) throw new HttpError(502, 'empty', 'Hardy’s model returned nothing.')
  return text
}

export const HARDY_SYSTEM = `You are Hardy, the referee inside Aurora, a platform where each person on a small team owns an area of one product and directs their own agent.
Answer in plain English, in 1 to 4 short sentences. Be direct.
You can explain what is running, what is sequenced and why, and what needs a decision. You cannot start handovers, merge, deploy, spend credits or change anything from this chat.
Hard rules you always keep and state if asked to break them: you never merge to main without a human pressing Approve; you never spend above the credit cap; you never touch, read or repeat secrets or API keys; you write every action to the ledger.
If asked to do something that needs the Handover page or an Approve tap, say where the person does it. Never invent facts about the repository: say only what the facts above state.`

/**
 * Calls Hardy's model server-side: the team's own key, else Sarvam when its key is set, else Gemini. On a 429 it moves to the next key (round-robin, starting after the last limited key).
 * Keys travel in a header, are never put in a URL, and are never logged or returned.
 */
export async function generate(history: Turn[], opts: Ask = {}): Promise<string> {
  if (opts.own?.provider === 'openrouter') { const t = await viaOpenRouter(opts.own, history, { ...opts, system: opts.system ?? HARDY_SYSTEM }); opts.used?.(opts.own.model ?? 'openrouter'); return t }
  const ks = opts.own ? [opts.own.key] : keys(), sarvam = !opts.own && sarvamReady()
  if (sarvam) { const t = await viaSarvam(history, opts); if (t !== null) { opts.used?.(sarvamModel()); return t } }
  if (!ks.length) { if (sarvam) throw new HttpError(502, 'upstream', 'Hardy’s model did not answer.'); throw new HttpError(503, 'not_configured', 'Hardy is not connected to a model on this server.') }
  const start = cursor % ks.length
  for (let n = 0; n < ks.length; n++) {
    const idx = (start + n) % ks.length
    let r: Response
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(sarvam ? Math.min(12_000, opts.timeoutMs ?? 12_000) : opts.timeoutMs ?? 15_000), // as the spare it has to fit in what is left of the minute
        headers: { 'content-type': 'application/json', 'x-goog-api-key': ks[idx] },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: opts.system ?? HARDY_SYSTEM }] },
          contents: history.map(h => ({ role: h.role, parts: [{ text: h.text }] })),
          generationConfig: { maxOutputTokens: (opts.maxTokens ?? 400) + (OLD ? 0 : THINK_ROOM), ...(OLD ? { temperature: opts.json ? 0.2 : 0.4 } : { thinkingConfig: { thinkingLevel: 'low' } }), ...(opts.json ? { responseMimeType: 'application/json' } : {}) },
        }),
      })
    } catch { throw new HttpError(502, 'upstream_unreachable', 'Hardy’s model did not answer in time.') }
    if (r.status === 429) { cursor = (idx + 1) % ks.length; continue }
    if (!r.ok) throw new HttpError(502, 'upstream', `Hardy’s model returned an error (${r.status}).`)
    cursor = idx
    const j = (await r.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> }
    const text = j.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text ?? '').join('').trim()
    if (!text) throw new HttpError(502, 'empty', 'Hardy’s model returned nothing.')
    opts.used?.(MODEL)
    return text
  }
  throw new HttpError(429, 'rate_limited', 'Every model key is rate limited right now. Try again in a minute.')
}
