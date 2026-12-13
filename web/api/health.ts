import { route } from './_lib/http.js'
import { storeKind, getStore } from './_lib/store.js'
import { authMode } from './_lib/auth.js'
import { verifyChain, ensureSeed } from './_lib/ledger.js'
// Reports whether things are configured, never the values.
export default route(['GET'], async () => {
  let chain: { ok: boolean; brokenAt: number | null } | null = null, storageOk = true
  try { const st = getStore(); await ensureSeed(st); chain = verifyChain(await st.allLedger()) } catch { storageOk = false }
  const geminiKeys = [1, 2, 3, 4].filter(i => (process.env[`GEMINI_KEY_${i}`] ?? '').trim()).length
  return { status: storageOk && chain?.ok ? 200 : 503, body: { green: storageOk && !!chain?.ok, storage: storeKind(), storageOk, chain, geminiKeys, auth: authMode() } }
})
