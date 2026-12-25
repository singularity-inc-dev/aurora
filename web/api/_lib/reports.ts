import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import { mailReady, MailFailure, REASON_TEXT, sendMail } from './mailer.js'
import { settingsOf, unseal } from './settings.js'
import type { Store } from './store.js'
import type { Project, ReportRow, Task } from './types.js'

const cap = (s: string) => s.replace(/(^|[ '’.])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())
export const pdfName = (t: Pick<Task, 'title'>, r: Pick<ReportRow, 'step'>) => `${`${t.title} ${r.step}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'report'}.pdf`
/** The built-in PDF letters cover Western text only; anything else becomes a question mark instead of an error. */
const plain = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, '-').replace(/\u2026/g, '...').replace(/[^\x20-\x7e\xa0-\xff]/g, '?')
const CHECK = { pass: 'Passed', fail: 'Failed', waiting: 'Not run yet', you: 'For you to judge' } as const
const STEP = { done: 'Done', working: 'Building', again: 'Sent back', waiting: 'Not started' } as const

export async function reportPdf(project: Project, t: Task, r: ReportRow, agentName: (id: string | null) => string): Promise<string> {
  const doc = await PDFDocument.create(), regular = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold)
  doc.setTitle(plain(r.title)); doc.setAuthor('Aurora')
  const W = 595, H = 842, M = 56, ink = rgb(0.08, 0.08, 0.08), soft = rgb(0.4, 0.4, 0.4), green = rgb(0.04, 0.48, 0.21), red = rgb(0.75, 0.16, 0.16)
  let page = doc.addPage([W, H]), y = H - M
  const room = (h: number) => { if (y - h < M) { page = doc.addPage([W, H]); y = H - M } }
  const wrap = (s: string, f: PDFFont, size: number, w: number) => {
    const out: string[] = []; let line = ''
    for (let word of plain(s).split(/\s+/)) {
      while (f.widthOfTextAtSize(word, size) > w) { let n = word.length; while (n > 1 && f.widthOfTextAtSize(word.slice(0, n), size) > w) n--; if (line) { out.push(line); line = '' } out.push(word.slice(0, n)); word = word.slice(n) }
      const next = line ? line + ' ' + word : word
      if (f.widthOfTextAtSize(next, size) > w) { out.push(line); line = word } else line = next
    }
    if (line) out.push(line)
    return out
  }
  const text = (s: string, o: { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb>; gap?: number } = {}) => {
    const size = o.size ?? 11, f = o.f ?? regular
    for (const l of wrap(s, f, size, W - 2 * M)) { room(size * 1.5); y -= size * 1.5; page.drawText(l, { x: M, y, size, font: f, color: o.color ?? ink }) }
    y -= o.gap ?? 0
  }
  const rows = (items: Array<[string, string, ReturnType<typeof rgb>?]>) => {
    for (const [a, b, c] of items) {
      const ls = wrap(a, regular, 10.5, W - 2 * M - 150), rs = wrap(b, regular, 10.5, 135), h = Math.max(ls.length, rs.length) * 15 + 9
      room(h); const top = y
      ls.forEach((l, i) => page.drawText(l, { x: M, y: top - 14 - i * 15, size: 10.5, font: regular, color: ink }))
      rs.forEach((l, i) => page.drawText(l, { x: W - M - 135, y: top - 14 - i * 15, size: 10.5, font: regular, color: c ?? ink }))
      y = top - h; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.5, color: rgb(0.85, 0.85, 0.85) })
    }
  }
  const head = (s: string) => { room(46); y -= 14; text(s, { f: bold, size: 12, gap: 4 }) }
  page.drawText('aurora', { x: M, y: y - 14, size: 16, font: bold, color: ink })
  const when = new Date(r.created_at).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
  page.drawText(when, { x: W - M - regular.widthOfTextAtSize(when, 9), y: y - 12, size: 9, font: regular, color: soft })
  y -= 26; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1, color: ink }); y -= 10
  text(r.title, { f: bold, size: 19, gap: 4 }); text(`${r.step} of "${t.title}". Handed over by ${cap(t.owner)}.`, { color: soft, size: 10 })
  head('In short'); text(r.lines.join(' '))
  if (t.card) {
    head('What was asked for'); text(t.card.outcome)
    head('Checks'); rows(t.card.checks.map(c => [c.text + (c.proof ? ` (${c.proof})` : ''), CHECK[c.state], c.state === 'pass' ? green : c.state === 'fail' ? red : soft]))
    head('Who did what'); rows(t.card.steps.map(s => [s.title, `${agentName(s.agent)}: ${STEP[s.state]}`]))
  }
  y -= 10; text(`Nothing reaches the main branch without ${cap(t.owner)}'s approval.`, { color: soft, size: 9.5 })
  void project
  return doc.saveAsBase64()
}

/** The name of an agent, for people: "Tom's Codex". */
export async function agentNames(store: Store, project: string) {
  const [agents, members] = await Promise.all([store.agents(project), store.members(project)])
  return (id: string | null) => { const a = agents.find(x => x.id === id), m = a && members.find(x => x.id === a.member_id); return a ? `${m?.name ?? 'Someone'}'s ${a.tool === 'claude' ? 'Claude Code' : 'Codex'}` : 'An agent' }
}

/** The address of this Aurora, for links in messages: APP_URL, else what Vercel says. Nothing when neither is known. */
export function siteUrl(env: Record<string, string | undefined> = process.env): string | null {
  const own = env.APP_URL?.trim().replace(/\/+$/, ''); if (own && /^https?:\/\//.test(own)) return own
  const host = env.VERCEL_ENV === 'production' ? env.VERCEL_PROJECT_PRODUCTION_URL : env.VERCEL_BRANCH_URL || env.VERCEL_URL
  return host && /^[a-z0-9.-]+$/i.test(host) ? 'https://' + host : null
}
const post = (url: string, init: RequestInit) => fetch(url, { ...init, signal: AbortSignal.timeout(8000) })
async function toDiscord(link: string, text: string, pdf: { name: string; data: string } | null) {
  const f = new FormData()
  f.set('payload_json', JSON.stringify({ username: 'Hardy', content: text.slice(0, 1900), allowed_mentions: { parse: [] } }))
  if (pdf) f.set('files[0]', new Blob([Buffer.from(pdf.data, 'base64')], { type: 'application/pdf' }), pdf.name)
  const r = await post(link, { method: 'POST', body: f })
  if (!r.ok) throw new Error(r.status === 404 || r.status === 401 ? 'the webhook was deleted in Discord' : `Discord answered ${r.status}`)
}
async function toSlack(token: string, channel: string, text: string, pdf: { name: string; data: string } | null) {
  const call = async (method: string, body: URLSearchParams) => {
    const r = await post(`https://slack.com/api/${method}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body }), j = (await r.json()) as { ok?: boolean; error?: string; upload_url?: string; file_id?: string }
    if (!j.ok) throw new Error(j.error === 'not_in_channel' || j.error === 'channel_not_found' ? 'invite the bot to the channel in Slack first' : `Slack said ${String(j.error ?? r.status).replace(/[^a-z0-9_]/gi, '').slice(0, 40)}`)
    return j
  }
  if (!pdf) { await call('chat.postMessage', new URLSearchParams({ channel, text })); return }
  const bytes = Buffer.from(pdf.data, 'base64')
  const u = await call('files.getUploadURLExternal', new URLSearchParams({ filename: pdf.name, length: String(bytes.length) }))
  if (!u.upload_url || !/^https:\/\/files\.slack\.com\//.test(u.upload_url)) throw new Error('Slack gave no upload address')
  const up = await post(u.upload_url, { method: 'POST', body: bytes }); if (!up.ok) throw new Error(`Slack refused the file (${up.status})`)
  await call('files.completeUploadExternal', new URLSearchParams({ files: JSON.stringify([{ id: u.file_id, title: pdf.name }]), channel_id: channel, initial_comment: text }))
}

/** Sends one report to one place, or to all that are on. Never throws: what happened in each place is the answer. */
export async function deliver(store: Store, project: Project, t: Task, r: ReportRow, only?: string): Promise<Record<string, string>> {
  const s = settingsOf(project), sent: Record<string, string> = {}, names = await agentNames(store, project.id)
  const jobs: Array<[string, () => Promise<void>]> = []
  let pdfData: string | null = null
  const pdf = async (want: boolean) => { if (!want) return null; pdfData ??= await reportPdf(project, t, r, names); return { name: pdfName(t, r), data: pdfData } }
  const site = siteUrl(), open = site ? `Open it in Aurora: ${site}/#${t.status === 'handed_back' ? 'result' : 'job'}-${t.task_id}\n\n` : ''
  const body = `${r.title}\n\n${open}${r.lines.join('\n')}\n\n${r.step} of "${t.title}".`
  if (s.gmail.on || only === 'gmail') {
    const to = (await store.members(project.id)).filter(m => (m.name.toLowerCase() === t.owner || m.role === 'admin') && m.email && m.email_verified_at)
    if (!mailReady()) sent.gmail = 'email is not available yet'
    else if (!to.length) sent.gmail = 'nobody has a checked email address yet'
    else jobs.push(['gmail', async () => { const p = await pdf(s.gmail.pdf); for (const m of to) await sendMail({ to: m.email!, subject: `${r.title} (Aurora)`, text: body, ...(p ? { attachments: [{ filename: p.name, content: p.data }] } : {}) }) }])
  }
  const hook = unseal(s.discord.secret), tok = unseal(s.slack.secret), who = `${cap(t.owner)}: `
  if (hook && (s.discord.on || only === 'discord')) jobs.push(['discord', async () => toDiscord(hook, who + body, await pdf(s.discord.pdf))])
  if (tok && s.slack.channel && (s.slack.on || only === 'slack')) jobs.push(['slack', async () => toSlack(tok, s.slack.channel!, who + body, await pdf(s.slack.pdf))])
  await Promise.all(jobs.filter(([id]) => !only || id === only).map(async ([id, run]) => {
    try { await run(); sent[id] = 'sent' }
    catch (e) { sent[id] = e instanceof MailFailure ? REASON_TEXT[e.reason] : e instanceof Error && e.name !== 'TimeoutError' ? e.message.replace(/https?:\S+/g, '').slice(0, 160) : 'it did not answer in time' }
  }))
  return sent
}

/** Writes the report and sends it. Final and stuck reports always go out; step reports only when the team wants every step. */
export async function report(store: Store, t: Task, title: string, step: string, lines: string[], final: boolean) {
  const project = await store.project(t.project_id ?? ''); if (!project) return
  const r: ReportRow = { id: crypto.randomUUID(), project_id: project.id, task_id: t.task_id, title: title.slice(0, 160), step, lines: lines.map(l => l.slice(0, 600)).filter(Boolean), sent: {}, created_at: new Date().toISOString() }
  if (final || settingsOf(project).every === 'step') { try { r.sent = await deliver(store, project, t, r) } catch { r.sent = {} } }
  await store.insertReport(r)
}
