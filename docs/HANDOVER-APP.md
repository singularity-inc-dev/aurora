# The handover app

What the new screens do, how to switch them on, and what is not proven yet. Settings and email are explained in `GO-LIVE-CHECKLIST.md`, real merges in `GITHUB-APP.md`.

## Switch it on

1. **Database first.** Run `web/supabase/migrations/013_jobs.sql` , `014_projects_and_workspace.sql` , `015_chats.sql` `016_code_maps.sql` and then `017_refunds.sql` in the Supabase SQL editor (after 001 to 012). They only add tables and columns. Do this before the new code goes live.
2. **Settings.** The same ones as before, in Vercel. `PILOT_CREDITS` is new and optional: how many of Hardy's credits a new space starts with (500 when left out).
3. **Deploy**, then open `/api/health`. `green` must be `true` and `schema.missingMigrations` must be empty.

## Try it (about 15 minutes, use a throwaway repository)

1. Sign up with a name, an email and a PIN. No team is asked for. A team is made later, on the Team page.
2. Agents page: press **Make my key**, then copy the line it shows. Run it in the project folder on the computer where Claude Code or Codex is signed in. The folder must have no uncommitted files, `git push` must work there, and it needs a test command.
3. Home: write one small job in the box at the bottom. Hardy reads it and a card pops up. Check it, name the files it may change if Hardy could not tell, and press **Go**.
4. Leave the helper window open and the computer awake. The result comes to the Results page and by email.
5. Press **Approve**. With the GitHub App connected it merges. Without it, only the ledger is written.

## Projects, teams and the workspace

- One team can have several projects. Each has its own repo, main branch, agents, jobs, notes and chat. Switch at the top left, or with Ctrl K. Jobs in different projects never wait for each other.
- An agent belongs to the project it was connected in, because its helper runs in that folder. For a second repo, open that project and connect again there.
- **Workspace**: the board, who is here (with their pointers), the team chat (write "Hardy" to ask him) and the shared notes. Every agent reads the notes before it starts and may add up to three lines after a step.
- **Live**: every running agent, the files it changes and, only when its owner switched "Show code live" on, the last lines it wrote. Those lines are replaced every few seconds and deleted when the step ends.
- **Workflow**: the bar under the top line shows where a handover is. Expand opens the whole way from the words to the merge.

## Branch and model

- Under the box on Home: project, branch, model and effort. The branch is where the work starts and what Approve merges into. The names come from GitHub, or from the helper's folder.
- **Auto** goes by the size of the step: Sonnet with low effort up to 25 minutes, Opus with medium effort up to 75, Opus with high effort above. A step that was sent back moves up one level. Codex keeps its own model on Auto and only gets the effort.
- A picked model runs only in its own tool. If your plan does not have it, the step comes back with the tool's own message.
- The list is in `web/api/_lib/models.ts`. Update it when Anthropic or OpenAI rename a model.

## Passing on and repeating

- **Pass it on** (job page) offers a job to a teammate. It moves with its plan, checks and finished steps once they say yes. Steps on an agent they may not use go to their own agent.
- **Repeat** hands the same agreed card over again on set days. It waits while the last one is undecided, and says why when it skips.

## Any other coding agent (MCP)

`node aurora-agent.mjs mcp` in a connected folder is an MCP server for Claude Code, Codex, Cursor, Gemini CLI and others: `check_files`, `jobs`, `read_notes`, `add_note`, `tell_team`, `draft_job`. It has no tool to start, stop, approve or merge. For Claude Code: `claude mcp add aurora -- node aurora-agent.mjs mcp`.

## Time, credits and stopping

- Hardy suggests a time limit and a credit limit after reading the job. Both can be changed on the card, and later while the job waits, runs or is stopped.
- **Stop** is on the job in the conversation, in the "running" square at the top of every page, and on the job page. The agent stops within about 15 seconds. Finished steps are kept, half-done work goes to `git stash` on that computer.
- **Continue** starts again at the step that was stopped. A job that used up its credits goes on after the limit is raised.
- The bell at the top shows everything that needs a yes or a no.

## Give a pilot team its credits

Open `web/supabase/pilot-credits.sql`, change the email and the number, and run it in the Supabase SQL editor.

## What Hardy does with each step

- Sends it back when tests fail or were not run, when nothing was changed, when a file outside the job was changed, or when too many lines were changed. After the allowed tries it stops the job and says why.
- Passes a "proof" check only when the agent names a test file that is part of the change and the project's tests passed. Everything else is left for the person to judge.
- Two jobs that touch the same files do not run together. The second one starts from the first one's finished branch, and cannot be approved before it.

## What the helper does when something goes wrong

| Situation | What happens |
| --- | --- |
| Claude Code or Codex hits its usage limit | Waits, tries every 15 minutes, says so in the job's chat. Uses up no try. |
| Not signed in, or it crashes | Counts as a try, with the reason shown. |
| Tests never finish | Stopped after 30 minutes and counted as failed. |
| Files outside the job were changed | The helper puts them back before the next try. |
| `git push` stops working | Counts as a try, so the agent is not run over and over. |
| Your own uncommitted files are in the folder | The step waits and the chat says so. Nothing of yours is touched. |

## Motion

The timings of the success burst, dot matrix, focus hop, process ring, workflow, chat and cursors follow Motionboard's recipes (MIT licence, github.com/krisyangdev/motionboard). The drawings and the code are Aurora's own (`web/src/next/motion.tsx`). With "reduce motion" on, everything shows its end state.

## Limits

