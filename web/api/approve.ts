import { HttpError, bodyOf, route, str } from './_lib/http.js'
import { requireOwner } from './_lib/auth.js'
import { projectOf } from './_lib/types.js'
import { appendLedger } from './_lib/ledger.js'
import { checkApprove } from './_lib/rules.js'
import { githubOn, mergeBranch, repoSlug } from './_lib/github.js'
import { getStore } from './_lib/store.js'
import { taskView } from './_lib/view.js'

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** The only code in the app that merges. Once, by the owner, for the exact commit handed back. */
export default route(['POST'], async req => {
  const b = bodyOf(req)
  const me = requireOwner(req) // the signed-in member; the body cannot name someone else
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
  // Compare-and-set: succeeds only while the task still has no outcome and the same head. A double tap gets 409 below.
  const now = new Date().toISOString()
  const done = await store.patchTask(id, { outcome: 'accepted', merged_at: now }, { outcome: null, head_sha: sha })
  if (!done) throw new HttpError(409, 'already_decided', 'Already decided. Approve works once.')
  // Real merge: only for a branch an own-machine agent reported, when the team has linked a repo, GITHUB_TOKEN is set and the
  // team's linked repo is the very repo the server's GITHUB_REPO names (the token never touches any other repo).
  // The claim above already makes a second tap a 409. If GitHub refuses, the claim is released so the owner can retry or decline.
  let real = ''
  const linked = repoSlug((await store.project(me.projectId))?.repo_url)
  const canMerge = t.external && githubOn() && linked !== null && linked.toLowerCase() === process.env.GITHUB_REPO!.trim().toLowerCase()
  if (canMerge) {
    try {
      const m = await mergeBranch(me.projectId, t.branch, sha, t.title)
      real = ` as PR #${m.pr} on GitHub`
    } catch (e) {
      await store.patchTask(id, { outcome: null, merged_at: null }, { outcome: 'accepted', head_sha: sha })
      if (e instanceof HttpError) { try { await appendLedger(store, { who: 'Hardy', what: `Refused to merge "${t.title}": ${e.code.replace(/_/g, ' ')}`, allowed_by: 'Team rule', model: 'none', kind: 'blocked', project_id: me.projectId }) } catch { /* best effort */ } }
      throw e
    }
  }
  await appendLedger(store, { who: cap(approver), what: `Approved and merged "${t.title}"${real} (${t.pr_ref ?? t.branch})`, allowed_by: cap(approver), model: 'none', kind: 'approval', project_id: me.projectId })
  const why = !linked || !process.env.GITHUB_TOKEN?.trim() ? 'GitHub not linked' : !t.external ? 'this task has no branch on GitHub' : 'the server is not set up to merge into your linked repo'
  return { body: { task: taskView(done), ledgerOnly: !real, message: real ? `Merged${real}. ${t.title} is in main.` : `Recorded in ledger only, ${why}. Nothing was merged on GitHub.` } }
})
