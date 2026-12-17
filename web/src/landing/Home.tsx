import { Countdown } from "./Countdown";
import { StageBackdrop } from "./StageBackdrop";
import { WaitlistForm } from "./WaitlistForm";
import { Jump } from "./jump";
import { BetaLink } from "./BetaLink";

const STEPS = [
  {
    n: "01",
    title: "Write the note",
    body: "A short note per task: what the work is, when it counts as done, and the limits on files, time and budget.",
  },
  {
    n: "02",
    title: "The agent works overnight",
    body: "Your own coding agent works through the note while you're away, inside the limits you set.",
  },
  {
    n: "03",
    title: "Approve from the handback",
    body: "In the morning you get a handback: checked by your tests, against your teammates' changes. Nothing merges without your tap.",
  },
] as const;

const TRUST = [
  {
    title: "Owner-only approval",
    body: "Only the person who wrote the note can approve its work. Nobody else's tap merges it.",
  },
  {
    title: "Limits enforced, not just shown",
    body: "The limits on files, time and budget in the note are enforced while the agent works. They are not a hint in a prompt.",
  },
  {
    title: "Honest results",
    body: "When there are no tests, the handback says “not tested”. It never reports a pass it didn't run.",
  },
  {
    title: "Runs on your own server",
    body: "Aurora runs on your own small Linux server, so your code stays where it already lives.",
  },
] as const;

const FAQ = [
  {
    q: "What do I need?",
    a: "Claude Code, a GitHub account for the project, and a small Linux server to run Aurora on.",
  },
  {
    q: "Who sees my code?",
    a: "Only your own server. Aurora is self-hosted, so it runs where your code already lives. Your coding agent and GitHub handle your code the same way they do today.",
  },
  {
    q: "What does it cost?",
    a: "Pilots are free.",
  },
  {
    q: "When can I use it?",
    a: "Small-team pilots open first. Join the list above and we'll email you when pilots open.",
  },
] as const;

