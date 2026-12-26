// The waves of a flow (task 7.2): the settings and their precedence, the units of a flow and their needs, areas and states, the map of waves, what may start now
// and why each other ready unit waits, and the log's reading of units that run, wait or end.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { flowTruth, logEntries } from './flow-status.mjs'
import { parseFlow } from './flows.mjs'
import {
  narrowStep,
  openLogEntries,
  pinProblems,
  runFlagProblems,
  runningEntryOf,
  startable,
  stepStateByUnits,
  unitIdsOf,
  unitsOf,
  unitStates,
  waveMap,
  wavesSettings,
  wavesSettingsProblems,
  wavesView
} from './flow-waves.mjs'

const row = (...cells) => `| ${cells.join(' | ')} |`
const flow = (settings = '{}', rows = null) =>
  parseFlow(
    'flow-1-waves.md',
    `# Flow 1 — Waves

**Releases:** \`1.0.0\` · **Needs:** — · **Log:** [log](./flow-1-waves.log.md)

## Settings

\`\`\`json
${settings}
\`\`\`

## Steps

| # | Kind | Repo | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
${(
  rows ?? [
    row(1, 'tasks', 'home', '1.1, 1.2, 1.3', '—', '—', 6, '—', 'by marker', '⬜'),
    row(2, 'tasks', 'home', '2.1', '1', '—', 2, '—', 'C2', '⬜'),
    row(3, 'cut', 'home', '`1.0.0`', '2', '—', 1, '—', '—', '⬜'),
    row(4, 'tasks', 'home', '4.1, 4.2', '3', '—', 2, '—', 'C2', '⬜')
  ]
).join('\n')}
`
  )

const TASKS = {
  1.1: { agent: 'C2', points: 2, touches: ['sync'] },
  1.2: { agent: 'C2', points: 2, touches: ['sync', 'docs'] },
  1.3: { agent: 'C1', points: 2, touches: ['hooks'] },
  2.1: { agent: 'C2', points: 2, touches: ['hooks'], needs: '1.1' },
  4.1: { agent: 'C2', points: 1, touches: ['docs'] },
  4.2: { agent: 'C2', points: 1 }
}
const facts = ({ statuses = {}, merged = [], branches = [], tasks = TASKS } = {}) => ({
  statuses: new Map(Object.keys(tasks).map((id) => [id, statuses[id] ?? '⬜'])),
  titles: new Map(),
  merged: new Set(merged),
  tags: new Set(),
  branches: new Set(branches),
  needs: new Map(Object.entries(tasks).flatMap(([id, task]) => (task.needs ? [[id, task.needs]] : []))),
  touches: new Map(Object.entries(tasks).flatMap(([id, task]) => (task.touches ? [[id, task.touches]] : []))),
  points: new Map(Object.entries(tasks).map(([id, task]) => [id, task.points])),
  agents: new Map(Object.entries(tasks).map(([id, task]) => [id, task.agent])),
  releaseRows: [],
  phases: []
})
const SETTINGS = { run: 'waves', rolling: false, workers: 3, pins: {} }
const rolling = { ...SETTINGS, rolling: true }

const read = (state, settings = SETTINGS, logText = '', theFlow = flow()) =>
  wavesView({ flow: theFlow, facts: facts(state), logText, settings })
const stateOf = (view, key) => view.units.find((unit) => unit.key === key).state
const startsOf = (view) => view.plan.start.map((unit) => unit.key)
const reasonsOf = (view, key) => view.plan.wait.find((each) => each.unit.key === key)?.reasons ?? null

