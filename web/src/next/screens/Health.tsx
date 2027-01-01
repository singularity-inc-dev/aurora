import { useEffect, useState } from 'react'
import { API_BASE } from '../../api'
import { Strip } from '../light'
import { useStore } from '../store'
import { Head, I, Panel, Tag } from '../ui'

interface Answer { storageOk?: boolean; geminiKeys?: number; sarvam?: boolean; chain?: { ok: boolean } | null; schema?: { ok: boolean; missingMigrations: string[] }; githubApp?: { configured: boolean }; email?: { configured: boolean } }
type Look = { at: number; ms: number; body: Answer | null }
const EVERY = 20_000, KEEP = 60

/** What Aurora's own parts say about themselves, asked again every 20 seconds while this page is open. No history is invented. */
export default function Health() {
  const { all } = useStore(), [looks, setLooks] = useState<Look[]>([])
  useEffect(() => {
    let on = true, id: ReturnType<typeof setTimeout>
    const ask = async () => { const t = performance.now(); let body: Answer | null = null; try { body = await (await fetch(API_BASE + '/health', { signal: AbortSignal.timeout(12_000) })).json() as Answer } catch { /* it did not answer */ } if (!on) return; setLooks(l => [...l, { at: Date.now(), ms: Math.round(performance.now() - t), body }].slice(-KEEP)); id = setTimeout(ask, EVERY) }
    void ask(); return () => { on = false; clearTimeout(id) }
  }, [])
  const last = looks[looks.length - 1], miss = last?.body?.schema?.missingMigrations ?? []
  const rows: Array<{ name: string; ok: (b: Answer | null) => boolean; good: string; bad: string }> = [
    { name: 'Server', ok: b => !!b, good: `Answers in ${last?.ms ?? 0} ms`, bad: 'It does not answer. Check your connection first.' },
    { name: 'Database', ok: b => !!b?.storageOk && !!b.schema?.ok, good: 'Connected and up to date', bad: miss.length ? `Database ${miss.length === 1 ? 'update' : 'updates'} ${miss.join(', ')} ${miss.length === 1 ? 'is' : 'are'} missing. Run ${miss.length === 1 ? 'it' : 'them'} in number order.` : 'It is not connected.' },
    { name: 'Ledger', ok: b => !!b?.chain?.ok, good: 'Every line fits the one before it', bad: 'The chain could not be checked.' },
    { name: "Hardy's model", ok: b => !!b && ((b.geminiKeys ?? 0) > 0 || !!b.sarvam || !!all.hardyKey?.works), good: all.hardyKey ? 'Your own key' : "Aurora's key", bad: 'No key. Add one under Keys.' },
    { name: 'GitHub', ok: b => !!b?.githubApp?.configured, good: 'Aurora can merge after your yes', bad: 'Not set up on this server. You merge the branch yourself.' },
    { name: 'Email', ok: b => !!b?.email?.configured, good: 'Codes, invites and reports go out', bad: 'Not set up on this server. Send invite links yourself.' }]
  const fine = last ? rows.filter(r => r.ok(last.body)).length : 0
  return (<>
    <Head title="Health" sub={!last ? 'Asking every part of Aurora.' : fine === rows.length ? 'Every part of Aurora works.' : `${fine} of ${rows.length} parts work.`} />
    <Panel title="Parts" icon={I.shield} sub="Checked every 20 seconds while this page is open" flush><ul className="hea">{rows.map(r => { const ok = last ? r.ok(last.body) : null; return <li key={r.name}><header><b>{r.name}</b>{ok !== null && <Tag s={ok ? 'done' : 'you'}>{ok ? 'Works' : 'Needs care'}</Tag>}</header><Strip room={KEEP} got={looks.map(l => (r.ok(l.body) ? 'ok' : 'bad'))} label={`${r.name}: ${looks.filter(l => r.ok(l.body)).length} of ${looks.length} checks were fine`} /><span className="cap">{ok === null ? 'Asking' : ok ? r.good : r.bad}</span></li> })}</ul></Panel>
  </>)
}
