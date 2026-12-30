import { HttpError, bodyOf, route, str } from './_lib/http.js'
import { requireMember } from './_lib/auth.js'
import { projectOf } from './_lib/types.js'
import { appendLedger } from './_lib/ledger.js'
import { checkApprove } from './_lib/rules.js'
import { mergeBranch, seenOnGithub } from './_lib/github.js'
import { projOf, setInstallation } from './_lib/space.js'
import { appConfigured } from './_lib/githubapp.js'
import { getStore } from './_lib/store.js'
import { builtOnRefusal, startReady } from './_lib/jobs.js'
import { taskView } from './_lib/view.js'

const cap = (s: string) => s.replace(/(^|[ '’.])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase())

/** The only code in the app that merges. Once, by the owner, for the exact commit handed back. */
export default route(['POST'], async req => {
  const b = bodyOf(req)
  const me = await requireMember(req) // the signed-in member; the body cannot name someone else
  const approver = me.owner
  const id = str(b.taskId, 80), sha = str(b.headSha, 64)
  if (!id || !sha) throw new HttpError(400, 'bad_request', 'taskId and headSha are required.')
  const store = getStore()
  const found = await store.task(id)
  const t = found && projectOf(found) === me.projectId ? found : null // another project's task does not exist here
  const refusal = checkApprove(t, approver, sha)
  if (refusal || !t) {
    if (t) try { await appendLedger(store, { who: 'Hardy', what: `Refused to merge "${t.title}": ${refusal!.code.replace(/_/g, ' ')}`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: me.projectId }) } catch { /* best effort */ }
    throw new HttpError(refusal!.status, refusal!.code, refusal!.message)
  }
  const waits = await builtOnRefusal(store, t)
  if (waits) throw new HttpError(409, 'built_on', waits)
  const proj = await projOf(store, me.projectId, t).catch(e => { if (e instanceof HttpError && e.status === 404) return null; throw e })
  const linked = proj?.repo ?? null, installation = proj?.installation ?? null, into = t.card?.base ?? proj?.base ?? null
  const canMerge = t.external && linked !== null && !!installation && appConfigured()
  if (canMerge && t.card) {
    const bad = await seenOnGithub(installation!, linked!, into, sha, t.claims)
    if (bad) { try { await appendLedger(store, { who: 'Hardy', what: `Refused to merge "${t.title}": ${bad.code.replace(/_/g, ' ')}, as seen on GitHub`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: me.projectId }) } catch { /* best effort */ } throw new HttpError(409, bad.code, bad.message) }
  }
  // Compare-and-set: succeeds only while the task still has no outcome and the same head. A double tap gets 409 below.
  const now = new Date().toISOString()
  const done = await store.patchTask(id, { outcome: 'accepted', merged_at: now }, { outcome: null, head_sha: sha })
  if (!done) throw new HttpError(409, 'already_decided', 'Already decided. Approve works once.')
  // Real merge: only for a branch an own-machine agent reported, when the team has linked a repo AND connected the Aurora GitHub App
  // to it (the installation was checked with GitHub when it was connected). The merge uses a short-lived token for that one repo.
  // No server-wide token exists, so no team can reach another team's repo. If GitHub refuses, the claim is released so the owner can retry or decline.
  let real = ''
  if (canMerge) {
    try {
      const m = await mergeBranch(installation!, linked!, t.branch, sha, t.title, t.card ? 'merge' : 'squash', into)
      real = m.already ? ` (PR #${m.pr} was already merged on GitHub)` : ` as PR #${m.pr} on GitHub`
    } catch (e) {
      await store.patchTask(id, { outcome: null, merged_at: null }, { outcome: 'accepted', head_sha: sha })
      if (e instanceof HttpError) {
        // The App was uninstalled, suspended or lost the repo: say so and mark the team as not connected, so nobody keeps tapping Approve into a wall.
        if (e.extra?.disconnect) { try { await setInstallation(store, me.projectId, proj!, null) } catch { /* best effort */ } }
        try { await appendLedger(store, { who: 'Hardy', what: e.extra?.disconnect ? `GitHub disconnected (${e.code.replace(/_/g, ' ')}): "${t.title}" was not merged` : `Refused to merge "${t.title}": ${e.code.replace(/_/g, ' ')}`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: me.projectId }) } catch { /* best effort */ }
      }
      throw e
    }
  }
  await appendLedger(store, { who: cap(approver), what: `${real ? 'Approved and merged' : 'Approved, not merged on GitHub:'} "${t.title}"${real} (${t.pr_ref ?? t.branch})`, allowed_by: cap(approver), model: 'none', kind: 'approval', project_id: me.projectId })
  if (t.card) await startReady(store, me.projectId)
  const why = !linked ? 'GitHub not linked' : !appConfigured() ? 'real merges are not switched on for this Aurora server yet' : !installation ? 'GitHub not connected' : 'this task has no branch on GitHub'
  return { body: { task: taskView(done), ledgerOnly: !real, message: real ? `Merged${real}. ${t.title} is in ${into ?? 'the default branch'}.` : `Recorded in ledger only, ${why}. Nothing was merged on GitHub.` } }
})
