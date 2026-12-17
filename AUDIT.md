# Aurora Beta audit (written before any change)

Method: read every handler (`onClick`, `onSubmit`, `onChange`, `href`) and drove the running app with Playwright, clicking each control while recording network calls, localStorage and the hash (`/tmp` script, demo session as Tom, 1440px). Date: 2026-12-17. Branch base: main at 534622a.

Verdicts: **REAL** = changes saved data or does a real call. **PARTLY** = works but the claim is bigger than the effect. **FAKE** = only a toast, animation or local state that vanishes, or static sample text. **DEAD** = does nothing.

| Screen | Control | Claims | Really does | Verdict | Fix |
| --- | --- | --- | --- | --- | --- |
| Landing | Nav: Aurora logo, How it works, Trust, FAQ | Scrolls to a section | Scrolls (no route change) | REAL | keep |
| Landing | Nav: "Try the demo" | Shows the product | Signs into the sample team "demo" (in browser if no server) | FAKE (sample data) | Rename "Beta Version", go to create team / sign in |
| Landing | Nav: "Join a pilot" | Joins the pilot list | Scrolls to the waitlist form | REAL | keep |
| Landing | "Want to see it first? Try the demo" link (Home) | Shows the product | Same as nav demo button | FAKE | Same rename and target |
| Landing | Waitlist form | Joins the waitlist | `POST /api/waitlist`, row saved | REAL | keep |
| Landing | Countdown | Time left | Own timer, no network | REAL | Rebuild so first paint is correct (Phase 6) |
| Landing | Footer: Privacy, email | Opens page / mail | Link to `#/privacy`, `mailto:` | REAL | keep |
| Welcome | Sign in form | Signs in | `POST /api/auth/signin`, signed token | REAL | keep |
| Welcome | Create team form | Creates a team | `POST /api/team/create`, row saved | REAL | becomes the start of guided onboarding |
| Welcome | "Enter as Asha / Tom / Rui" | Try sample team | Signs in as sample members, sample ledger writes | FAKE (sample data) | Remove |
| Shell | Logo | Home | `#/` | REAL | keep (sidebar logo) |
| Shell | Pill `DEMO · checkout-service` / team name | Names the project | Static text | PARTLY | Remove; "Beta Version" badge in the sidebar |
| Shell | Repo pill | Opens the repo | Real link when a repo is saved, hidden otherwise | REAL | keep, in expanded sidebar |
| Shell | Tabs Cockpit / Work / Ledger / Team | Navigate | Hash route | REAL | become sidebar items |
| Shell | Sub-tabs Handover / Board / Agents, Team / Credits | Navigate | Hash route | REAL for Handover, Team, Credits; Board, Agents are FAKE pages | see below |
| Shell | Light/Dark toggle | Switches theme | Sets `aurora-theme` in localStorage and the page | REAL | keep, in sidebar |
| Shell | "Hardy's limits" strip (3 checks) | Limits are on | Static text; the limits are enforced in code, not by this strip | FAKE (display only) | Remove strip; code unchanged |
| Shell | "Tick HH:MM · N changes" | Background work runs | Reads real `POST /api/tick` result every 30 s | REAL (poller) | Hide text; keep the poller (it triggers `aurora:tick`) |
| Account menu | Open/close | Shows account | Opens dialog; loads `/api/team` | REAL | keep, in sidebar |
| Account menu | Switch user chips (Asha/Tom/Rui) | Switch demo user | `POST /api/auth/demo` | FAKE (sample) | Remove |
| Account menu | Team members list | Shows team | Real `GET /api/team` | REAL | keep |
| Account menu | Repo address + Save (admin) | Links repo | `POST /api/team/repo` | REAL | keep (also in onboarding and Team page) |
| Account menu | Manage team | Opens Team | Link | REAL | keep |
| Account menu | Sign out / Exit demo | Signs out | Clears the session | REAL | keep as "Sign out" |
| Cockpit | Chat history (partial refunds, Asha's agent) | A conversation | Hard-coded text | FAKE | Remove; empty state that says what to do |
| Cockpit | "3 agents running" | Live count | Static text | FAKE | Remove |
| Cockpit | "Running now" list (Ledger migration, Refund API, Refund tests) | Live work | Static sample | FAKE | Remove |
| Cockpit | "Sequenced, not blocked" card | A real overlap decision | Static sample | FAKE | Remove (real overlaps show in the Needs you card) |
| Cockpit | "Project rules" card | The rules | Static text that matches the code | PARTLY (true, not editable) | Keep as asked |
| Cockpit | "Example data" caption | Marks sample | Static text | FAKE | Remove |
| Cockpit | "auto model" pill | A model choice | Nothing; the server picks the worker | DEAD | Remove |
| Cockpit | Message box + Send | Talk to Hardy | `POST /api/chat`, reply shown; empty send does nothing | REAL | keep |
| Needs you | Approve and merge | Merges the work | `POST /api/approve`: signed-in owner only, merges on GitHub when linked | REAL (demo: records only) | Honest message when no repo or no token: "Recorded in ledger only, GitHub not linked" |
| Needs you | Decline | Rejects | `POST /api/reject` | REAL | keep |
| Needs you | Evidence | Shows proof | `<details>` of real stored evidence | REAL | keep |
| Needs you | "Dismiss" on a result line | Closes the line | Hides it in this tab only | PARTLY | keep, label "Hide" is honest; says nothing false |
| Needs you | "Switch to X" chip (demo) | Switch user | `POST /api/auth/demo` | FAKE | Remove |
| Conflicts | Conflict card | Overlap between owners | Real `/api/conflicts`; "Example evidence" note on sample | REAL | Remove the sample branch |
| Board | Whole page (columns, cards) | Live task board | Static sample | FAKE | Remove the page and route |
| Board | Person filter, Ask Hardy | Filter / ask | Filters static sample; link to cockpit | FAKE | Remove with page |
| Agents | Whole page (approval, running agents) | Live agents | Static sample; Approve/Deny/Pause change local state only | FAKE | Remove the page and route |
| Agents | Redirect, Open repo | Redirect agent / open repo | Link to cockpit / real repo link | PARTLY | Removed with page (repo link is in the sidebar) |
| Handover | Task list, checkbox | Pick tasks | Real `GET /api/handover` tasks | REAL | keep |
| Handover | Offline sample tasks | Sample | Static | FAKE | Remove |
| Handover | New task fields + Add task | Adds a task | `PUT /api/handover` (task saved) | REAL | becomes the task note (what / done-when / limits) in onboarding |
| Handover | Away chips | Sets how long you are away | Local state used in the note text | PARTLY | keep (it is sent with the note); verify in test |
| Handover | Worker select | Chooses the worker | Sent with the handover | REAL | keep |
| Handover | Hand over | Starts the handover | `POST /api/handover` | REAL | keep |
| Handover | Save draft | Saves | localStorage only | PARTLY | keep, caption "saved on this device" |
| Handover | "Hardy's brief" (Done / Next / Risk) | Real summary | Static sample text | FAKE | Remove |
| Handover | "Hardy will not" list | Limits | Static text that matches the code | PARTLY | keep as plain text |
| Ledger | Rows | Real history | `GET /api/ledger` | REAL | keep |
| Ledger | Offline sample rows | Sample | Static | FAKE | Remove |
| Ledger | Filter chips, search | Filters | Client-side filter of loaded rows | REAL (view only) | keep |
| Credits | Buy credits, seats, portal | Stripe checkout | Real Stripe test-mode calls | REAL | keep; test mode only |
| Credits | "Example data" caption | Marks sample | Static | FAKE | Remove |
| Team | Members, Link repo, Add person | Admin tasks | `GET /api/team`, `POST /api/team/repo`, `POST /api/team/member` | REAL | keep; move into onboarding step 2 and 3 |

## Counts (controls as listed above)

REAL 31, PARTLY 8, FAKE 23, DEAD 1.

## What the fix does

- Removed: demo team, demo entry route, offline browser demo, sample data, Board page, Agents page, "Hardy's limits" strip, Tick text, "auto model", Hardy's brief, "Running now", "Sequenced" card, "Example data" captions, demo user switching.
- Kept and made honest: Approve (ledger-only message), Save draft (device-only caption).
- New: left sidebar, guided onboarding, real empty states.
