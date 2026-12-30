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
          <p className={P}>Last updated 25 December 2026. This page covers the Aurora landing page, its “Join a pilot” form and the Beta Version app.</p>

          <h2 className={H2}>The “Join a pilot” list</h2>
          <p className={P}>When you join the list we store one row:</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-paper/80">
            <li>your email address,</li>
            <li>your team size,</li>
            <li>your answer to “What would you hand to an agent for 2 hours?”, if you wrote one,</li>
            <li>the time you signed up.</li>
          </ul>
          <p className={P}>
            We do not send you a confirmation email and we do not copy the row to an inbox or a spreadsheet. We use it to email you
            about Aurora private pilots and to learn what teams would hand to an agent.
          </p>

          <h2 className={H2}>The Beta Version app</h2>
          <p className={P}>When you create a team or join one, we store:</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-paper/80">
            <li>the team name, and for each person a name, an email address and a role (admin or member),</li>
            <li>each PIN as a salted hash (never the PIN itself),</li>
            <li>the GitHub repository address your admin links and, if they connect it, the number of the GitHub App installation,</li>
            <li>tasks, handovers, results, credit balances and the ledger of what happened and who allowed it.</li>
          </ul>
          <p className={P}>
            Invite links are stored as a hash and work once, for 7 days, for the address they were sent to. The 6-digit codes we
            email (to confirm an address, reset a PIN, or hand over the admin role) are stored as a hash, expire after 10 minutes
            and work once. We keep a short record of when a code was sent, to limit sends to 3 an hour.
          </p>

          <h2 className={H2}>Email</h2>
          <p className={P}>
            We email only what you ask for: a code, an invite you were sent, a notice that an admin handover was offered to you, or a test message an admin asked for. For test messages we keep a one-line count (who, when) so we can limit them to 3 an hour; nothing from the message.
            The message passes through our email provider, either Resend or the mail server the host of this Aurora has set up.
            We do not send marketing email from the app.
          </p>

          <h2 className={H2}>The project map</h2>
          <p className={P}>
            When you run the Aurora helper in a project, it reads the project&rsquo;s git history and sends us the file names, their
            sizes, and for each file the last few changes: the author&rsquo;s name, the agent and model if the commit names them, the
            time, the title of the commit and how many lines changed. It does not send the code or email addresses for the map. Everyone
            in your team can see it. A newer map replaces the old one, and it is deleted with the project or the team.
          </p>

          <h2 className={H2}>Who else sees your work</h2>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-paper/80">
            <li>
              <strong>GitHub.</strong> If your admin connects the Aurora GitHub App, it can write to that one repository only (code
              and pull requests). It acts only when an owner taps Approve. We use a short-lived token for each merge and do not keep it.
            </li>
            <li>
              <strong>Google Gemini.</strong> The built-in worker and Hardy&rsquo;s chat send the task text and the question you typed
              to Google&rsquo;s Gemini API to get an answer. Do not type secrets into either.
            </li>
            <li>
              <strong>Stripe, test mode only.</strong> Buying credits opens Stripe&rsquo;s own page. We store the Stripe customer
              and payment references, not card numbers, and no real money moves.
            </li>
            <li>
              <strong>Vercel and Supabase</strong> host the site and the database for us. Like any host, Vercel may keep standard
              server logs of requests, which can include IP addresses.
            </li>
          </ul>

          <h2 className={H2}>Cookies and what stays in your browser</h2>
          <p className={P}>
            We set no cookies and run no analytics, trackers or advertising scripts. Your browser keeps: the signed-in session
            (for this tab only, gone when you close it), the light or dark choice, whether the sidebar is open, and any handover
            draft you saved on this device.
          </p>
          <p className={P}>
            The app loads three fonts (Inter, JetBrains Mono and Space Grotesk) from Google Fonts, so Google can see your IP address
            when you open it. To slow down repeated requests, our server counts them per IP address in memory for about a minute;
            the address is not saved with your data.
          </p>

          <h2 className={H2}>What we don&rsquo;t do</h2>
          <p className={P}>We never sell your data and we never share it for marketing.</p>

          <h2 className={H2}>Delete your data</h2>
          <p className={P}>
            Email <a className="text-aurora-green underline underline-offset-4" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>{" "}
            from the address you used and ask us to delete it. We will remove your list entry and your account. Ledger rows about work
            already approved stay, including the name written in them, because the chain would break if we changed them.
          </p>
        </article>
      </div>
    </main>
  );
}
