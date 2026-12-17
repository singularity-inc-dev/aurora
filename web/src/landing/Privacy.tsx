import { CONTACT_EMAIL } from "./site";

const H2 = "mt-12 text-2xl font-light tracking-tight";
const P = "mt-3 leading-relaxed text-paper/80";

export default function Privacy() {
  return (
    <main id="main" className="relative z-10 pb-24 pt-32 sm:pt-40">
      <div className="lp-wrap">
        <article className="max-w-[40rem]">
          <p className="lp-label">Privacy</p>
          <h1 className="lp-display mt-5 text-[clamp(2.25rem,6vw,4rem)]">What we store, and why.</h1>
          <p className={P}>Last updated 4 November 2026. This page covers the Aurora landing page and its “Join a pilot” form.</p>

          <h2 className={H2}>What we store</h2>
          <p className={P}>When you join a pilot we store:</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-paper/80">
            <li>your email address,</li>
            <li>your team size,</li>
            <li>your answer to “What would you hand to an agent for 2 hours?”, if you wrote one,</li>
            <li>the time you signed up.</li>
          </ul>
          <p className={P}>
            When you join, we also send you one automatic confirmation email, email a copy of your sign-up to our team inbox,
            and add it as a row in a private Google Sheet that we use to manage the pilot list.
          </p>

          <h2 className={H2}>Why</h2>
          <p className={P}>
            To email you about Aurora private pilots, and to learn what teams would hand to an agent. Nothing else.
          </p>

          <h2 className={H2}>What we don&rsquo;t do</h2>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-paper/80">
            <li>We never sell your data, and we never share it for marketing.</li>
            <li>This site has no analytics, no trackers, no advertising scripts and no cookies.</li>
            <li>Fonts and images are served from this site, not from third parties.</li>
          </ul>

          <h2 className={H2}>Who handles it for us</h2>
          <p className={P}>
            The site is hosted on Vercel and the sign-up list is stored in a Neon Postgres database. Confirmation and team
            emails are sent through Gmail, and the pilot list sheet lives in Google Sheets. All of them process data on our
            behalf. Like any host, Vercel may keep standard server logs of requests, which can include IP addresses.
          </p>

          <h2 className={H2}>Delete your data</h2>
          <p className={P}>
            Email <a className="text-aurora-green underline underline-offset-4" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>{" "}
            from the address you signed up with and ask us to delete it. We will remove your entry from the database, the sheet and our inbox.
          </p>
        </article>
      </div>
    </main>
  );
}
