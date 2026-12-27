// `harness flow status | next | prompt | dispatch | gate | sample` of a flow that runs by waves (task 7.2) on a scratch project with task files that carry `Touches:`,
// through `flowCommand`; and the same commands of a flow that runs by steps, which read as they always did.
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { flowCommand } from './flow-command.mjs'
import { planSummary } from './plan.mjs'

const dirs = []
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))
const ROOT = join(import.meta.dirname, '..', '..')

const STEPS = `| # | Kind | Repo | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
| 1 | tasks | home | 1.1, 1.2, 1.3 | — | — | 3 | — | by marker | ⬜ |
| 2 | cut | home | \`1.0.0\` | 1 | — | 1 | — | — | ⬜ |
`
const FLOW = (settings, steps = STEPS) => `[← Flows](./README.md)

# Flow 1 — Ship one

**Releases:** \`1.0.0\` · **Needs:** — · **Log:** [log](./flow-1-ship-one.log.md)

## Settings

\`\`\`json
${settings}
\`\`\`

## Steps

${steps}`
const LOG = (entries = '') => `# Flow 1 — Ship one — log

## Entries

### 2026-12-26 10:00 — running
- **Orchestrator:** s1 · **Mode:** seamless · **Steps:** 1 to 2
${entries}`

const task = (id, title, extra) =>
  `[← Phase 1](./README.md)\n\n# ${id} — ${title}\n\n**Status:** ⬜ · **Agent:** C2 · **Size:** 1 SP · ${extra}\n`

function project({ settings = '{ "mode": "seamless", "run": "waves" }', log = LOG(), touches = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'flow-waves-'))
  dirs.push(root)
  const write = (path, text) => {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  cpSync(join(ROOT, 'core'), join(root, 'core'), { recursive: true })
  const profile = {
    project: { title: 'Demo', entryFile: 'AGENTS.md' },
    branches: { integration: 'develop', production: 'main' },
    plan: { complexity: { scale: { C1: 'a', C2: 'b' }, models: { C1: 'Haiku', C2: 'Sonnet' } } },
    paths: {
      plan: 'plan',
      phases: 'plan/phases',
      planIndex: 'plan/README.md',
      releases: 'plan/releases.md',
      flows: 'plan/flows',
      frameworkDir: '.'
    }
  }
  write('harness-profile.json', JSON.stringify(profile))
  write(
    'plan/README.md',
    '# Plan\n\n<!-- plan-summary:start -->\n<!-- plan-summary:end -->\n\n<!-- plan-releases:start -->\n<!-- plan-releases:end -->\n\n---\n\n<!-- plan-contents:start -->\n<!-- plan-contents:end -->\n'
  )
  write(
    'plan/phases/phase-1-one/README.md',
    '# Phase 1 — One (3 SP)\n\n**Status:** 🟡 In progress\n\n<!-- phase-tasks:start -->\n<!-- phase-tasks:end -->\n'
  )
  const own = { 1.1: touches[1.1] ?? 'sync', 1.2: touches[1.2] ?? 'sync, docs', 1.3: touches[1.3] ?? 'hooks' }
  for (const id of ['1.1', '1.2', '1.3'])
    write(
      `plan/phases/phase-1-one/${id}.md`,
      task(id, `Task ${id}`, own[id] ? `**Touches:** ${own[id]}` : '**Needs:** —')
    )
  write('plan/releases.md', '| Release | Status | Tasks, in order |\n| - | - | - |\n| `1.0.0` | 🟡 | 1.1, 1.2, 1.3 |\n')
  write('plan/flows/flow-1-ship-one.md', FLOW(settings))
  write('plan/flows/flow-1-ship-one.log.md', log)
  planSummary({ root, profile })
  return { root, profile, write }
}

const gitOf =
  ({ merged = '', branches = '' } = {}) =>
  (args) =>
    args[0] === 'tag' ? '' : args[0] === 'branch' ? branches : merged
const call = (words, scratch, { git = gitOf(), flags = {} } = {}) =>
  flowCommand({ words, flags, root: scratch.root, profile: scratch.profile, git })
const text = (result) => result.lines.join('\n')

