import { useContext } from 'react'
import { Ctx } from '../store'
import { Again } from '../Tour'
import { CONTACT_EMAIL } from '../../landing/site'
import { useSession } from '../../auth'
import { Copy } from '../ui'

const TOPICS: Array<[string, string[]]> = [
  ['Start in four steps', ['Link your GitHub project under Team and agents.', 'Connect your Claude Code or Codex: make a key and paste two lines in a terminal in your project folder.', 'On Home, switch on Hand over and write what should be finished.', 'Check the card, press Go, and come back to the proof under Results.']],
  ['The helper does not start', ['Read its last line in the terminal. It names what is missing and how to fix it.', 'It needs Node 18, a project that is on GitHub, with every change committed.', 'If you lost the line, press New key on the Agents page and paste the new one.']],
  ['My job waits and nothing happens', ['Your computer has to be awake, with the helper window open. The job starts by itself when the helper is back.', 'If another job changes the same files, yours waits for it. The Queue shows for which one.', 'When your Claude or Codex plan has reached its limit, the step waits and tries again.']],
  ['Stop or change a job', ['Press Stop on Home or on the job. Finished steps are kept.', 'Send a message to the job. The agent reads it before its next step.', 'After Go, what you asked for and the checks are locked. To change those, decline it and hand it over again.']],
  ['Say yes or no', ['Results shows the proof first. Changes shows every line when GitHub is connected.', 'Approve merges exactly the version you saw. Without GitHub it writes your yes in the ledger and shows you how to merge the branch.', 'Decline with a reason, and Hardy keeps it as a rule for the next job.']],
  ['Get your money back', ['Open Credits, Billing, and press Ask for a refund.', 'Answer every question. You get a number and a copy by email.', 'A person answers within 3 working days. In the EU and the UK you need no reason in the first 14 days.']],
  ['What it costs', ['Hardy uses Aurora credits. The card shows how many before you press Go.', 'The coding runs on your own Claude or Codex plan. Aurora is not paid for that part.']],
]
/** Help is open without an account too; the tour needs somebody signed in. */
const Inside = () => (useContext(Ctx) ? <Again /> : null)
/** Short answers for someone who is stuck, and a person to write to. Open to everyone, signed in or not. */
export default function Help() {
  const s = useSession()
  return (<div className="hp"><h1>Help</h1><p className="cap">Press a line to open it.</p>
    {TOPICS.map(([t, l], i) => <details key={t} open={i === 0}><summary>{t}</summary><ol>{l.map(x => <li key={x}>{x}</li>)}</ol></details>)}
    {s && <Inside />}
    <section><h2>Still stuck?</h2><p>Write to us. Say what you pressed and what you saw{s ? '' : ', and which page you were on'}. Never send keys or passwords.</p><p className="hp-mail"><code>{CONTACT_EMAIL}</code><Copy text={CONTACT_EMAIL} label="Copy the address" /><a className="n-btn sm" href={`mailto:${CONTACT_EMAIL}?subject=Aurora`}>Write an email</a></p></section></div>)
}
