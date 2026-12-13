# Aurora: submission

## Problem

Teams now give each person an AI agent. Those agents work at the same time. They edit the same files. Nobody sees the clash until the merge.

Agents also spend money. One run can use a whole month's budget.

Today a person has to watch every agent. That is the work agents were meant to remove.

## Solution

Aurora separates deciding from building.

People decide while signed in. They pick tasks, name the files, and set a spend cap. Then they hand over.

Agents build while people are away. Work comes back as a short list of decisions.

Hardy is the neutral referee across different people's agents. Before a handover it checks that no two owners claim the same files. It names who keeps the files. It refuses spend over the cap.

Only the owner's Approve merges. It works once, for the exact commit handed back. Every step goes in a hash-chained ledger anyone can verify.

## Stripe usage

Stripe is for the team's billing, in test mode only.

- Seats: a subscription, one seat per person.
- Credits: a one-off pack of 500, bought at checkout.
- A webhook records each payment once, by Stripe's event id, and writes a ledger row.

**Status:** checkout, portal and status routes and the database tables are on branch `claude/aurora-stripe`. The webhook is not built yet. This branch shows a disabled Buy button. See [WHAT-IS-REAL.md](WHAT-IS-REAL.md).

## Real-world use

The target is a team of 2 to 10 people, each owning an area of one product: UI, backend, queries, model training.

The first test is a pilot on real teams. A read-only audit of a team's git history shows how often their work really overlaps. Real handovers are then measured: how many are approved, how many conflict, how long approval takes.

Aurora also runs as a Paperclip plugin for teams that host their own agents.

## What is next

1. Finish the Stripe webhook and merge billing.
2. Run a handover end to end with a real Claude agent.
3. Run the pilot with a first team and measure the results.
4. Post each approval to GitHub as the owner's own review.
5. Sort decisions by risk.
6. Decide pricing. The numbers on screen are examples.
