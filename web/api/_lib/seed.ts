import type { OwnerCap, Task } from './types.js'
const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
const base = { project_id: 'demo', agent: '', task_kind: 'feature', claims: [] as string[], est_cents: 0, proposed_at: null, approved_at: null, started_at: null, finished_at: null, checks_result: null, outcome: null, reject_reason: null, handed_off_to: null, head_sha: null, branch_head: null, pr_ref: null, merged_at: null, ready_state: null as null | 'ready', evidence: null, agent_note: null, acceptance: [] as Array<{ path: string; contains: string }> }

/** Who owns which area (the demo's CODEOWNERS). The area owner keeps a contested file. */
export const AREAS = [
  { path: 'payments', owner: 'tom' }, { path: 'src/refunds', owner: 'tom' }, { path: 'src/charge', owner: 'tom' },
  { path: 'src/webhooks', owner: 'rui' },
  { path: 'src/ledger', owner: 'asha' }, { path: 'db/migrations/ledger', owner: 'asha' }, { path: 'src/invoices', owner: 'asha' }, { path: 'src/money', owner: 'asha' }, { path: 'tests', owner: 'asha' },
]

export const SEED_CAPS: OwnerCap[] = [
  { project_id: 'demo', owner: 'asha', cap_cents: 800, spent_cents: 0 },
  { project_id: 'demo', owner: 'tom', cap_cents: 1200, spent_cents: 0 },
  { project_id: 'demo', owner: 'rui', cap_cents: 600, spent_cents: 0 },
]
export const SEED_TASKS = (): Task[] => [
  // Asha's proposed tasks (the Handover screen)
  { ...base, task_id: 't-webhook-tests', owner: 'asha', agent: 'claude-code', title: 'Webhook tests', branch: 'feat/webhook-tests', claims: ['tests/webhooks'], acceptance: [{ path: 'tests/webhooks/signature.test.js', contains: 'signature' }], est_cents: 300, status: 'proposed', proposed_at: ago(3), handed_off_to: "Tom's agent" },
  { ...base, task_id: 't-ledger-migration', owner: 'asha', agent: 'cursor', title: 'Ledger migration', branch: 'feat/ledger-v2', claims: ['db/migrations/ledger', 'src/ledger'], acceptance: [{ path: 'db/migrations/ledger/002_ledger_v2.sql', contains: 'create table' }], est_cents: 350, status: 'proposed', proposed_at: ago(3), handed_off_to: 'Hardy' },
  { ...base, task_id: 't-invoice-pdf', owner: 'asha', agent: 'codex', title: 'Invoice PDF', branch: 'feat/invoice-pdf', claims: ['src/invoices'], acceptance: [{ path: 'src/invoices/pdf.js', contains: 'export' }], est_cents: 200, status: 'proposed', proposed_at: ago(3), handed_off_to: null },
  // Overlaps Tom's open claim on payments/schema.sql, so Hardy refuses it: the demo of the claims rule.
  { ...base, task_id: 't-schema-tweak', owner: 'asha', agent: 'cursor', title: 'Payments schema tweak', branch: 'feat/schema-tweak', claims: ['payments/schema.sql'], est_cents: 100, status: 'proposed', proposed_at: ago(3), handed_off_to: 'Hardy' },
  // Other owners' open claims (handed over, still working)
  { ...base, task_id: 't-refund-api', owner: 'tom', agent: 'claude-code', title: 'Refund API', branch: 'feat/refund-api', claims: ['src/refunds', 'payments/schema.sql'], est_cents: 400, status: 'handed_over', approved_at: ago(2), started_at: ago(2) },
  { ...base, task_id: 't-webhook-retries', owner: 'rui', agent: 'claude-code', title: 'Webhook retries', branch: 'feat/webhook-retries', claims: ['src/webhooks'], est_cents: 250, status: 'handed_over', approved_at: ago(1), started_at: ago(1) },
  // Handbacks waiting for an Approve tap
  { ...base, task_id: 't-rounding', owner: 'asha', agent: 'cursor', title: 'Currency rounding fix', branch: 'fix/currency-rounding', claims: ['src/money'], est_cents: 150, status: 'handed_back', approved_at: ago(9), finished_at: ago(1), checks_result: 'passed', ready_state: 'ready', evidence: [{ check: 'tests', ok: true, detail: 'seeded demo handback' }], head_sha: 'c3e7b10', branch_head: 'c3e7b10', pr_ref: 'PR #211' },
  { ...base, task_id: 't-sigcheck', owner: 'asha', agent: 'claude-code', title: 'Webhook signature check', branch: 'feat/webhook-sig', claims: ['src/webhooks/sig'], est_cents: 180, status: 'handed_back', approved_at: ago(9), finished_at: ago(2), checks_result: 'passed', ready_state: 'ready', evidence: [{ check: 'tests', ok: true, detail: 'seeded demo handback' }], head_sha: 'b4c9a77', branch_head: 'f00d1e2', pr_ref: 'PR #209' }, // branch moved after handback: Approve is refused
  // Two Ready heads that both write src/fees: the conflict card (example evidence, see conflict.ts)
  { ...base, task_id: 't-fee-a', owner: 'tom', agent: 'claude-code', title: 'Fee rounding (version A)', branch: 'feat/fee-rounding-a', claims: ['src/fees'], est_cents: 200, status: 'handed_back', approved_at: ago(8), finished_at: ago(2), checks_result: 'passed', ready_state: 'ready', evidence: [{ check: 'tests', ok: true, detail: 'seeded demo handback' }], head_sha: '1a2b3c4', branch_head: '1a2b3c4', pr_ref: 'PR #216' },
  { ...base, task_id: 't-fee-b', owner: 'rui', agent: 'codex', title: 'Fee tax rules (version B)', branch: 'feat/fee-tax-b', claims: ['src/fees/rules'], est_cents: 180, status: 'handed_back', approved_at: ago(8), finished_at: ago(2), checks_result: 'passed', ready_state: 'ready', evidence: [{ check: 'tests', ok: true, detail: 'seeded demo handback' }], head_sha: '5d6e7f8', branch_head: '5d6e7f8', pr_ref: 'PR #217' },
  { ...base, task_id: 't-ratelimit', owner: 'tom', agent: 'codex', title: 'Rate limit on /charge', branch: 'feat/rate-limit', claims: ['src/charge'], est_cents: 220, status: 'handed_back', approved_at: ago(9), finished_at: ago(1), checks_result: 'passed', ready_state: 'ready', evidence: [{ check: 'tests', ok: true, detail: 'seeded demo handback' }], head_sha: 'a91f3c2', branch_head: 'a91f3c2', pr_ref: 'PR #214' },
]

export const DEMO_MEMBERS = [{ name: 'asha', role: 'admin' as const }, { name: 'tom', role: 'member' as const }, { name: 'rui', role: 'member' as const }]
