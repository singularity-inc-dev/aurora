import { route } from './_lib/http.js'
import { createHash, timingSafeEqual } from 'node:crypto'
import { requireMember } from './_lib/auth.js'
import { getStore } from './_lib/store.js'
import { tickJobs } from './_lib/jobs.js'
import { HttpError } from './_lib/http.js'
import { runTick } from './_lib/tickrun.js'

/** Advances every open run by Hardy's rules. Any signed-in member may call it; the UI calls it every 30 seconds. The answer only names the caller's own project. */
/** The night watch: a clock from outside (docs/NIGHT-WATCH.md) calls this with CRON_SECRET, so limits, repeats and the "your computer went quiet" mail work while nobody has Aurora open. It only runs the rules and answers with a count. */
const isWatch = (h: string | string[] | undefined) => { const want = process.env.CRON_SECRET?.trim() ?? '', got = String(Array.isArray(h) ? h[0] : h ?? ''), a = Buffer.from('Bearer ' + want), b = Buffer.from(got); return want.length >= 16 && a.length === b.length && timingSafeEqual(a, b) }
/** The clock inside the database (supabase/night-watch.sql) has its own secret. Only its fingerprint is in app_settings, so nobody has to copy a key anywhere. */
async function isClock(h: string | string[] | undefined): Promise<boolean> {
  const got = /^Bearer ([0-9a-f]{48})$/.exec(String(Array.isArray(h) ? h[0] : h ?? ''))?.[1]; if (!got) return false
  const want = (await getStore().appSettings()).find(r => r.name === 'watch')?.value.hash; if (typeof want !== 'string' || want.length !== 64) return false
  return timingSafeEqual(createHash('sha256').update(got).digest(), Buffer.from(want, 'hex'))
}
export default route(['GET', 'POST'], async req => {
  if (isWatch(req.headers['authorization']) || (await isClock(req.headers['authorization']))) {
    const store = getStore(), teams = [...new Set([...(await store.runs()).filter(r => r.state === 'running').map(r => r.project_id ?? ''), ...(await store.repeatTeams())].filter(Boolean))].slice(0, 200); let failed = 0
    for (const t of teams) try { await tickJobs(store, t) } catch { failed++ }
    return { body: { watched: teams.length, failed } }
  }
  const me = await requireMember(req)
  const store = getStore()
  const r = await runTick(store)
  try { await tickJobs(store, me.projectId) } catch (e) { if (!(e instanceof HttpError && e.code === 'jobs_unavailable')) throw e }
  return { body: { report: { checked: r.checked, workerCalls: r.workerCalls, actions: r.actions.filter(a => a.project === me.projectId) } } }
})