export default function Home() {
  return (
    <main id="main">
      <div className="relative isolate" id="stage">
        <StageBackdrop />

        {/* 1. Hero */}
        <section id="hero" aria-labelledby="hero-title" className="relative z-10 min-h-[100svh] pb-20 pt-28 sm:pt-32">
          <div className="lp-wrap">
            <div className="max-w-[44rem] lg:max-w-[46%]">
              <p className="lp-label">Aurora · Private pilots</p>
              <h1
                id="hero-title"
                className="lp-display mt-5 text-[clamp(2.6rem,8.6vw,3.9rem)] sm:text-[clamp(3rem,7.4vw,5.5rem)] lg:text-[clamp(3.25rem,5.1vw,6.5rem)]"
              >
                Your team&rsquo;s agents work the <span className="text-aurora-green">night shift.</span>
              </h1>
              <p className="mt-6 max-w-[34rem] text-[1.0625rem] leading-relaxed text-paper/80 sm:text-lg">
                Before you log off, each teammate hands their own tasks to their own coding agent, with their own limits. By
                morning, the work is checked and waiting for their approval.
              </p>
              <div className="mt-9">
                <Countdown />
              </div>
              <div id="join" className="mt-9 max-w-[34rem] scroll-mt-24">
                <WaitlistForm />
                <p className="mt-5 text-[0.9375rem] text-paper/70 sm:hidden">
                  Ready to start a team? <BetaLink className="text-aurora-green underline underline-offset-4" />
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 2. The problem */}
        <section id="problem" aria-labelledby="problem-title" className="relative z-10 pb-[16svh] pt-[36svh] lg:py-[16svh]">
          <div className="lp-wrap">
            <div className="max-w-[40rem] lg:max-w-[48%]">
              <p className="lp-label lp-reveal">The problem</p>
              <h2 id="problem-title" className="lp-display lp-reveal mt-5 text-[clamp(2rem,5.4vw,4rem)]">
                AI agents made one person faster.
              </h2>
              <p className="lp-reveal mt-7 text-[clamp(1.125rem,2vw,1.5rem)] font-light leading-snug text-paper/80">
                Teams are still stuck: one person&rsquo;s agent can quietly undo another&rsquo;s work, and nobody trusts work they
                didn&rsquo;t watch.
              </p>
              <p className="lp-reveal mt-5 text-[clamp(1.125rem,2vw,1.5rem)] font-light leading-snug">
                Aurora is built for different people&rsquo;s agents on one shared project.
              </p>
            </div>
          </div>
        </section>

        {/* 3. How it works */}
        <section id="how" aria-labelledby="how-title" className="relative z-10 pb-[10svh]">
          <div className="lp-wrap">
            <div className="max-w-[40rem]">
              <p className="lp-label">How it works</p>
              <h2 id="how-title" className="lp-display mt-5 text-[clamp(2rem,5.4vw,4rem)]">
                From note to handback.
              </h2>
            </div>
            <ol className="mt-6">
              {STEPS.map((s) => (
                <li
                  key={s.n}
                  data-step={s.n}
                  data-active="false"
                  className="lp-step flex min-h-[80svh] items-end py-8 md:min-h-[88svh] md:items-center"
                >
                  <div className="lp-step-panel lp-panel w-full max-w-[28rem] p-6 sm:p-8">
                    <p className="lp-label">Step {s.n} / 03</p>
                    <h3 className="mt-4 text-[clamp(1.625rem,3vw,2.25rem)] font-light leading-tight tracking-tight">{s.title}</h3>
                    <p className="mt-3 text-[1.0625rem] leading-relaxed text-paper/80">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </div>

      {/* 4. Built for trust */}
      <section id="trust" aria-labelledby="trust-title" className="relative z-10 bg-ink py-[12svh]">
        <div className="lp-wrap">
          <p className="lp-label">Built for trust</p>
          <h2 id="trust-title" className="lp-display mt-5 max-w-[34rem] text-[clamp(2rem,5.4vw,4rem)]">
            Nothing merges without your tap.
          </h2>
          <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {TRUST.map((t, i) => (
              <li key={t.title} className="lp-panel lp-reveal relative overflow-hidden p-6 sm:p-7">
                <span
                  aria-hidden
                  className="absolute inset-x-6 top-0 h-px"
                  style={{ background: "linear-gradient(90deg, transparent, var(--color-aurora-green), var(--color-aurora-cyan), transparent)", opacity: 0.55 }}
                />
                <p className="lp-label">0{i + 1}</p>
                <h3 className="mt-5 text-xl font-light leading-snug tracking-tight">{t.title}</h3>
                <p className="mt-3 text-[0.9375rem] leading-relaxed text-paper/75">{t.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 5. FAQ */}
      <section id="faq" aria-labelledby="faq-title" className="relative z-10 bg-ink pb-[14svh] pt-[4svh]">
        <div className="lp-wrap grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="lp-label">FAQ</p>
            <h2 id="faq-title" className="lp-display mt-5 text-[clamp(2rem,5.4vw,4rem)]">
              Questions.
            </h2>
            <p className="status-line mt-6 max-w-sm text-[0.9375rem] text-paper/70">
              Want a spot in the private pilots? <Jump to="join" className="text-aurora-green underline underline-offset-4">Join a pilot</Jump>.
            </p>
          </div>
          <div className="lg:col-span-7">
            {FAQ.map((f) => (
              <details key={f.q} className="group border-b border-paper/10 first:border-t">
                <summary className="flex min-h-14 items-center justify-between gap-6 py-4 text-[clamp(1.125rem,2vw,1.375rem)] font-light tracking-tight">
                  {f.q}
                  <span aria-hidden className="lp-faq-plus grid h-8 w-8 shrink-0 place-items-center rounded-full border border-paper/15 text-lg leading-none">
                    +
                  </span>
                </summary>
                <p className="max-w-[40rem] pb-6 text-[1.0625rem] leading-relaxed text-paper/75">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
