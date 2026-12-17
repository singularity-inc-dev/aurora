import { q1, route } from './_lib/http.js'
import { viewerProject } from './_lib/auth.js'
import { ensureSeed, verifyChainFor } from './_lib/ledger.js'
import { getStore, storeKind } from './_lib/store.js'
import { projectOf } from './_lib/types.js'
import { ledgerView } from './_lib/view.js'

/** Rows of the signed-in project (no token = demo). Each team has its own chain; the check runs over all rows and shows this team only its own result. */
export default route(['GET'], async req => {
  const project = viewerProject(req)
  const store = getStore(); await ensureSeed(store)
  const all = await store.allLedger()
  const rows = all.filter(r => projectOf(r) === project)
  const limit = Math.min(Math.max(parseInt(q1(req.query.limit) ?? '100', 10) || 100, 1), 500)
  return { body: {
    rows: rows.slice(-limit).reverse().map(ledgerView), total: rows.length,
    blocked: rows.filter(r => r.kind === 'blocked').length,
    chain: verifyChainFor(all, project), storage: storeKind(),
  } }
})
