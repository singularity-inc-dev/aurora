import { HttpError, str } from './http.js'
import type { Principal } from './auth.js'
import { normalizeClaim, outsideClaims } from './core/index.js'
import { queued, readJob, running } from './jobs.js'
import { chatSay, notesFor, noteSave, viewId } from './space.js'
import type { Store } from './store.js'
import { LEARNED } from './space.js'

/**
 * What any coding agent can ask Aurora through the helper's MCP server ("aurora-agent.mjs mcp"): Claude Code, Codex, Cursor, Gemini CLI and
 * others that speak MCP. Read, write a note, say something, and write a draft. There is no approve, merge, go, stop or spend here:
 * those stay with people, on the screen.
 */
export async function useTool(store: Store, me: Principal, name: string, a: Record<string, unknown>): Promise<string> {
  const agent = me.agentId ? await store.agent(me.agentId) : null; if (!agent) throw new HttpError(401, 'sign_in', 'Connect this agent on the Agents page first.')
  const project = viewId(agent), jobs = (await store.tasks(me.projectId)).filter(t => t.card && t.outcome === null && viewId(t) === project), open = jobs.filter(t => queued(t) || running(t) || t.ready_state === 'ready')
  const word = (t: (typeof jobs)[number]) => (running(t) ? 'running' : queued(t) ? 'in line' : t.ready_state === 'ready' ? 'finished, waiting for a decision' : t.ready_state ? 'stopped' : 'draft')
  if (name === 'jobs') return open.map(t => `- ${t.title} (${t.owner}, ${word(t)}): ${t.card!.outcome} Files: ${t.claims.join(', ')}`).join('\n') || 'No open jobs in this project.'
  if (name === 'check_files') {
    const want = (Array.isArray(a.paths) ? a.paths : []).filter((x): x is string => typeof x === 'string').map(x => normalizeClaim(x)).filter((x): x is string => !!x).slice(0, 50); if (!want.length) throw new HttpError(400, 'bad_paths', 'Name the files or folders you want to change.')
    const hit = open.map(t => ({ t, on: want.filter(w => outsideClaims([w], t.claims).length === 0 || t.claims.some(c => outsideClaims([c], [w]).length === 0)) })).filter(x => x.on.length)
    return hit.length ? `Wait or ask first. These files belong to open jobs:\n${hit.map(({ t, on }) => `- ${on.join(', ')}: "${t.title}" by ${t.owner}, ${word(t)}`).join('\n')}` : 'Free. No open job in Aurora changes these files.'
  }
  if (name === 'read_notes') return notesFor(await store.rows(me.projectId, ['note']), project).map(n => `# ${n.title}\n${n.body}`).join('\n\n') || 'There are no shared notes yet.'
  if (name === 'add_note') { const title = str(a.title, 80), body = str(a.body, 6000); if (!title || !body || title === LEARNED) throw new HttpError(400, 'bad_note', 'A note needs a title and some words.'); await noteSave(store, me, { project, title, body }); return 'Saved. Every agent in this project reads it before it starts.' }
  if (name === 'tell_team') { const text = str(a.text, 1000); if (!text) throw new HttpError(400, 'bad_message', 'Write a message of up to 1000 characters.'); await chatSay(store, me, project, text, `agent:${agent.id}`); return 'Sent to the team chat in Aurora.' }
  if (name === 'draft_job') { const t = await readJob(store, me, { ask: a.what, project }); return `Hardy read it and wrote the card "${t.title}". Nothing has started: ${me.name} has to open Aurora and press Go.` }
  throw new HttpError(404, 'no_tool', 'Aurora has no tool with that name.')
}