test('the settings of a run come from the owner, then the log, the flow, the profile, the defaults', () => {
  const profile = { flows: { run: 'waves', waves: { rolling: true, workers: 5, maxLoad: 2 } } }
  const own = flow('{ "run": "steps", "waves": { "workers": 2, "pins": { "1.3": 3 } } }')
  assert.deepEqual(wavesSettings({ flow: flow(), profile: {} }), {
    run: 'steps',
    rolling: false,
    workers: 3,
    pins: {},
    maxLoad: undefined,
    source: 'the settings',
    differs: []
  })
  const settings = wavesSettings({ flow: own, profile })
  assert.deepEqual([settings.run, settings.rolling, settings.workers, settings.maxLoad], ['steps', true, 2, 2])
  assert.deepEqual(settings.pins, { 1.3: 3 })
  const logText =
    '## Entries\n\n### 2026-12-26 10:00 — running\n- **Orchestrator:** s1 · **Run:** by waves, strict · **Workers:** 4\n'
  assert.deepEqual(runningEntryOf(logText), { run: 'waves', rolling: false, workers: 4 })
  const logged = wavesSettings({ flow: own, profile, logText })
  assert.deepEqual(
    [logged.run, logged.rolling, logged.workers, logged.source],
    ['waves', false, 4, 'the "running" entry of the log']
  )
  // The newest entry wins over the settings, and the settings block says otherwise: the difference is kept for the line that reads the mode (I-59)
  assert.deepEqual(logged.differs, [
    { key: 'run', settings: 'steps', entry: 'waves' },
    { key: 'rolling', settings: true, entry: false },
    { key: 'workers', settings: 2, entry: 4 }
  ])
  const word = wavesSettings({ flow: own, profile, logText, flags: { run: 'steps', workers: '1', rolling: true } })
  assert.deepEqual([word.run, word.rolling, word.workers, word.source], ['steps', true, 1, 'the owner’s word'])
  assert.deepEqual(runningEntryOf('## Entries\n\n### 2026-12-26 10:00 — running\n- **Orchestrator:** s1\n'), {
    run: undefined,
    rolling: undefined,
    workers: undefined
  })
})

test('a bad value of the settings is named, and a flow that sets none passes', () => {
  assert.deepEqual(wavesSettingsProblems({}), [])
  assert.deepEqual(
    wavesSettingsProblems({
      run: 'waves',
      waves: { rolling: true, workers: 2, pins: { 1.3: 2, 'step 4': 3 }, maxLoad: 1.5 }
    }),
    []
  )
  const bad = wavesSettingsProblems({
    run: 'sideways',
    waves: { rolling: 'yes', workers: 0, maxLoad: -1, pins: { oops: 1, 1.3: 0 }, extra: 1 }
  })
  assert.equal(bad.length, 7)
  assert.match(bad.join('\n'), /run "sideways"/)
  assert.match(bad.join('\n'), /waves has the key "extra"/)
  assert.match(bad.join('\n'), /pins names "oops"/)
  assert.match(wavesSettingsProblems({ waves: [] }).join(), /waves is not an object/)
  assert.deepEqual(runFlagProblems({ run: 'waves', workers: '2', rolling: true }), [])
  assert.equal(runFlagProblems({ run: 'x', workers: '0', rolling: true, strict: true }).length, 3)
})

test('a pin names a step of the flow or a task of the plan', () => {
  const pinned = flow('{ "waves": { "pins": { "step 9": 2, "9.9": 2, "1.3": 2 } } }')
  assert.deepEqual(pinProblems(pinned, new Set(['1.3'])), [
    'waves.pins names step 9, which the flow does not have',
    'waves.pins names 9.9, which is no task of the plan and no issue of the queue'
  ])
  assert.deepEqual(pinProblems(flow(), new Set()), [])
})

test('a unit is a task of a tasks step, or a whole step of any other kind or with a "Stops for"', () => {
  const units = unitsOf(flow(), facts())
  assert.deepEqual(
    units.map((unit) => unit.key),
    ['1.1', '1.2', '1.3', '2.1', 'step 3', '4.1', '4.2']
  )
  assert.deepEqual(units.find((unit) => unit.key === '2.1').needs, ['1.1'])
  assert.deepEqual(units.find((unit) => unit.key === '2.1').stepNeeds, ['1'])
  assert.equal(units.find((unit) => unit.key === 'step 3').hard, true)
  const stopping = flow('{}', [row(1, 'tasks', 'home', '1.1, 1.2', '—', 'D3', 4, '—', 'C2', '⬜')])
  assert.deepEqual(
    unitsOf(stopping, facts()).map((unit) => unit.key),
    ['step 1']
  )
  assert.equal(unitIdsOf(stopping.steps[0], facts()), null)
  assert.deepEqual(unitIdsOf(flow().steps[0], facts()), ['1.1', '1.2', '1.3'])
})