test('next by waves lists every unit that can start, and why a ready one waits', () => {
  const result = call(['next', '1'], project())
  assert.equal(result.code, 0)
  assert.match(text(result), /Run: by waves, strict, 3 workers \(the settings\)/)
  assert.match(
    text(result),
    /Can start now \(2\):\n {2}1\.1 \(step 1\): `node .*harness\.mjs flow prompt 1 1 --unit 1\.1`/
  )
  assert.match(text(result), /1\.3 \(step 1\): `.*--unit 1\.3`/)
  assert.match(
    text(result),
    /1\.2 \(step 1\) is ready but waits: it shares the area "sync" with 1\.1, which starts now/
  )
  assert.match(text(result), /Not ready: step 2 \(needs step 1\)/)
})

test('the owner’s word and the log set the mode: by steps lists the one next step as before', () => {
  const scratch = project()
  const word = call(['next', '1'], scratch, { flags: { run: 'steps' } })
  assert.match(text(word), /^Next step of flow 1: 1 \[tasks\]/)
  assert.doesNotMatch(text(word), /Can start now/)
  const logged = project({
    log: LOG().replace('**Steps:** 1 to 2', '**Steps:** 1 to 2 · **Run:** by waves, rolling · **Workers:** 2')
  })
  assert.match(
    text(call(['status', '1'], logged)),
    /Run: by waves, rolling, 2 workers \(the "running" entry of the log\)/
  )
  const settingsOnly = project({ settings: '{ "mode": "seamless" }' })
  assert.match(text(call(['next', '1'], settingsOnly)), /^Next step of flow 1: 1 \[tasks\]/)
  assert.equal(call(['next', '1'], scratch, { flags: { run: 'sideways' } }).code, 1)
  assert.match(text(call(['next', '1'], scratch, { flags: { workers: '0' } })), /--workers is a whole number from 1/)
})

test('the limit of workers and the units that run are counted: a pushed branch is a started unit', () => {
  const scratch = project({ settings: '{ "mode": "seamless", "run": "waves", "waves": { "workers": 1 } }' })
  const free = text(call(['next', '1'], scratch))
  assert.match(free, /Can start now \(1\):\n {2}1\.1/)
  assert.match(free, /1\.3 \(step 1\) is ready but waits: the limit of 1 workers is reached/)
  const busy = text(call(['next', '1'], scratch, { git: gitOf({ branches: 'origin/feature/1.3-hooks\n' }) }))
  assert.match(busy, /1 unit running \(1\.3\)/)
  assert.match(busy, /Nothing can start now\./)
})

test('status by waves reads several units left open in the log without calling them a mismatch', () => {
  const entries = `
### 2026-12-26 10:01 — step 1 started
- **Unit:** 1.1 · **Executor:** session · **Worker:** w1

### 2026-12-26 10:02 — step 1 started
- **Unit:** 1.3 · **Executor:** session · **Worker:** w2
`
  const scratch = project({ log: LOG(entries) })
  const status = text(call(['status', '1'], scratch))
  assert.match(status, /1\.1 \(step 1\): running, wave 1, touches sync/)
  assert.match(status, /1\.3 \(step 1\): running, wave 1, touches hooks/)
  assert.match(status, /2 units running \(1\.1, 1\.3\), 1 free worker of 3/)
  assert.doesNotMatch(status, /an orchestrator stopped in the middle/)
  assert.match(status, /step 1 \[tasks\] marked ⬜, repository 🟡/)
  const stopped = project({ log: LOG(`${entries}\n### 2026-12-26 11:00 — stop: usage\n- **Reason:** x\n`) })
  assert.match(text(call(['status', '1'], stopped)), /step 1, unit 1\.1: the log has "step 1 started"/)
})

test('a merged Plan: line alone does not start a unit by waves, and does by steps as it always did', () => {
  const git = gitOf({ merged: 'Plan: 1.2\n' })
  assert.match(text(call(['status', '1'], project(), { git })), /1\.2 \(step 1\): ready/)
  const steps = text(call(['status', '1'], project(), { git, flags: { run: 'steps' } }))
  assert.match(steps, /step 1 \[tasks\] marked ⬜, repository 🟡/)
  assert.doesNotMatch(steps, /Units, from the repository/)
})

test('a unit held for the owner waits, and the others go on', () => {
  const entries = `
### 2026-12-26 10:05 — decision D3: which way
- **Unit:** 1.1 · **Choice:** waits for the owner
`
  const next = text(call(['next', '1'], project({ log: LOG(entries) })))
  assert.match(next, /Waiting for the owner: 1\.1/)
  assert.match(next, /Can start now \(2\):\n {2}1\.2 \(step 1\)/)
})

