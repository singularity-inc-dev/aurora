import { route } from './_lib/http.js'
import { storeKind, getStore, storageReason, type StorageReason } from './_lib/store.js'
import { verifyChain, ensureSeed } from './_lib/ledger.js'
import { authConfigured } from './_lib/auth.js'
// Reports whether things are configured, never the values. A storage failure comes with a fixed reason code, never a key or an address.
export default route(['GET'], async () => {
  let chain: { ok: boolean; brokenAt: number | null } | null = null, storageOk = true, reason: StorageReason | null = null
  try { const st = getStore(); await ensureSeed(st); chain = verifyChain(await st.allLedger()) } catch (e) { storageOk = false; reason = storageReason(e) }
  const geminiKeys = [1, 2, 3, 4].filter(i => (process.env[`GEMINI_KEY_${i}`] ?? '').trim()).length
  const authSecret = authConfigured()
  return { status: storageOk && chain?.ok && authSecret ? 200 : 503, body: { green: storageOk && !!chain?.ok && authSecret, authSecret, storage: storeKind(), storageOk, ...(reason ? { storageReason: reason } : {}), chain, geminiKeys, auth: 'pin-accounts' } }
})
