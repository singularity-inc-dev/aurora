# Handover envelope: open spec, version 0.1

A handover is one owner giving one agent a small, bounded piece of work, with a hard limit on what it may touch and spend, and with the owner as the only person who can accept the result. This document is the format and the rules, independent of any one implementation. The reference implementation is `packages/hardy-core` (pure rules) and `web/api` (demo service).

Words: MUST, MUST NOT and MAY are used as in RFC 2119.

## 1. The envelope

One envelope per ticket. It is created when the owner taps **Hand over**, then locked: nothing in it changes afterwards.

| Field | Type | Rule |
| --- | --- | --- |
| `id` | string | Unique per envelope. |
| `owner` | string | The person handing over. The only person who can approve or decline the result. |
| `agent` | string | The owner's own agent. One owner, one agent identity. |
| `task` | text, up to 4,000 chars | What to do. Written by the owner. |
| `done_when` | text, up to 1,000 chars | Shown back at handback. An implementation MAY check it; if it does not, it MUST say so. |
| `scope.claims` | list of repo-relative paths or patterns, up to 20 | The files the task may change. `*` one name, `?` one character, `**` any folders. A plain path covers everything below it. Also the task's *write set* (W). |
| `scope.reads` | list of paths, optional | The *rely set* (R): files the task depends on but does not change. |
| `scope.branches` | list of patterns | Branches the agent may use, for example `feat/*`. |
| `limits.task_cents` | integer ≥ 0 | Budget for this task, whole cents. |
| `limits.handover_cap_cents` | integer ≥ 0 | Budget for the whole handover. MUST NOT exceed the owner's cap. |
| `limits.task_minutes` | integer ≥ 5 | Time limit for the task. |
| `limits.step_timeout_minutes` | integer, default 60 | A step with no progress for this long is retried, then fails. |
| `limits.max_retries` | integer, default 1 | |
| `window.end` | timestamp | Default 8 hours after the tap. |
| `acceptance` | list of checks | Checks the gate runs on the result. Set by the owner, never by the agent. |
| `ledger_id` | string | The id of the ledger entry that recorded the tap (section 5). |

```json
{
  "id": "n-m3x9k1-4fqz",
  "owner": "asha",
  "agent": "claude-code",
  "task": "Add signature tests for the webhook handler.",
  "done_when": "Valid and tampered signatures are both covered.",
  "scope": { "claims": ["tests/webhooks"], "reads": ["src/webhooks"], "branches": ["feat/*"] },
  "limits": { "task_cents": 300, "handover_cap_cents": 680, "task_minutes": 60, "step_timeout_minutes": 60, "max_retries": 1 },
  "window": { "end": "2026-12-13T20:30:00Z" },
  "acceptance": [{ "path": "tests/webhooks/signature.test.js", "contains": "signature" }],
  "ledger_id": "412:4bd2…12"
}
```

## 2. Authority

1. Only the owner starts a handover, and the tap is the approval. No one else approves anything.
2. Only the owner of a task MAY approve or decline its result. The identity comes from a signed session, never from the request body.
3. An agent MUST NOT: change an envelope, merge, deploy, send, delete, spend, read another owner's keys, or start work without the owner's tap.
4. Text written by an agent is **untrusted**. It MUST be wrapped as `UntrustedText` (`{kind, source, label: "written by the agent", text}`), shown with that label, with links removed, and MUST NOT be passed to another agent or to Hardy as an instruction.

## 3. Before the tap: pre-handover check

