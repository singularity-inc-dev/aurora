import type { ReactNode } from 'react'
import { CONTACT_EMAIL } from '../../landing/site'
import { ThemeSwitch } from '../ui'
import { Lockup } from './Outside'

const Part = ({ t, children }: { t: string; children: ReactNode }) => <section><h2 style={{ fontSize: 19, margin: '34px 0 10px' }}>{t}</h2>{children}</section>
/** What a person agrees to, in plain words. It describes what Aurora does today; a lawyer has to check it before real money moves. */
export default function Terms() {
  return (<><header className="o-top"><Lockup /><ThemeSwitch /></header>
    <main style={{ maxWidth: 720, margin: '4vh auto 100px', padding: '0 24px', fontSize: 15.5, lineHeight: 1.65 }}>
      <h1 style={{ font: "700 34px/1.2 'Space Grotesk',Inter,sans-serif" }}>Terms for the beta</h1><p className="cap" style={{ marginTop: 8 }}>Last updated 24 December 2026.</p>
      <Part t="What Aurora is"><p>Aurora is a beta service by Singularity. You hand over a job, your own coding agent works on it on your own computer, and Hardy checks what can be checked. It is still changing, and it can stop, make mistakes or lose data. Keep your code in git, as you do now.</p></Part>
      <Part t="Your yes is yours"><p>Nothing is merged without a person pressing Approve. Hardy's checks help you decide. They do not promise that the code is right, safe or complete. Look at the work before you approve it. What you approve is your decision.</p></Part>
      <Part t="Your code and your words"><p>They stay yours. You let us store and handle them only to run Aurora for you, as the <a href="#privacy">privacy page</a> says. Hand over only code and jobs you are allowed to hand over.</p></Part>
      <Part t="Your agents"><p>Claude Code, Codex and other tools run with your own account, under their makers' terms and on your own plan. Check those terms before you share an agent with your team. Their cost and their limits are between you and them.</p></Part>
      <Part t="Please do not"><p>Use Aurora to break the law, to attack or overload other people's systems, to get at data that is not yours, or to get around the limits of Aurora or of the tools connected to it. We may close an account that does.</p></Part>
      <Part t="Credits and payment"><p>During the pilot nobody pays real money: Stripe runs in test mode, and credits have no cash value. Before that changes we will tell you the price, and you can decide again.</p></Part>
      <Part t="Our responsibility"><p>The beta is free and comes as it is. As far as the law allows, we are not responsible for lost work, lost profit or damage that comes from using it. This does not take away rights that the law gives you and that cannot be given up.</p></Part>
      <Part t="Leaving"><p>You can delete your account at any time in Preferences, and download your data first. If we change these terms in a way that matters, we tell you by email before it counts.</p></Part>
      <Part t="Questions"><p>Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p></Part>
    </main></>)
}