test('the map of waves follows the needs, the pins and the hard steps', () => {
  const waves = waveMap(unitsOf(flow(), facts()))
  assert.deepEqual(
    [...waves],
    [
      ['1.1', 1],
      ['1.2', 1],
      ['1.3', 1],
      ['2.1', 2],
      ['step 3', 3],
      ['4.1', 4],
      ['4.2', 4]
    ]
  )
  const pinned = waveMap(unitsOf(flow('{}'), facts(), { 1.3: 2, 'step 4': 6 }))
  assert.equal(pinned.get('1.3'), 2)
  assert.equal(pinned.get('2.1'), 3)
  assert.equal(pinned.get('4.1'), 6)
  // a hard unit is a wave of its own, after every unit before it
  const loose = flow('{}', [
    row(1, 'tasks', 'home', '1.1', '—', '—', 2, '—', 'C2', '⬜'),
    row(2, 'tasks', 'home', '1.2', '—', '—', 2, '—', 'C2', '⬜'),
    row(3, 'decision', 'home', 'what', '—', 'D3', 1, '—', '—', '⬜'),
    row(4, 'tasks', 'home', '1.3', '—', '—', 2, '—', 'C1', '⬜')
  ])
  assert.deepEqual(
    [...waveMap(unitsOf(loose, facts()))],
    [
      ['1.1', 1],
      ['1.2', 1],
      ['step 3', 2],
      ['1.3', 3]
    ]
  )
})

test('a unit is ready when its own needs and its step’s are done, and pending otherwise', () => {
  const view = read({})
  assert.deepEqual(
    ['1.1', '1.2', '1.3', '2.1', 'step 3'].map((key) => stateOf(view, key)),
    ['ready', 'ready', 'ready', 'pending', 'pending']
  )
  assert.deepEqual(view.units.find((unit) => unit.key === '2.1').blockedBy, ['1.1', 'step 1'])
  const done = read({ statuses: { 1.1: '✅', 1.2: '✅', 1.3: '✅' }, merged: ['1.1', '1.2', '1.3'] })
  assert.equal(stateOf(done, '2.1'), 'ready')
  assert.deepEqual(
    done.truth.steps.map((step) => step.state),
    ['✅', '⬜', '⬜', '⬜']
  )
})

test('a unit has started by its branch, its status or its log entry, and a merged Plan: line alone does not say so', () => {
  assert.equal(stateOf(read({ merged: ['1.1'] }), '1.1'), 'ready')
  assert.equal(stateOf(read({ branches: ['1.1'] }), '1.1'), 'running')
  assert.equal(stateOf(read({ statuses: { 1.2: '🟡' } }), '1.2'), 'running')
  const log = '## Entries\n\n### 2026-12-26 10:00 — step 1 started\n- **Unit:** 1.3 · **Executor:** session\n'
  const logged = read({}, SETTINGS, log)
  assert.equal(stateOf(logged, '1.3'), 'running')
  assert.equal(stateOf(logged, '1.1'), 'ready')
  const ended = `${log}\n### 2026-12-26 11:00 — step 1 ended: done\n- **Unit:** 1.3 · **Usage after:** x\n`
  assert.equal(stateOf(read({}, SETTINGS, ended), '1.3'), 'ready')
  assert.deepEqual(
    openLogEntries(logEntries(log)).map((entry) => [entry.step, entry.unit]),
    [['1', '1.3']]
  )
})

