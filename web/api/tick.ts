import { route } from './_lib/http.js'
import { requireOwner } from './_lib/auth.js'
import { ensureSeed } from './_lib/ledger.js'
import { getStore } from './_lib/store.js'
import { runTick } from './_lib/tickrun.js'

/** Advances every open run by Hardy's rules. Any signed-in owner may call it; the UI calls it every 30 seconds. */
export default route(['GET', 'POST'], async req => {
  requireOwner(req)
  const store = getStore(); await ensureSeed(store)
  return { body: { report: await runTick(store) } }
})
