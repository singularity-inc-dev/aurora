#!/usr/bin/env node
// Aurora agent bridge. Runs next to YOUR Claude Code or Codex. Node 18+, no dependencies, no keys inside.
//   AURORA_URL            e.g. https://your-site.vercel.app   (no trailing slash)
//   AURORA_AGENT_TOKEN    the token you minted in Aurora (POST /api/agent/token)
// Commands:
//   next                         fetch your queued note and print the brief (saves it inside .git)
//   heartbeat [--spent CENTS]    tell Hardy you are still working
//   watch [--every SECONDS]      send a heartbeat on a timer until you press Ctrl+C
//   report --tests passed|failed|not-tested [--base origin/main] [--summary "text"]
//   report --test-cmd "npm test" runs your tests here and reports the result from the exit code
import { execFileSync, spawnSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const URL_ = (process.env.AURORA_URL || '').replace(/\/+$/, ''), TOKEN = process.env.AURORA_AGENT_TOKEN || ''
const die = m => { console.error('aurora-agent: ' + m); process.exit(1) }
if (!URL_ || !TOKEN) die('set AURORA_URL and AURORA_AGENT_TOKEN first.')
const [cmd = 'help', ...rest] = process.argv.slice(2)
const flag = (n, d) => { const i = rest.indexOf('--' + n); return i >= 0 && rest[i + 1] !== undefined ? rest[i + 1] : d }
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()
// Saved inside .git so `git add -A` can never commit it into your branch.
const FILE = git('rev-parse', '--absolute-git-dir') + '/aurora-task.json'

async function api(path, method = 'GET', body) {
  let r
  try { r = await fetch(URL_ + '/api' + path, { method, headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }) }
  catch { die('could not reach ' + URL_) }
  let j = {}; try { j = await r.json() } catch { /* not JSON */ }
  if (!r.ok || j.ok === false) die(`${path}: ${j.message || 'HTTP ' + r.status}${j.code ? ' (' + j.code + ')' : ''}`)
  return j
}
const saved = () => { if (!existsSync(FILE)) die('no task saved: run "next" first.'); return JSON.parse(readFileSync(FILE, 'utf8')) }

if (cmd === 'next') {
  const { task } = await api('/agent/next')
  if (!task) { console.log('Nothing queued for you.'); process.exit(0) }
  writeFileSync(FILE, JSON.stringify({ taskId: task.taskId, branch: task.branch }))
  console.log(`TASK ${task.taskId}: ${task.title}
Branch to push:  ${task.branch}
Only change:     ${task.scope.join(', ')}
Must include:    ${task.acceptance.length ? task.acceptance.map(a => `${a.path} (contains "${a.contains}")`).join('; ') : 'nothing specific'}
Time left:       ${task.minutes} min     Budget left: ${task.cents}¢     Heartbeat at least every ${Math.max(1, Math.floor(task.idleMinutes / 2))} min
Rules:
${task.rules.map(r => '  - ' + r).join('\n')}
Give this brief to your agent. When it is done, run: aurora-agent.mjs report --tests passed`)
} else if (cmd === 'heartbeat') {
  const s = saved(); const spent = flag('spent'); const r = await api('/agent/heartbeat', 'POST', { taskId: s.taskId, ...(spent !== undefined ? { spentCents: Number(spent) } : {}) })
  console.log(`ok. spent ${r.spentCents}¢ of ${r.capCents}¢`)
} else if (cmd === 'watch') {
  const s = saved(), every = Math.max(10, Number(flag('every', '60')) || 60)
  const beat = async () => { const r = await fetch(URL_ + '/api/agent/heartbeat', { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: JSON.stringify({ taskId: s.taskId }) }).catch(() => null); if (r && r.status === 409) { console.log('Hardy stopped this run. Stop work.'); process.exit(2) } else console.log(new Date().toISOString(), r ? r.status : 'offline') }
  await beat(); setInterval(beat, every * 1000)
} else if (cmd === 'report') {
  const s = saved()
  let tests = flag('tests')
  const tc = flag('test-cmd')
  if (tc) { const r = spawnSync(tc, { shell: true, stdio: 'inherit' }); tests = r.status === 0 ? 'passed' : 'failed' }
  if (!['passed', 'failed', 'not-tested'].includes(tests)) die('give --tests passed|failed|not-tested or --test-cmd "<command>".')
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD'), head = git('rev-parse', 'HEAD')
  if (branch !== s.branch) die(`you are on ${branch}, the note says ${s.branch}.`)
  const base = flag('base', 'origin/main')
  const range = `${git('merge-base', base, 'HEAD')}..HEAD`
  const files = git('diff', '--name-only', range).split('\n').filter(Boolean)
  const stat = git('diff', '--shortstat', range); const m = stat.match(/(\d+) insertion/), d = stat.match(/(\d+) deletion/)
  const changedLines = (m ? +m[1] : 0) + (d ? +d[1] : 0)
  const r = await api('/agent/report', 'POST', { taskId: s.taskId, branch, headSha: head, changedFiles: files, changedLines, testResult: tests, summary: flag('summary', '') })
  console.log(`Reported ${files.length} file(s), ${changedLines} line(s), tests ${tests}. Hardy's verdict: ${r.verdict ?? 'unchanged'}.`)
  console.log('Remember: push the branch yourself. Only your owner can merge, with Approve.')
} else console.log('Commands: next | heartbeat [--spent CENTS] | watch [--every SECONDS] | report --tests passed|failed|not-tested [--base origin/main] [--summary "..."] | report --test-cmd "npm test"')