For every task, compute the write set W and rely set R and compare with every other open task (including the owner's own).

* W ∩ W ≠ ∅ → **Block**.
* W ∩ R ≠ ∅ (one task writes what the other relies on) → **Dependency**: the writer goes first.
* otherwise → **Allow**.

On a Block the **keeper rule** names who keeps the file: the owner of the area that covers the overlap (CODEOWNERS or equivalent); if neither or both own it, the earlier open claim; on a tie, the lower id. A handover with a Block MUST be refused and the refusal MUST name the keeper and why. A claim stays open until its task has an outcome.

Merge order is a topological sort of the Block and Dependency edges. A cycle has no order: it produces at most 3 questions per owner and no handover.

Also refused: a handover cap above the owner's cap; a task estimate above the handover cap; a branch outside `scope.branches`; a claim that cannot be read. Money is whole cents; a fractional or negative value is refused.

**Reserve before work.** The handover's estimated cents are reserved against the owner's cap in one compare-and-swap (`UPDATE ... SET spent = new WHERE spent = old`, and the new value MUST NOT exceed the cap). Two handovers at once cannot both fit.

## 4. State machine

Task states: `proposed → handed_over → handed_back → (accepted | rejected)`.
Run states (one run per handed-over task): `running → handed_back | blocked | failed | stopped`.

```mermaid
stateDiagram-v2
  [*] --> proposed
  proposed --> handed_over: owner taps Hand over (cap reserved)
  handed_over --> handed_back: ticket done, or run ends Blocked / Failed / Stopped
  handed_back --> accepted: owner Approve (once, exact head)
  handed_back --> rejected: owner Decline (reason)
  accepted --> [*]
  rejected --> [*]
```

**Every state change MUST be a compare-and-swap** (`UPDATE ... WHERE state = old`). A change that loses the race does nothing and writes nothing else.

### The tick

A tick decides each running task once, in this order. The first rule that applies wins.

| # | Condition | Result |
| --- | --- | --- |
| 1 | The ticket is done | Hand back. |
| 2 | The window is over | Stop the handover; tasks come back **Blocked**. |
| 3 | The handover's spend reached its cap | Stop the whole handover and pause the agent; tasks come back **Blocked**. |
| 4 | The task's spend reached its budget | Task **Blocked**. |
| 5 | The agent reported it is blocked | Task **Blocked**. |
| 6 | The task's minutes ran out | Task **Failed**. |
| 7 | A step has had no progress for the step timeout | Retry once; then task **Failed**. |

A step that would pass a cap MUST NOT be started: spend is checked before it is paid for.

## 5. Handback

Each task comes back as exactly one of:

* **Ready**: checks `passed`, at least one changed file, every changed file inside `scope.claims`, within the size limit (400 changed lines by default).
* **Failed**: checks failed, a file outside the claims, too large, or no changes.
* **Blocked**: not tested, or no result yet, or the run was stopped.

`not-tested` is never `passed`. No changes is never Ready. The gate runs on the committed files only, and evidence (one line per check, never the text of a secret) is part of the handback.

### Approve

Approve MUST: come from the task's owner; name the exact head commit handed back; work once; and be refused if the branch head changed since the handback, if the task is not Ready, or if it is already decided. It is the only operation that merges.

### Two Ready heads that conflict

For versions A and B and their combination C, let `PA`, `PB`, `PC` be the tests each passes and `SA`, `SB` the tests each was written to satisfy. Recommend A if and only if `SB ⊆ PA` and `PC ⊂ PA` (strict); recommend B symmetrically. In every other case, including missing evidence or both qualifying, the answer is **owner decision**. A recommendation never merges anything. *(This reading of the symbols is an implementation note; see "Open questions".)*

## 6. The ledger

Every action is appended with who did it, who allowed it, which model, and a hash chain.

```
hash(n) = SHA-256( seq ␟ ts ␟ who ␟ what ␟ allowed_by ␟ model ␟ kind ␟ hash(n-1) )     ␟ = U+001F
hash(0) = 64 zeros
```

`proof` is the first four and last two hex characters of `hash(n)`. A verifier recomputes every row from the first; the first mismatch is where the chain broke. Refusals (a blocked handover, a refused merge) are ledger entries too. An agent MUST NOT be able to write or edit the ledger.

## 7. Open questions

* Section 12.7 of the Aurora dossier was not available when this was written; the meaning of `S`, `P` in the evidence rule above is an interpretation.
* Whether `done_when` is checked automatically is left to the implementation.
* How an envelope is signed for use across implementations is not specified in 0.1.
