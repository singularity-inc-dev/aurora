import type { ReactNode } from 'react'
import { CONTACT_EMAIL } from '../../landing/site'
import { ThemeSwitch } from '../ui'
import { Lockup } from './Outside'

const Part = ({ t, children }: { t: string; children: ReactNode }) => <section><h2 style={{ fontSize: 19, margin: '34px 0 10px' }}>{t}</h2>{children}</section>
const List = ({ items }: { items: ReactNode[] }) => <ul style={{ listStyle: 'disc', paddingLeft: 20, margin: '12px 0', display: 'grid', gap: 8 }}>{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
/** What a person agrees to, in plain words. It describes what Aurora does today; a lawyer has to check it before real money moves. */
export default function Terms() {
  return (<><header className="o-top"><Lockup /><ThemeSwitch /></header>
    <main style={{ maxWidth: 720, margin: '4vh auto 100px', padding: '0 24px', fontSize: 15.5, lineHeight: 1.65 }}>
      <h1 style={{ fontSize: 36, lineHeight: 1.15 }}>Terms for the beta</h1><p className="cap" style={{ marginTop: 8 }}>Last updated 31 December 2026.</p>
      <Part t="What Aurora is"><p>Aurora is a beta service by Singularity. You hand over a job, your own coding agent works on it on your own computer, and Hardy checks what can be checked. It is still changing, and it can stop, make mistakes or lose data. Keep your code in git, as you do now.</p></Part>
      <Part t="Your yes is yours"><p>Nothing is merged without a person pressing Approve. Hardy's checks help you decide. They do not promise that the code is right, safe or complete. Look at the work before you approve it. What you approve is your decision.</p></Part>
      <Part t="Your code and your words"><p>They stay yours. You let us store and handle them only to run Aurora for you, as the <a href="#privacy">privacy page</a> says. Hand over only code and jobs you are allowed to hand over.</p></Part>
      <Part t="Your agents"><p>Claude Code, Codex and other tools run with your own account, under their makers' terms and on your own plan. Check those terms before you share an agent with your team. Their cost and their limits are between you and them.</p></Part>
      <Part t="Please do not"><p>Use Aurora to break the law, to attack or overload other people's systems, to get at data that is not yours, or to get around the limits of Aurora or of the tools connected to it. We may close an account that does.</p></Part>
      <Part t="Credits and payment"><p>During the pilot nobody pays real money: Stripe runs in test mode, and credits have no cash value. Before that changes we will tell you the price, and you can decide again.</p></Part>
      <Part t="Refunds"><p><b>Your legal rights always come first.</b> Nothing here takes away what the law of your country gives you. If a rule here gives you less, the law counts.</p>
        <List items={[<><b>Our mistake.</b> A double or wrong charge is always refunded in full. Nothing is taken off.</>, <><b>EU and UK, bought for yourself.</b> You can withdraw within 14 days of buying, without a reason. You get all of it back within 14 days of telling us. Nothing is taken off. <a href="#refund-withdraw">Withdraw from contract here</a>.</>, <><b>Aurora did not do what we said it does.</b> Tell us. If we cannot put it right, you get your money back in full.</>, <><b>You changed your mind, first 14 days, everywhere else and for companies.</b> You get your money back minus the fee Stripe kept for that payment. Stripe does not give that fee back to us. We take off exactly that amount and nothing more, and we tell you the amount before we send the money.</>, <><b>After 14 days.</b> You can cancel at any time and keep Aurora until the end of the month you paid for. We do not pay back part of a month. A credit pack can be refunded for 14 days.</>]} />
        <p>To ask, <a href="#refund">answer the refund questions</a>. A request starts when every question is answered. You get a number and a copy by email at once. A person answers within 3 working days, and money goes back the way you paid. If you cannot use the form, write to {CONTACT_EMAIL}. That counts too.</p></Part>
      <Part t="Complaints"><p>Write to {CONTACT_EMAIL} with the word "Complaint". We confirm it within 48 hours, give it a number, and settle it within one month. If you live in India, this address is also our grievance contact.</p></Part>
      <Part t="Our responsibility"><p>The beta is free and comes as it is. As far as the law allows, we are not responsible for lost work, lost profit or damage that comes from using it. This does not take away rights that the law gives you and that cannot be given up.</p></Part>
      <Part t="Leaving"><p>You can delete your account at any time in Settings, and download your data first. If we change these terms in a way that matters, we tell you by email before it counts.</p></Part>
      <Part t="Questions"><p>Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p></Part>
    </main></>)
}
