# Aurora Beta control audit (re-run after the invite, email and agent-tool fix)

Method: every handler (`onClick`, `onSubmit`, `onChange`, `href`) read in `web/src`, then each screen driven in a browser with Playwright at 1440 and 390 pixels wide (`web/scripts/check-ui.cjs`, `e2e-accounts.cjs`, `screens-sweep.cjs`; screenshots in `docs/ui-screens/`) and every API action covered by a test (`web/tests/`, including the whole journey in `journey.test.ts`). Date: 2026-12-19. The first audit (2026-12-17) found 23 fake controls and 1 dead one; those were removed in the earlier Beta pull request and the list below is the current state.

Verdicts: **REAL** = changes saved data or does a real call. **PARTLY** = works, but the claim is smaller than it sounds. **FAKE** = only a toast, animation, local state or static sample text. **DEAD** = does nothing.

| Screen | Control | Really does | Verdict |
| --- | --- | --- | --- |
| Landing | Nav links, Beta Version, Join a pilot | Scroll, or go to the sign-in screen | REAL |
| Landing | Waitlist form | `POST /api/waitlist`, one row per email | REAL |
| Landing | Countdown | Own timer, no network | REAL |
| Privacy | Page text | Rewritten 2026-12-18 against the code (every item checked) | REAL |
| Gate | Sign in | `POST /api/auth/signin`, signed session; 5 wrong PINs lock 10 minutes | REAL |
| Gate | Create team (name, email, PIN) | `POST /api/team/create`; emails a 6-digit code; creator is admin | REAL |
| Gate | Forgot your PIN? | `#/forgot`: `pin-forgot` emails a code, `pin-reset` sets a new PIN; same reply whether the address exists or not | REAL |
| Forgot | Send code, Reset PIN | As above; code single-use, 10 min, 5 tries | REAL |
| Join | Page load | `join-info` shows team and the locked email, or "link not valid" | REAL |
| Join | Name, PIN, Join | `join`: consumes the one-use invite, makes the member, signs in | REAL |
| Join | 2 welcome screens (Welcome, Your first handover) | Static text; Next and Go to Handover only navigate | PARTLY (explanation only, says so) |
| Shell | Sidebar open/close | Stores `aurora-sidebar` in localStorage | REAL |
| Shell | Sidebar items, bottom bar | Hash routes | REAL |
| Shell | Theme toggle | Sets `aurora-theme` | REAL |
| Shell | Sign out | Clears the session | REAL |
| Shell | Beta Version pill | Label only, top of signed-in pages | PARTLY (label) |
| Shell | Email notice: Verify, Hide | Only when the server can send email and the address is unverified, only on Cockpit and Team. `email-send` then `email-verify`; Hide is kept for the session (sessionStorage) | REAL |
| Shell | Admin hand-over banner: Accept / Decline | `transfer-respond`; roles swap on accept | REAL |
| Shell | Storage banner | Shown when the server answers 503 `storage_unavailable`; forms disabled | REAL |
| Cockpit | Message box, Send | `POST /api/chat` (Gemini); empty send does nothing | REAL |
| Cockpit | Approve and merge | `POST /api/approve`: owner only, exact commit, once; merges on GitHub only when connected, otherwise says "ledger only" | REAL |
| Cockpit | Decline | `POST /api/reject` | REAL |
| Cockpit | Evidence | Real stored evidence | REAL |
| Cockpit | Hide | Hides a result line in this tab only | PARTLY (label is honest) |
| Start | Step 1 Verify email | As the notice above | REAL |
| Start | Step 2 Link repo, Connect GitHub | `repo` saves the address; `github-connect` + `github-return` check the installation | REAL |
| Start | Step 3 Invite teammates | `invite-create` emails a link; list shows pending, Revoke does `invite-revoke` | REAL |
| Start | Later steps (task note, first handover) | Same calls as Handover | REAL |
| Handover | Task list, checkboxes | `GET /api/handover` | REAL |
| Handover | Save task note | `PUT /api/handover` | REAL |
| Handover | Away chips, limits, "Who does this task?" | Sent with the handover; the worker choice is remembered in this browser (localStorage) and defaults to Hardy's built-in agent | REAL |
| Handover | Hand over | `POST /api/handover` | REAL |
| Handover | Save draft | localStorage on this device only (the caption says so) | PARTLY (honest) |
| Ledger | Rows, filters, search, Verified badge | `GET /api/ledger`; chain checked; filters are view-only | REAL |
| Credits | Buy credits, seats, portal | Stripe test mode only | REAL |
| Team | Members list | `GET /api/team` | REAL |
| Team | Link repo, Connect GitHub | As Start step 2 | REAL |
| Team | Invite form | `invite-create`; shows the link in a read-only box with Copy link ("Copied"); says plainly if the email failed or email is off | REAL |
| Team | Open invites: Copy link, Revoke | Link rebuilt from the invite id (older invites: "link not available"); `invite-revoke` | REAL |
| Team | Email panel: status, Send a test email to me | `mail-status` (SMTP login really checked), `mail-test` (3 an hour, database count); off when email is not set up | REAL |
| Team | Member menu: make admin / make member | `role-start` + `role-confirm` (email code); disabled with the reason when email is off | REAL |
| Team | Member menu: remove | `member-remove`; their session stops working at once | REAL |
| Team | Hand over admin role | `transfer-start` + `transfer-confirm` (code + PIN), then the member accepts within 48 h; off with the reason when email is off | REAL |
| Team | Cancel pending transfer | `transfer-cancel` | REAL |

Counts: REAL 42, PARTLY 5, FAKE 0, DEAD 0.

## Rules checked on every screen (`screens-sweep.cjs`, signed out and signed in, 1440 and 390)

No sideways scroll, no console or page errors, no `undefined`/`NaN` text, and the word "demo" appears nowhere (also enforced in `src` and `api` by the `no-demo` test).

## What this audit could not check

Real Supabase, real email delivery and real GitHub were not reachable from this environment. Those paths were run against faked versions (`tests/githubFake.ts`, the stub mailer, in-memory store). `docs/GO-LIVE-CHECKLIST.md` lists what to confirm on the live site.
