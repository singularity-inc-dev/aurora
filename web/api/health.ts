import { route } from './_lib/http.js'
import { onNewDatabase, storeKind, getStore, storageReason, type StorageReason } from './_lib/store.js'
import { verifyChain } from './_lib/ledger.js'
import { authConfigured } from './_lib/auth.js'
import { appStatus } from './_lib/githubapp.js'
import { SCHEMA_CHECKS } from './_lib/schema.js'
import { loadApp } from './_lib/app.js'
import { firstModel, geminiSaved, sarvamReady } from './_lib/gemini.js'
import { emailStatus } from './_lib/mailer.js'

/**
 * Reports whether things are configured and which migration is missing. Never a value, an address or a key:
 * only booleans, fixed reason codes, setting NAMES and migration numbers.
 */
export default route(['GET'], async () => {
  const mode = storeKind()
  let chain: { ok: boolean; brokenAt: number | null } | null = null, storageOk = true, reason: StorageReason | null = null
  const schema: Record<string, { migration: string; table: string; column: string; state: 'ok' | 'missing' | 'error' }> = {}
  const missingMigrations = new Set<string>()
  if (mode === 'missing') { storageOk = false }
  else {
    try {
      const st = getStore(); chain = verifyChain(await st.allLedger(), await st.erasedLedger())
      for (const c of SCHEMA_CHECKS) {
        const state = await st.probe(c.table, c.column)
        schema[`${c.table}.${c.column}`] = { ...c, state }
        if (state !== 'ok') missingMigrations.add(c.migration)
      }
    } catch (e) { storageOk = false; reason = storageReason(e) }
  }
  if (mode !== 'missing') try { await loadApp(getStore()) } catch { /* said above */ }
  const geminiKeys = [1, 2, 3, 4].filter(i => (process.env[`GEMINI_KEY_${i}`] ?? '').trim()).length
  const authSecret = authConfigured()
  const schemaOk = storageOk && missingMigrations.size === 0
  const green = storageOk && !!chain?.ok && authSecret && schemaOk
  return {
    status: green ? 200 : 503,
    body: {
      green, authSecret, storage: mode, newDatabase: onNewDatabase(), storageOk, ...(reason ? { storageReason: reason } : {}), chain, geminiKeys: Math.max(geminiKeys, geminiSaved() ? 1 : 0), sarvam: sarvamReady(), hardyModel: firstModel(), auth: 'pin-accounts',
      schema: { ok: schemaOk, missingMigrations: [...missingMigrations].sort(), checks: schema },
      githubApp: appStatus(),
      email: emailStatus(),
    },
  }
})