test('prompt narrows to one unit, and refuses a unit the step does not have', () => {
  const scratch = project()
  const prompt = text(call(['prompt', '1', '1'], scratch, { flags: { unit: '1.3' } }))
  assert.match(prompt, /^You are the worker of step 1 of flow 1/)
  assert.match(prompt, /Scope: 1\.3\n/)
  assert.match(prompt, /- 1\.3 — Task 1\.3/)
  assert.doesNotMatch(prompt, /1\.1 — Task/)
  assert.match(prompt, /You build 1\.3 only, a unit of the step's scope \(1\.1, 1\.2, 1\.3\)/)
  assert.match(text(call(['prompt', '1', '1'], scratch)), /- 1\.1 — Task 1\.1\n- 1\.2/)
  assert.doesNotMatch(text(call(['prompt', '1', '1'], scratch)), /You build/)
  assert.match(
    text(call(['prompt', '1', '1'], scratch, { flags: { unit: '9.9' } })),
    /Step 1 has no unit 9\.9; its units are 1\.1, 1\.2, 1\.3/
  )
  assert.match(text(call(['prompt', '1', '2'], scratch, { flags: { unit: '1.1' } })), /Step 2 is one unit/)
  assert.match(
    text(call(['status', '1'], scratch, { flags: { unit: '1.1' } })),
    /--unit names the task or issue of a step/
  )
})

test('dispatch of a unit names it in the log line and in its commands, and never continues a worker that still runs', () => {
  const entries = `
### 2026-12-26 10:01 — step 1 started
- **Unit:** 1.1 · **Executor:** session · **Worker:** w1 · **Account:** a · **Model:** Sonnet
`
  const scratch = project({ log: LOG(entries) })
  const dispatch = text(call(['dispatch', '1', '1'], scratch, { flags: { unit: '1.3', at: '2026-12-26 10:05' } }))
  assert.match(dispatch, /^Unit 1\.3 of step 1 of flow 1 \[tasks\]/)
  assert.match(dispatch, /Worker: a fresh one/)
  assert.match(dispatch, /Log "step 1 started" with: - \*\*Unit:\*\* 1\.3 · \*\*Executor:\*\*/)
  assert.match(dispatch, /flow gate 1 1 .* --unit 1\.3/)
  assert.match(dispatch, /flow sample 1 step-start 1 .* --unit 1\.3/)
})

test('the gate counts the units that run, and says how many of the ready ones fit', () => {
  const scratch = project({ settings: '{ "mode": "seamless", "run": "waves", "usage": { "subscription": "pro" } }' })
  const gate = call(['gate', '1', '1'], scratch, {
    git: gitOf({ branches: 'origin/feature/1.3-hooks\n' }),
    flags: { fiveHour: '10%@2099-01-01 00:00', weekly: '10%@2099-01-01 00:00', unit: '1.1' }
  })
  assert.match(text(gate), /Running now, counted with it: 1\.3 \(/)
  assert.match(text(gate), /Of the 1 unit\(s\) that can start now \(1\.1\)/)
  const alone = call(['gate', '1', '1'], scratch, {
    flags: { fiveHour: '10%@2099-01-01 00:00', weekly: '10%@2099-01-01 00:00', unit: '1.1' }
  })
  assert.match(text(alone), /No other unit runs now\./)
  assert.match(text(alone), /Of the 2 unit\(s\) that can start now \(1\.1, 1\.3\)/)
})

test('sample records the unit, and units measured at the same time share a window that counts for neither', () => {
  const scratch = project()
  const reading = { fiveHour: '10%@2099-01-01 00:00', weekly: '10%@2099-01-01 00:00' }
  const sample = (event, unit, at, five) =>
    call(['sample', '1', event, '1'], scratch, {
      flags: { fiveHour: `${five}%@2099-01-01 00:00`, weekly: reading.weekly, unit, at }
    })
  sample('step-start', '1.1', '2026-12-26 10:00', 10)
  sample('step-start', '1.3', '2026-12-26 10:05', 12)
  const shared = sample('step-end', '1.1', '2026-12-26 10:30', 30)
  assert.match(text(shared), /Measured use of unit 1\.1 of step 1: none of its own\. 1\/1\.3 ran at the same time/)
  const alone = sample('step-end', '1.3', '2026-12-26 11:00', 40)
  assert.match(text(alone), /none of its own\. 1\/1\.1 ran at the same time/)
  const file = readFileSync(join(scratch.root, 'plan/flows/usage.jsonl'), 'utf8')
  assert.equal(file.split('\n').filter((line) => line.includes('"unit":"1.3"')).length, 2)
  const next = sample('step-start', '1.2', '2026-12-26 12:00', 41)
  assert.equal(next.code, 0)
  assert.match(
    text(sample('step-end', '1.2', '2026-12-26 12:30', 45)),
    /Measured use of unit 1\.2 of step 1: weekly \+0%/
  )
})

test('flow check refuses a bad setting, a pin that names nothing, and a unit that is no task of its step', () => {
  const bad = project({
    settings: '{ "mode": "seamless", "run": "x", "waves": { "workers": 0, "pins": { "9.9": 2 } } }'
  })
  const checked = text(call(['check'], bad))
  assert.match(checked, /the setting run "x" is not one of steps, waves/)
  assert.match(checked, /waves\.workers must be a whole number from 1/)
  assert.match(checked, /waves\.pins names 9\.9/)
  const entries = `
### 2026-12-26 10:01 — step 1 started
- **Unit:** 9.9 · **Executor:** session

### 2026-12-26 10:02 — running
- **Orchestrator:** s1 · **Run:** by waves, sideways · **Workers:** none
`
  const log = text(call(['check'], project({ log: LOG(entries) })))
  assert.match(log, /names the unit 9\.9, which is no task or issue of step 1 \(1\.1, 1\.2, 1\.3\)/)
  assert.match(log, /has Run "by waves, sideways"/)
  assert.match(log, /has Workers "none"/)
  assert.equal(call(['check'], project()).code, 0)
  assert.equal(call(['check'], project({ settings: '{ "mode": "seamless" }' })).code, 0)
})

test('a switch that no "running" entry records is said on every reading of the mode (I-59)', () => {
  // The settings were switched to steps, the newest "running" entry still says waves, and it wins
  const scratch = project({
    settings: '{ "mode": "seamless", "run": "steps" }',
    log: LOG().replace('**Steps:** 1 to 2', '**Steps:** 1 to 2 · **Run:** by waves, strict · **Workers:** 3')
  })
  for (const action of ['waves', 'status', 'next']) {
    const out = text(call([action, '1'], scratch))
    assert.match(out, /Run: by waves, strict, 3 workers \(the "running" entry of the log\)\./, action)
    assert.match(
      out,
      /The entry wins, so run: the settings say steps, the newest "running" entry says waves: log a "running" entry/,
      action
    )
  }
  // Agreeing settings, and the owner's word, add nothing
  const agree = project({
    settings: '{ "mode": "seamless", "run": "waves" }',
    log: LOG().replace('**Steps:** 1 to 2', '**Steps:** 1 to 2 · **Run:** by waves, strict')
  })
  assert.doesNotMatch(text(call(['waves', '1'], agree)), /The entry wins/)
  assert.doesNotMatch(text(call(['waves', '1'], scratch, { flags: { run: 'steps' } })), /The entry wins/)
})

test('by steps a step that holds a unit waiting for the owner is ⏸, as it is by waves (I-60)', () => {
  const entries = `
### 2026-12-26 10:05 — decision D3: which way
- **Unit:** 1.1 · **Choice:** waits for the owner
`
  const held = project({ log: LOG(entries) })
  const steps = text(call(['next', '1'], held, { flags: { run: 'steps' } }))
  assert.match(steps, /^Next step of flow 1: 1 \[tasks\], state ⏸\./)
  assert.match(
    text(call(['status', '1'], held, { flags: { run: 'steps' } })),
    /step 1 \[tasks\] marked ⬜, repository ⏸/
  )
  // Another unit's decision, or none, leaves the step as it was; a later choice ends the wait
  const other = LOG(entries.replace('1.1', '3.9'))
  assert.match(text(call(['next', '1'], project({ log: other }), { flags: { run: 'steps' } })), /state ⬜\./)
  const ended = LOG(`${entries}
### 2026-12-26 10:20 — decision D3: which way, again
- **Unit:** 1.1 · **Choice:** go on
`)
  assert.match(text(call(['next', '1'], project({ log: ended }), { flags: { run: 'steps' } })), /state ⬜\./)
})
