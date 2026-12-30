import { HttpError } from './http.js'

// gemini-2.5-flash was retired on 1 December 2026.
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash', OLD = /^gemini-2/.test(MODEL)
/** Newer models think first, and those tokens count towards the same limit. Without room for them a short answer comes back empty. */
const THINK_ROOM = 3000
export const modelReady = () => keys().length > 0
const keys = () => [1, 2, 3, 4].map(i => process.env[`GEMINI_KEY_${i}`]).filter((k): k is string => !!k && k.trim().length > 0).map(k => k.trim())
let cursor = 0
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
 * Calls Gemini server-side. On a 429 it moves to the next key (round-robin, starting after the last limited key).
 * Keys travel in a header, are never put in a URL, and are never logged or returned.
 */
export async function generate(history: Array<{ role: 'user' | 'model'; text: string }>, opts: { system?: string; json?: boolean; maxTokens?: number; timeoutMs?: number; own?: OwnKey | null } = {}): Promise<string> {
  if (opts.own?.provider === 'openrouter') return viaOpenRouter(opts.own, history, { ...opts, system: opts.system ?? HARDY_SYSTEM })
  const ks = opts.own ? [opts.own.key] : keys()
  if (!ks.length) throw new HttpError(503, 'not_configured', 'Hardy is not connected to a model on this server.')
  const start = cursor % ks.length
  for (let n = 0; n < ks.length; n++) {
    const idx = (start + n) % ks.length
    let r: Response
    try {
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
        method: 'POST', signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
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
    return text
  }
  throw new HttpError(429, 'rate_limited', 'Every model key is rate limited right now. Try again in a minute.')
}
