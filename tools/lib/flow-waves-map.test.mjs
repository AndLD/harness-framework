// The map of a flow's waves in its file, and `harness flow waves` (task 7.4): built from the scope and never the state, in step with `harness plan summary`, and
// the edit of the settings block that `--switch` and `--rolling` make and nothing else.
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { flowCommand } from './flow-command.mjs'
import { parseFlow } from './flows.mjs'
import { planSummary } from './plan.mjs'
import { needsCircles, unitsOf, waveHints } from './flow-waves.mjs'
import { WAVES_END, WAVES_START, wantsWavesBlock, wavesBlock, withSettings, withWavesBlock } from './flow-waves-map.mjs'

const dirs = []
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))
const ROOT = join(import.meta.dirname, '..', '..')

const row = (...cells) => `| ${cells.join(' | ')} |`
const flowText = (settings, rows, extra = '') => `# Flow 1 — Waves

**Releases:** \`1.0.0\` · **Needs:** — · **Log:** [log](./flow-1-waves.log.md)

## Settings

\`\`\`json
${settings}
\`\`\`

## Steps

| # | Kind | Repo | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
${rows.join('\n')}
${extra}`
const ROWS = (state = '⬜') => [
  row(1, 'tasks', 'home', '1.1, 1.2', '—', '—', 4, '—', 'C2', state),
  row(2, 'cut', 'home', '`1.0.0`', '1', '—', 1, '—', '—', state),
  row(3, 'tasks', 'home', '3.1, 3.2', '2', '—', 2, '—', 'C2', state)
]
const facts = (tasks) => ({
  phases: [],
  releaseRows: [],
  needs: new Map(Object.entries(tasks).flatMap(([id, task]) => (task.needs ? [[id, task.needs]] : []))),
  touches: new Map(Object.entries(tasks).flatMap(([id, task]) => (task.touches ? [[id, task.touches]] : []))),
  points: new Map(),
  agents: new Map()
})
const TASKS = {
  1.1: { touches: ['sync'] },
  1.2: { touches: ['sync', 'docs'] },
  3.1: { touches: ['hooks'], needs: '1.2' },
  3.2: {}
}

test('the block lists the units in the order of their waves, each with its step, its needs and its areas', () => {
  const flow = parseFlow('flow-1-waves.md', flowText('{ "run": "waves", "waves": { "pins": { "3.2": 6 } } }', ROWS()))
  const block = wavesBlock(flow, facts(TASKS))
  assert.equal(
    block.split('\n').slice(2).join('\n'),
    [
      '| Wave | Unit | Step | Needs | Touches |',
      '| ---- | ---- | ---- | ----- | ------- |',
      '| 1 | 1.1 | 1 | — | sync |',
      '| 1 | 1.2 | 1 | — | sync, docs |',
      '| 2 | step 2 (cut) | 2 | step 1 | — |',
      '| 3 | 3.1 | 3 | 1.2, step 2 | hooks |',
      '| 6 | 3.2 | 3 | step 2; pinned to wave 6 | — |',
      WAVES_END
    ].join('\n')
  )
  assert.ok(block.startsWith(WAVES_START))
})

test('the block is the same whatever the State column and the plan’s status say: it is built from the scope', () => {
  const settings = '{ "run": "waves" }'
  const base = wavesBlock(parseFlow('flow-1-waves.md', flowText(settings, ROWS('⬜'))), facts(TASKS))
  assert.equal(
    wavesBlock(parseFlow('flow-1-waves.md', flowText(settings, ROWS('✅'))), {
      ...facts(TASKS),
      statuses: new Map([['1.1', '✅']]),
      merged: new Set(['1.1']),
      branches: new Set(['1.2'])
    }),
    base
  )
  assert.notEqual(
    wavesBlock(parseFlow('flow-1-waves.md', flowText(settings, ROWS())), facts({ ...TASKS, 3.2: { touches: ['x'] } })),
    base
  )
})

