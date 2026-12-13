import { q1, route } from './_lib/http.js'
import { ensureSeed, verifyChain } from './_lib/ledger.js'
import { getStore, storeKind } from './_lib/store.js'
import { ledgerView } from './_lib/view.js'

export default route(['GET'], async req => {
  const store = getStore(); await ensureSeed(store)
  const rows = await store.allLedger()
  const limit = Math.min(Math.max(parseInt(q1(req.query.limit) ?? '100', 10) || 100, 1), 500)
  return { body: {
    rows: rows.slice(-limit).reverse().map(ledgerView), total: rows.length,
    blocked: rows.filter(r => r.kind === 'blocked').length,
    chain: verifyChain(rows), storage: storeKind(),
  } }
})