test('a unit waits for the owner when the newest decision entry that names it says so, until a later one gives a choice', () => {
  const asked =
    '## Entries\n\n### 2026-12-26 10:00 — decision D3: which way\n- **Unit:** 1.2 · **Choice:** waits for the owner\n'
  assert.equal(stateOf(read({}, SETTINGS, asked), '1.2'), 'waiting')
  const answered = `${asked}\n### 2026-12-26 12:00 — decision D3: which way\n- **Unit:** 1.2 · **Choice:** the first · **Decided by:** owner\n`
  assert.equal(stateOf(read({}, SETTINGS, answered), '1.2'), 'ready')
})

test('a step is 🟡 while a unit runs, ⏸ when nothing runs and one waits, ✅ when all are done', () => {
  const states = (list) => list.map(([stepId, state]) => ({ stepId, state }))
  assert.equal(
    stepStateByUnits(
      '1',
      states([
        ['1', 'running'],
        ['1', 'waiting']
      ])
    ),
    '🟡'
  )
  assert.equal(
    stepStateByUnits(
      '1',
      states([
        ['1', 'done'],
        ['1', 'waiting']
      ])
    ),
    '⏸'
  )
  assert.equal(
    stepStateByUnits(
      '1',
      states([
        ['1', 'done'],
        ['1', 'done']
      ])
    ),
    '✅'
  )
  assert.equal(
    stepStateByUnits(
      '1',
      states([
        ['1', 'done'],
        ['1', 'ready']
      ])
    ),
    null
  )
  assert.equal(stepStateByUnits('9', states([['1', 'done']])), null)
  const view = read(
    { branches: ['1.3'] },
    SETTINGS,
    '## Entries\n\n### 2026-12-26 10:00 — decision D3: q\n- **Unit:** 1.2 · **Choice:** waits for the owner\n'
  )
  assert.equal(view.truth.steps[0].state, '🟡')
  assert.match(view.truth.mismatches.join('\n'), /step 1: marked ⬜, the repository shows 🟡/)
})

test('units that share an area never start together; a unit without an area runs alone', () => {
  const view = read({})
  assert.deepEqual(startsOf(view), ['1.1', '1.3'])
  assert.match(reasonsOf(view, '1.2')[0], /shares the area "sync" with 1\.1, which starts now/)
  const second = read({ branches: ['1.1'] })
  assert.deepEqual(startsOf(second), ['1.3'])
  assert.match(reasonsOf(second, '1.2')[0], /shares the area "sync" with 1\.1, which runs/)
  const bare = read(
    { branches: ['1.3'] },
    SETTINGS,
    '',
    flow('{}', [row(1, 'tasks', 'home', '1.3, 4.1, 4.2', '—', '—', 3, '—', 'C2', '⬜')])
  )
  assert.deepEqual(startsOf(bare), ['4.1'])
  assert.match(reasonsOf(bare, '4.2').join(), /states no area \(Touches:\), so it runs alone: 1\.3, 4\.1 run first/)
  const alone = read({}, SETTINGS, '', flow('{}', [row(1, 'tasks', 'home', '4.2, 1.1', '—', '—', 3, '—', 'C2', '⬜')]))
  assert.deepEqual(startsOf(alone), ['4.2'])
  assert.match(reasonsOf(alone, '1.1').join(), /4\.2 states no area \(Touches:\), so it runs alone/)
})

test('the limit of workers holds, counting the units that run', () => {
  const settings = { ...SETTINGS, workers: 2 }
  const free = read(
    {},
    settings,
    '',
    flow('{}', [row(1, 'tasks', 'home', '1.1, 1.3, 4.1', '—', '—', 3, '—', 'C2', '⬜')])
  )
  assert.deepEqual(startsOf(free), ['1.1', '1.3'])
  assert.match(reasonsOf(free, '4.1').join(), /the limit of 2 workers is reached/)
  const busy = read(
    { branches: ['1.1'] },
    settings,
    '',
    flow('{}', [row(1, 'tasks', 'home', '1.1, 1.3, 4.1', '—', '—', 3, '—', 'C2', '⬜')])
  )
  assert.deepEqual(startsOf(busy), ['1.3'])
})