- The tests run on the person's computer, not on Hardy's server. Hardy trusts the helper's report.
- When an agent changes tests that were there before, the helper also runs the old versions. If those fail, the person gets a check to decide. A new test that proves little is not caught.
- Finished jobs that ran side by side are tested together by an idle helper, at most 6 at a time. A failure shows on each job but does not block Approve.
- What is typed in Claude Code itself shows in Aurora only after `node aurora-agent.mjs mirror on`. Codex is not mirrored. A message written in Aurora reaches the agent at its next step.
- Stopping reaches the agent through the helper. If that computer is offline, the agent there goes on until it is back or done, but Aurora takes nothing from it.
- There is no undo for an approved merge in Aurora. Use the Revert button on GitHub.
- The conversation on Home is remembered in that browser only. The jobs themselves are on the Queue and Results pages everywhere.
- The computer has to stay awake with the helper running.
- The credits shown for agents are an estimate. Only Hardy's credits are charged.
- The helper itself needs a computer. On a phone you can hand over, read the proof and decide.

## Tested, and not tested

Tested: the unit tests, the whole journey in a browser with two people and real git repositories, and the same journey on a local Postgres with all 14 migrations: two people, two projects, the live view, passing a job on, the MCP server and deleting an account. A stand-in program played the part of the agent.

Not tested: a signed-in Claude Code or Codex, the live Supabase project, Gemini, the GitHub App, Resend or Gmail, Slack, Discord and Stripe. Try each one once before a customer does.

## See the screens without a server

`pnpm preview:screens` in `web/` opens every screen with made-up people and jobs. It is never part of the real site.

## Chats and the workflow canvas

- **Chats** (`#home`, `#chat-ID`): every conversation with Hardy is saved in `talks` and `talk_lines` (migration 015). Only the person who wrote a chat can list, open, rename, pin, find or delete it; the jobs handed over in it stay with the team. Keys pasted by accident are cut out before saving. Hardy reads the earlier lines from the database, never from the browser. A person's chats go with their account and are in "Download my data".
- **Workflow** (`#flow`, `#flow-ID`, `#flow-all`): one drawing of what goes into what. `src/next/graph.ts` works it out from the job as it is; nothing about it is stored. Press a box for what went in and what came out, Replay for how it went, Everything for all jobs of the project.
- **Menu**: Home, Workspace (Board, Live code, Queue), Workflow, Results (Finished jobs, Reports, Ledger), Project map, Team and agents, Credits, Preferences. Old addresses such as `#queue` and `#ledger` still work.
- **Before a merge** Aurora compares the exact commit on GitHub with the files the job may change, and refuses when a check on GitHub is red (`seenOnGithub`).

## The project map

- **Boxes** (`#projects`): every project of every team you are in, with its description, a small picture, and Expand. A project without a description borrows one from its `package.json` or README; what a person writes always wins.
- **Map** (`#map-ID`): one dot is one file, and every part of the code stands on a tray of its own with its name beside it. Small tabs colour the dots by part, last change, person or agent. Press a dot for who changed it, with which agent and model, what, when, and how many lines. Press a name to go into that part.
- **Where it comes from**, in this order: (1) the helper reads git in the project's folder when it starts and again when the main branch moves (`code_maps`, migration 016); (2) with GitHub connected and no helper, the files come from GitHub and the history of a file is asked for when you press it; (3) otherwise only files that Aurora's jobs changed.
- **Which agent did it**: from Aurora's own jobs, and from names in the commit (`Aurora-Agent`, `Aurora-Model`, `Co-Authored-By`). When a commit names no agent, the map says so. It never guesses.
- **Limits**: 6,000 files, 1,500 commits, the last 6 changes of each file. The code itself and email addresses are never sent for the map.
- **In 3D, without a 3D library**: `src/next/world.ts` does the maths and draws on a flat canvas; `src/next/screens/Stage.tsx` is the screen around it. Every file is a single dot on one low level; one that changed often floats a little higher. There are no lines from the dots to the names: a name stands on the side of its part where it covers the fewest other dots. Drag to turn, scroll or pinch to come closer. Switches: 3D or Top, Apart, Names, Turn. History plays the last 160 known changes, oldest first. It stands still by default, and for people who asked for less motion nothing moves by itself. The first version, with columns and callouts, is kept on the branch `claude/map-3d-saved`.
- **Motion**: it turns slowly by itself until Stop turning. For people whose computer asks for less motion it stands still.
- **Dot lettering** (`src/next/dotfont.tsx`): only for short names. Sentences stay in normal type, and screen readers get normal text.

## The first hour of a new customer (25 December)

- **Connecting** (`Connect` in `screens/Account.tsx`): the two lines to paste stay on screen until the helper has called in, and a sign next to them changes from waiting to connected by itself. "Connected" is only said when that happened.
- **The helper** names what is missing and the exact command that fixes it: no git project, nothing committed, not on GitHub, never pushed, uncommitted files, Node too old, a dead key. Leave out `--key` and it asks for the key without showing it.
- **The card**: what is missing stands right above Go, and "You pay Aurora" is separate from the agents' own plan.
- **Without GitHub**: Results shows the branch and how to merge it, and the ledger says "Approved, not merged on GitHub".
- **Messages** carry a link to the result: `APP_URL`, else the address Vercel gives.
- **Names** may have several words in any alphabet. The one-word rule is gone.
- **Work sign** (`WorkDots` in `motion.tsx`): dots flow in while a job is read, climb like the logo while it is done, and settle into a check. Hardy is a ball of points of light (`Mind` in `Hardy.tsx`), teal, and it moves only while there is work. The team's agents are the same ball in amber. Red means a problem, grey means waiting. There is no mascot.
- **Help** is at `#help`, also when signed out. **Browser messages** for a finished or stuck job are switched on in Preferences.