test('a flow gets a block when it runs by waves, or already has one, and not when it runs by steps', () => {
  const flow = (settings, extra = '') => parseFlow('flow-1-waves.md', flowText(settings, ROWS(), extra))
  assert.equal(wantsWavesBlock(flow('{ "run": "waves" }'), {}), true)
  assert.equal(wantsWavesBlock(flow('{ "mode": "seamless" }'), {}), false)
  assert.equal(wantsWavesBlock(flow('{ "mode": "seamless" }'), { flows: { run: 'waves' } }), true)
  assert.equal(wantsWavesBlock(flow('{ "run": "steps" }'), { flows: { run: 'waves' } }), false)
  assert.equal(wantsWavesBlock(flow('{ "run": "steps" }', `\n${WAVES_START}\n${WAVES_END}\n`), {}), true)
})

test('the block replaces the one between the markers, or opens a section after the steps, and nothing else changes', () => {
  const text = flowText('{ "run": "waves" }', ROWS(), '\n## Step 6c\n\nown prompt\n')
  const flow = parseFlow('flow-1-waves.md', text)
  const block = wavesBlock(flow, facts(TASKS))
  const added = withWavesBlock(text, block)
  assert.ok(added.includes('\n## Waves\n\n<!-- flow-waves:start -->'))
  assert.ok(added.indexOf('## Waves') < added.indexOf('## Step 6c'))
  assert.equal(added.replace(/## Waves[\s\S]*?<!-- flow-waves:end -->\n\n/, ''), text)
  assert.equal(withWavesBlock(added, block), added)
  assert.equal(withWavesBlock(added, `${WAVES_START}\nx\n${WAVES_END}`).includes('| 1 | 1.1'), false)
  assert.ok(withWavesBlock('# Flow\n\n## Steps\n\n| a |\n', block).endsWith(`${WAVES_END}\n`))
})

test('a circle in the needs, a unit without areas, a wider step need and a mentioned id are named', () => {
  const circle = {
    1.1: { needs: '3.1', touches: ['a'] },
    1.2: { touches: ['b'] },
    3.1: { needs: '1.1', touches: ['c'] },
    3.2: {}
  }
  const flow = parseFlow('flow-1-waves.md', flowText('{ "run": "waves" }', ROWS()))
  const units = unitsOf(flow, facts(circle))
  assert.deepEqual(needsCircles(units), [['1.1', '3.1']])
  assert.deepEqual(needsCircles(unitsOf(flow, facts(TASKS))), [])
  const hints = waveHints(unitsOf(flow, facts(TASKS)), (id) => (id === '3.2' ? 'builds on 1.1 and 3.1' : null))
  assert.deepEqual(hints.noArea, ['3.2'])
  assert.deepEqual(hints.mentioned, [{ unit: '3.2', ids: ['1.1', '3.1'] }])
  const wide = flow.steps.length && unitsOf(flow, facts({ ...TASKS, 3.1: { needs: '1.2', touches: ['h'] } }))
  assert.deepEqual(waveHints(wide).wider, [])
  const stepped = parseFlow(
    'flow-1-waves.md',
    flowText('{}', [
      row(1, 'tasks', 'home', '1.1, 1.2', '—', '—', 4, '—', 'C2', '⬜'),
      row(2, 'tasks', 'home', '3.1', '1', '—', 2, '—', 'C2', '⬜')
    ])
  )
  assert.deepEqual(waveHints(unitsOf(stepped, facts(TASKS))).wider, [
    { unit: '3.1', step: '1', named: ['1.2'], all: ['1.1', '1.2'] }
  ])
})

test('the settings block takes run and waves.rolling in its own layout, and every other key stays as it is', () => {
  const block = (json) => `## Settings\n\n\`\`\`json\n${json}\n\`\`\`\n\n## Steps\n`
  const inline = withSettings(block('{ "mode": "seamless" }'), { run: 'waves', rolling: true })
  assert.match(inline.text, /\{ "waves": \{ "rolling": true \}, "run": "waves", "mode": "seamless" \}/)
  const multi = block(
    '{\n  "mode": "seamless",\n  "run": "steps",\n  "waves": { "workers": 2, "pins": { "1.1": 2 } },\n  "x": "waves"\n}'
  )
  const edited = withSettings(multi, { run: 'waves', rolling: false })
  assert.equal(
    edited.text,
    multi
      .replace('"run": "steps"', '"run": "waves"')
      .replace('"waves": { "workers": 2', '"waves": { "rolling": false, "workers": 2')
  )
  assert.equal(withSettings(multi, { run: 'steps' }).text, multi)
  assert.match(withSettings('# Flow\n', { run: 'waves' }).error, /no settings block/)
  assert.match(withSettings(block('{ nope }'), { run: 'waves' }).error, /not valid JSON/)
})

// ---- the commands, on a scratch project ----

const task = (id, extra) =>
  `[← Phase 1](./README.md)\n\n# ${id} — Task ${id}\n\n**Status:** ⬜ · **Agent:** C2 · **Size:** 1 SP · ${extra}\n`
function project(settings = '{ "mode": "seamless", "run": "waves" }') {
  const root = mkdtempSync(join(tmpdir(), 'flow-map-'))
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
  write('plan/phases/phase-1-one/1.1.md', task('1.1', '**Touches:** sync'))
  write('plan/phases/phase-1-one/1.2.md', task('1.2', '**Needs:** — · **Touches:** docs'))
  write(
    'plan/phases/phase-1-one/1.3.md',
    task('1.3', '**Needs:** 1.1 · **Touches:** hooks\n\nSee also 1.2 for the shared catalogue.')
  )
  write('plan/releases.md', '| Release | Status | Tasks, in order |\n| - | - | - |\n| `1.0.0` | 🟡 | 1.1, 1.2, 1.3 |\n')
  const flow = flowText(settings, [
    row(1, 'tasks', 'home', '1.1, 1.2', '—', '—', 2, '—', 'C2', '⬜'),
    row(2, 'tasks', 'home', '1.3', '1', '—', 1, '—', 'C2', '⬜')
  ])
  write('plan/flows/flow-1-waves.md', flow.replace('flow-1-waves.log.md', 'flow-1-waves.log.md'))
  write(
    'plan/flows/flow-1-waves.log.md',
    '# Flow 1 — Waves — log\n\n## Entries\n\n### 2026-12-26 10:00 — running\n- **Orchestrator:** s1\n'
  )
  planSummary({ root, profile })
  return { root, profile }
}
const git = () => ''
const call = (words, scratch, flags = {}) =>
  flowCommand({ words, flags, root: scratch.root, profile: scratch.profile, git })
const fileOf = (scratch) => readFileSync(join(scratch.root, 'plan/flows/flow-1-waves.md'), 'utf8')

test('plan summary writes the map of a flow that runs by waves, and leaves a flow that runs by steps as it is', () => {
  const waves = project()
  assert.match(
    fileOf(waves),
    /<!-- flow-waves:start -->[\s\S]*\| 1 \| 1\.1 \| 1 \| — \| sync \|[\s\S]*\| 2 \| 1\.3 \| 2 \| 1\.1, step 1 \| hooks \|/
  )
  const steps = project('{ "mode": "seamless" }')
  assert.equal(fileOf(steps).includes('flow-waves'), false)
  const before = fileOf(steps)
  planSummary({ root: steps.root, profile: steps.profile })
  assert.equal(fileOf(steps), before)
})

test('the check refuses a stale map and a missing one, and plan summary mends them', () => {
  const scratch = project()
  const check = () =>
    planSummary({ root: scratch.root, profile: scratch.profile, check: true })
      .problems.filter((problem) => problem.includes('flow-1-waves.md'))
      .join('\n')
  assert.equal(check(), '')
  const path = join(scratch.root, 'plan/flows/flow-1-waves.md')
  writeFileSync(path, fileOf(scratch).replace('| 1 | 1.1 | 1 | — | sync |', '| 1 | 1.1 | 1 | — | other |'))
  assert.match(
    check(),
    /flow-1-waves\.md: the map of waves disagrees with the steps and the tasks; run `harness plan summary`/
  )
  planSummary({ root: scratch.root, profile: scratch.profile })
  assert.equal(check(), '')
  const bare = project('{ "mode": "seamless" }')
  writeFileSync(
    join(bare.root, 'plan/flows/flow-1-waves.md'),
    fileOf(bare).replace('"mode": "seamless"', '"mode": "seamless", "run": "waves"')
  )
  assert.match(
    planSummary({ root: bare.root, profile: bare.profile, check: true })
      .problems.filter((problem) => problem.includes('flow-1-waves'))
      .join(),
    /the map of waves is missing/
  )
})

test('flow waves prints the mode, the units that run, start and wait, and the hints', () => {
  const scratch = project()
  const out = call(['waves', '1'], scratch).lines.join('\n')
  assert.match(out, /Run: by waves, strict, 3 workers \(the settings\)/)
  assert.match(out, /Can start now \(2\)/)
  assert.match(out, /Not ready: 1\.3 \(needs 1\.1, step 1\)/)
  assert.match(out, /Hint: the text of 1\.3 mentions 1\.2, which its Needs leave out; a hint, not a refusal\./)
  assert.match(out, /The map of waves in the flow file agrees with its scope\./)
  assert.match(call(['waves', '1'], scratch, { rolling: true }).lines.join('\n'), /Run: by waves, rolling/)
  const steps = call(['waves', '1'], project('{ "mode": "seamless" }')).lines.join('\n')
  assert.match(steps, /Run: by steps/)
  assert.match(steps, /It runs by steps; the lists below say what it would do by waves\./)
  assert.match(steps, /The flow file has no map of waves \(the flow runs by steps and asked for none\)\./)
})

test('flow waves counts how many of the ready units fit with the flags of the gate', () => {
  const scratch = project('{ "mode": "seamless", "run": "waves", "usage": { "subscription": "pro" } }')
  const out = call(['waves', '1'], scratch, {
    'five-hour': '10%@2099-01-01 00:00',
    weekly: '10%@2099-01-01 00:00'
  }).lines.join('\n')
  assert.match(out, /Of the 2 unit\(s\) that can start now \(1\.1, 1\.2\), 2 fit/)
  assert.match(
    call(['waves', '1'], scratch, { 'five-hour': '99%@2099-01-01 00:00', weekly: '99%@2099-01-01 00:00' }).lines.join(
      '\n'
    ),
    /, 0 fit,/
  )
})

test('--switch and --rolling change the settings block and nothing else', () => {
  const scratch = project('{ "mode": "seamless", "run": "waves" }')
  const before = fileOf(scratch)
  const switched = call(['waves', '1'], scratch, { switch: 'steps' })
  assert.equal(switched.code, 0)
  assert.match(
    switched.lines[0],
    /Set run to "steps" in the settings block of plan\/flows\/flow-1-waves\.md; nothing else changed\./
  )
  assert.equal(fileOf(scratch), before.replace('"run": "waves"', '"run": "steps"'))
  const rolling = call(['waves', '1', 'on'], scratch, { rolling: true })
  assert.match(rolling.lines[0], /Set waves\.rolling to true/)
  assert.match(fileOf(scratch), /"waves": \{ "rolling": true \}/)
  assert.equal(
    fileOf(scratch)
      .replace(/"waves": \{ "rolling": true \}, /, '')
      .replace('"run": "steps"', '"run": "waves"'),
    before
  )
  call(['waves', '1', 'off'], scratch, { rolling: true, switch: 'waves' })
  assert.match(fileOf(scratch), /"rolling": false[\s\S]*"run": "waves"|"run": "waves"[\s\S]*"rolling": false/)
  assert.equal(call(['waves', '1'], scratch, { switch: 'sideways' }).code, 1)
  assert.equal(call(['waves', '1', 'maybe'], scratch, { rolling: true }).code, 1)
  assert.equal(call(['waves', '1', 'on'], scratch).code, 2)
})

test('flow check refuses a circle in the needs of a flow that runs by waves, and not of one that runs by steps', () => {
  const scratch = project()
  writeFileSync(join(scratch.root, 'plan/phases/phase-1-one/1.1.md'), task('1.1', '**Needs:** 1.3 · **Touches:** sync'))
  assert.match(
    call(['check'], scratch).lines.join('\n'),
    /the units 1\.1 → step 1 → 1\.3 → 1\.1 wait for each other|wait for each other \(a circle in their Needs\)/
  )
  const steps = project('{ "mode": "seamless" }')
  writeFileSync(join(steps.root, 'plan/phases/phase-1-one/1.1.md'), task('1.1', '**Needs:** 1.3 · **Touches:** sync'))
  assert.doesNotMatch(call(['check'], steps).lines.join('\n'), /circle/)
})