test('strict waves start a wave when the one before is done, rolling waves take a free worker’s next ready unit from any wave', () => {
  const loose = flow('{}', [
    row(1, 'tasks', 'home', '1.1', '—', '—', 2, '—', 'C2', '⬜'),
    row(2, 'tasks', 'home', '1.3', '1', '—', 2, '—', 'C1', '⬜'),
    row(3, 'tasks', 'home', '4.1', '—', '—', 1, '—', 'C2', '⬜')
  ])
  const pinned = { ...SETTINGS, pins: { 'step 3': 2 } }
  const strict = read({ branches: ['1.1'] }, pinned, '', loose)
  assert.deepEqual(startsOf(strict), [])
  assert.match(reasonsOf(strict, '4.1').join(), /wave 2 starts when wave 1 is done/)
  const free = read({ branches: ['1.1'] }, { ...pinned, rolling: true }, '', loose)
  assert.deepEqual(startsOf(free), ['4.1'])
  const next = read({ statuses: { 1.1: '✅' }, merged: ['1.1'] }, pinned, '', loose)
  assert.deepEqual(startsOf(next), ['1.3', '4.1'])
})

test('a cut, a consumer-take and a decision run alone, and no unit after one starts before it is done', () => {
  const done = { statuses: { 1.1: '✅', 1.2: '✅', 1.3: '✅', 2.1: '✅' }, merged: ['1.1', '1.2', '1.3', '2.1'] }
  const cut = read(done)
  assert.deepEqual(startsOf(cut), ['step 3'])
  assert.equal(stateOf(cut, '4.1'), 'pending')
  const busy = read({ ...done, branches: [] }, rolling)
  assert.equal(stateOf(busy, 'step 3'), 'ready')
  const running = read(
    { statuses: { ...done.statuses, 1.3: '🟡' }, merged: done.merged.filter((id) => id !== '1.3') },
    rolling
  )
  assert.deepEqual(startsOf(running), [])
  assert.deepEqual(
    running.plan.running.map((unit) => unit.key),
    ['1.3']
  )
  const behind = read(
    { ...done, statuses: { ...done.statuses } },
    rolling,
    '',
    flow('{}', [
      row(1, 'tasks', 'home', '1.1', '—', '—', 2, '—', 'C2', '⬜'),
      row(2, 'decision', 'home', 'q', '—', 'D3', 1, '—', '—', '⬜'),
      row(3, 'tasks', 'home', '4.1', '—', '—', 1, '—', 'C2', '⬜')
    ])
  )
  assert.deepEqual(startsOf(behind), ['step 2'])
  assert.match(
    reasonsOf(behind, '4.1').join(),
    /step 2 \(a decision step\) runs alone and no unit after it starts before it is done/
  )
})

test('a unit held for the owner holds up only what needs it, in strict waves too', () => {
  const asked =
    '## Entries\n\n### 2026-12-26 10:00 — decision D3: q\n- **Unit:** 1.1 · **Choice:** waits for the owner\n'
  const view = read({}, SETTINGS, asked)
  assert.deepEqual(startsOf(view), ['1.2', '1.3'])
  assert.deepEqual(
    view.plan.waiting.map((unit) => unit.key),
    ['1.1']
  )
  assert.equal(stateOf(view, '2.1'), 'pending')
})

test('a unit narrowed from a step is a step of one task: its size, its marker, its scope', () => {
  const whole = flow().steps[0]
  const narrow = narrowStep(whole, '1.3', facts())
  assert.deepEqual([narrow.scope, narrow.ids, narrow.sp, narrow.model, narrow.unit], ['1.3', ['1.3'], 2, 'C1', '1.3'])
  assert.equal(narrowStep(whole, null, facts()), whole)
})

test('a flow whose log has no unit reads as before: the open step, no unit entries', () => {
  const log =
    '## Entries\n\n### 2026-12-26 10:00 — running\n- **Orchestrator:** s1\n\n### 2026-12-26 10:01 — step 1 started\n'
  const truth = flowTruth(flow(), facts(), logEntries(log))
  assert.match(truth.mismatches.join('\n'), /the log has "step 1 started"/)
})
