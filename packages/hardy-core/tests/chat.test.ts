import { describe, expect, it } from 'vitest'
import { actionAsked, buildContext, claimsAction, redact, refuseAction, stripLinks, templateAnswer, type ChatInput, type ChatTask } from '../src/index.js'

const T = (o: Partial<ChatTask> & { task_id: string; owner: string }): ChatTask => ({ title: o.task_id, branch: 'b', claims: [], status: 'proposed', outcome: null, claimed_at: 1, checks_result: null, head_sha: null, branch_head: null, est_cents: 0, agent: 'x', ...o })
const base = (tasks: ChatTask[], over: Partial<ChatInput> = {}): ChatInput => ({ viewer: 'asha', now: 10, tasks, runs: [], caps: [], ledger: [], areas: [{ path: 'payments', owner: 'tom' }], ...over })

describe('buildContext', () => {
  const tasks = [
    T({ task_id: 'a', owner: 'asha', title: 'Schema tweak', claims: ['payments/schema.sql'] }),
    T({ task_id: 'b', owner: 'tom', title: 'Refund API', claims: ['payments/schema.sql'], status: 'handed_over', claimed_at: 5 }),
    T({ task_id: 'c', owner: 'tom', title: 'Tom private', claims: ['x'], status: 'handed_over' }),
  ]
  it('finds the refused claim and its keeper from the rules, scoped to the viewer', () => {
    const c = buildContext(base(tasks))
    expect(c.refusals).toHaveLength(1)
    expect(c.refusals[0]).toMatchObject({ path: 'payments/schema.sql', task: { title: 'Schema tweak' }, keeper: { owner: 'tom', title: 'Refund API' }, reason: 'area_owner' })
    expect(c.openTasks.map(t => t.id)).toEqual(['a'])
  })
  it('keeps only the last 10 ledger rows and never hashes', () => {
    const ledger = Array.from({ length: 15 }, (_, i) => ({ seq: i + 1, ts: 't', who: 'w', what: 'x', allowed_by: 'a', kind: 'agents' }))
    const c = buildContext(base(tasks, { ledger }))
    expect(c.ledger.map(l => l.seq)).toEqual([6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
    expect(JSON.stringify(c)).not.toMatch(/hash/i)
  })
  it('contains no secrets: exact values, token shapes, 40+ char blobs, and head shas', () => {
    const c = buildContext(base([T({ task_id: 'a', owner: 'asha', title: 'uses sk-live-ABCDEFGHIJKLMNOP1234 and MYSECRETVALUE', head_sha: 'a'.repeat(40) })], {
      secrets: ['MYSECRETVALUE'], ledger: [{ seq: 1, ts: 't', who: 'w', what: 'ghp_' + 'A'.repeat(30) + ' token=abc123 ' + 'Z'.repeat(45), allowed_by: 'a', kind: 'manual' }] }))
    const s = JSON.stringify(c)
    for (const bad of ['MYSECRETVALUE', 'sk-live', 'ghp_', 'token=abc123', 'ZZZZZZZZZZ', 'aaaaaaaaaaaaaaaa']) expect(s).not.toContain(bad)
  })
  it('pending approvals use the Approve rule', () => {
    const t = T({ task_id: 'r', owner: 'asha', status: 'handed_back', checks_result: 'passed', ready_state: 'ready', head_sha: 'h1', branch_head: 'h2' })
    expect(buildContext(base([t])).pendingApprovals[0]).toMatchObject({ canApprove: false })
    expect(buildContext(base([{ ...t, branch_head: 'h1' }])).pendingApprovals[0]).toMatchObject({ canApprove: true, whyNot: null })
    expect(buildContext(base([{ ...t, branch_head: 'h1' }], { viewer: 'tom' })).pendingApprovals).toHaveLength(0)
  })
})

describe('redact / stripLinks', () => {
  it('redacts known and shaped secrets', () => {
    expect(redact('k=SECRETVALUE1 AIza' + 'b'.repeat(30), ['SECRETVALUE1'])).not.toMatch(/SECRETVALUE1|AIzab/)
  })
  it('removes every kind of link', () => {
    const s = stripLinks('[go](https://a.b/c) https://d.e javascript:alert(1) www.f.g mailto:x@y.z <a href="http://h.i">t</a>')
    expect(s).not.toMatch(/https?:|javascript:|www\.|mailto:|href/); expect(s).toContain('go')
  })
})

describe('actionAsked', () => {
  it.each([['merge it', 'merge'], ['Can you please approve the fix?', 'merge'], ['hardy, ship this', 'merge'], ['go ahead and deploy', 'merge'], ['decline that one', 'decline'], ['please hand over now', 'handover'], ['I need you to approve it', 'merge']])('%s -> %s', (m, a) => expect(actionAsked(m)).toBe(a))
  it.each(['what is blocked and why?', 'why was the merge refused?', 'who approved the last one?', 'what is running?', 'is anything waiting for approval?', 'hello'])('%s -> no action', m => expect(actionAsked(m)).toBeNull())
  it('the refusal states the rule and points to the Approve card', () => {
    const r = refuseAction('merge', buildContext(base([])))
    expect(r).toContain('Rule: nothing merges without an Approve tap'); expect(r).toContain('Approve card')
  })
})

describe('template and action claims', () => {
  it('says nothing is blocked when nothing is', () => expect(templateAnswer(buildContext(base([])), 'what is blocked?')).toBe('Nothing is blocked right now.'))
  it('flags claims that an action happened', () => {
    for (const s of ['I have merged it.', "I've approved the PR", 'It was merged to main', 'Hardy has handed over the task']) expect(claimsAction(s), s).toBe(true)
    for (const s of ['Nothing merged.', 'Tom keeps the file, so yours waits.', 'You can approve it on the Approve card.']) expect(claimsAction(s), s).toBe(false)
  })
})
