import { route } from './_lib/http.js'
import { storeKind } from './_lib/store.js'
// Reports whether things are configured, never the values.
export default route(['GET'], async () => ({ body: {
  storage: storeKind(),
  geminiKeys: [1, 2, 3, 4].filter(i => (process.env[`GEMINI_KEY_${i}`] ?? '').trim()).length,
} }))
