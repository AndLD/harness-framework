// A flow step with more than one model (issue I-51): the Model cell, the estimate as a sum over the models, the model that the dispatch prints, the sample and
// the calibration that leave a mixed step out, and the check that refuses a cell the tools cannot read.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { usageFor as claudeCode } from '../../adapters/runtime/claude-code/usage.mjs'
import { flowProblems } from './flow-check.mjs'
import { calibrationReport, measuredSteps } from './flow-calibrate.mjs'
import { stepModel, splitModel } from './flow-executors.mjs'
import { MIXED, modelCell, modelProblems, modelShares, stepParts } from './flow-models.mjs'
import { estimateStep } from './flow-usage.mjs'
import { flowsTable, FLOWS_END, FLOWS_START, parseFlow } from './flows.mjs'
import { parseStep } from './flow-steps.mjs'

const profile = {
  plan: {
    complexity: {
      scale: { C1: 'a', C2: 'b', C3: 'c' },
      models: { C1: 'Sonnet 5.5 at medium effort', C2: 'Sonnet 5.5 at high effort', C3: 'Opus 5.5 at high effort' }
    }
  }
}
const usage = claudeCode()
const step = (fields) =>
  parseStep({
    '#': '1',
    kind: 'tasks',
    repo: 'home',
    scope: 'I-1, I-2, I-3',
    needs: '—',
    'stops for': '—',
    sp: '6',
    'est. usage': '—',
    model: 'by marker',
    state: '⬜',
    ...fields
  })
// Three issues: two of C2 (2 SP each), one of C3 (2 SP)
const facts = {
  phases: [],
  queue: {
    open: [
      { id: 'I-1', agent: 'C2', points: 2 },
      { id: 'I-2', agent: 'C2', points: 2 },
      { id: 'I-3', agent: 'C3', points: 2 }
    ],
    archived: []
  }
}
const withParts = (fields) => {
  const each = step(fields)
  each.parts = stepParts(each, facts)
  return each
}

test('a Model cell is a dash, a marker, a model, by marker, a list of markers, or one that the tools cannot read', () => {
  const kind = (cell) => modelCell(cell, profile).kind
  assert.deepEqual(
    ['—', '', 'C2', 'Opus 5.5 at high effort', 'by marker', 'By Markers', 'C2, C3', 'C2 / C3'].map(kind),
    ['none', 'none', 'marker', 'text', 'by-marker', 'by-marker', 'markers', 'markers']
  )
  const prose = modelCell('Sonnet 5.5, Opus 5.5 for the C3 tasks', profile)
  assert.equal(prose.kind, 'unreadable')
  assert.deepEqual(prose.named, ['C1', 'C2', 'C3'], 'it names Sonnet and Opus, and the marker C3')
  assert.equal(modelCell('Sonnet 5.5 then Opus 5.5', profile).kind, 'unreadable')
})

test('a step of C2 tasks, one of C3 tasks and a mixed one get three different estimates', () => {
  const estimate = (fields) => estimateStep({ step: withParts(fields), profile, usage, subscription: 'pro' })
  const c2 = estimate({ model: 'C2', scope: 'I-1, I-2', sp: '4' })
  const c3 = estimate({ model: 'C3', scope: 'I-3', sp: '2' })
  const mixed = estimate({})
  for (const each of [c2, c3, mixed]) assert.equal(each.known, true)
  assert.deepEqual([c2.model, c3.model, mixed.model], ['sonnet', 'opus', 'sonnet + opus'])
  // the mixed step is the sum of its parts: 4 SP of Sonnet and 2 SP of Opus
  assert.equal(mixed.fiveHour, Math.round((c2.fiveHour + c3.fiveHour) * 10) / 10)
  assert.equal(mixed.weekly, Math.round((c2.weekly + c3.weekly) * 10) / 10)
  assert.equal(new Set([c2.fiveHour, c3.fiveHour, mixed.fiveHour]).size, 3)
  const alone = estimateStep({ step: step({ model: 'C2' }), profile, usage, subscription: 'pro' })
  assert.notEqual(mixed.fiveHour, alone.fiveHour, 'not the first model for all of it')
})

test('the shares of a mixed step follow the sizes of its ids and add up to its SP', () => {
  const shares = modelShares(withParts({}), profile)
  assert.deepEqual(
    shares.map(({ marker, sp }) => [marker, sp]),
    [
      ['C2', 4],
      ['C3', 2]
    ]
  )
  assert.equal(modelShares(step({ model: 'C2' }), profile), null)
})

test('the model of a mixed step is the dearest of its models, and every model it prints is a real one', () => {
  const mixed = stepModel(withParts({}), profile)
  assert.deepEqual([mixed.text, mixed.marker, mixed.mixed], ['Opus 5.5 at high effort', 'C3', true])
  assert.equal(splitModel(mixed.text).model, 'Opus 5.5')
  // until the cell is corrected the dearest model that it names
  const prose = stepModel(step({ model: 'Sonnet 5.5, Opus 5.5 for the C3 tasks' }), profile)
  assert.equal(prose.text, 'Opus 5.5 at high effort')
  assert.doesNotMatch(prose.text, /for the/)
  assert.equal(stepModel(step({ model: 'by marker' }), profile).text, null, 'ids not read: the orchestrator chooses')
})

const measured = (model, five) => {
  const common = { v: 1, flow: 1, step: '1', kind: 'tasks', sp: 5, model, subscription: 'pro' }
  return [
    {
      ...common,
      at: '2026-11-05T08:00:00Z',
      event: 'step-start',
      fiveHour: { percent: five[0], resetsAt: '2026-11-05T23:00:00Z' }
    },
    {
      ...common,
      at: '2026-11-05T08:30:00Z',
      event: 'step-end',
      fiveHour: { percent: five[1], resetsAt: '2026-11-05T23:00:00Z' }
    }
  ]
}

test('a mixed step is not counted as a single model by the calibration, and the report says so', () => {
  const samples = [...measured('Sonnet 5.5 at high effort', [0, 10]), ...measured(MIXED, [10, 40])]
  const steps = measuredSteps(samples).steps
  assert.deepEqual(
    steps.map((each) => each.model),
    ['sonnet', MIXED]
  )
  const { lines, proposals } = calibrationReport({
    samples,
    problems: [],
    usage,
    runtime: 'claude-code',
    file: 'usage.jsonl',
    min: 1
  })
  assert.match(lines.join('\n'), /1 of mixed models, left out of every group/)
  assert.ok(proposals.every((row) => row.model !== MIXED))
  assert.doesNotMatch(lines.join('\n'), /mixed ·/)
})

test('the check refuses a cell it cannot read, a by-marker cell with no marker to take, and a list that an id does not belong to', () => {
  const problems = (fields, parts) => modelProblems(step(fields), profile, parts ?? stepParts(step(fields), facts))
  assert.deepEqual(problems({}), [])
  assert.deepEqual(problems({ model: 'C2, C3' }), [])
  assert.match(
    problems({ model: 'Sonnet 5.5, Opus 5.5 for the C3 tasks' }).join('\n'),
    /names more than one model in a form the tools cannot read/
  )
  assert.match(
    problems({ model: 'C2, C3', scope: 'I-1' }, [{ id: 'I-1', marker: 'C1', sp: 2 }]).join('\n'),
    /I-1 has the marker C1, which the list does not hold/
  )
  assert.match(problems({}, [{ id: 'I-9', marker: null, sp: 1 }]).join('\n'), /I-9 has no complexity marker/)
  assert.match(
    problems({ kind: 'cut', model: 'by marker', scope: '`1.0.0`' }, []).join('\n'),
    /builds nothing by marker/
  )
  assert.deepEqual(problems({ model: 'C2' }), [])
})

test('flow check reports the cell of a step of a flow file', () => {
  const rows = [
    ['1', 'tasks', 'home', 'I-1, I-3', '—', '—', '4', '—', 'Sonnet 5.5, Opus 5.5 for the C3 tasks', '⬜'],
    ['2', 'tasks', 'home', 'I-1, I-3', '—', '—', '4', '—', 'by marker', '⬜']
  ]
  const text = `[← Flows](./README.md)\n\n# Flow 1 — Ship\n\n**Releases:** \`1.0.0\` · **Needs:** — · **Log:** [\`log\`](./flow-1-ship.log.md)\n\n## Settings\n\n\`\`\`json\n{ "mode": "seamless" }\n\`\`\`\n\n## Steps\n\n| # | Kind | Repo | Scope | Needs | Stops for | SP | Est. usage | Model | State |\n| - | ---- | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |\n${rows.map((row) => `| ${row.join(' | ')} |`).join('\n')}\n`
  const flows = [parseFlow('flow-1-ship.md', text)]
  const readme = `# Flows\n${FLOWS_START}\n${flowsTable(flows)}\n${FLOWS_END}\n`
  const logs = {
    'flow-1-ship.md':
      '# Flow 1 — Ship — log\n\n```markdown\n### YYYY-MM-DD HH:MM — step <#> started\n```\n\n## Entries\n\n'
  }
  const known = {
    releaseNames: ['1.0.0'],
    knownIds: new Set(['I-1', 'I-3']),
    phaseNumbers: new Set(),
    ...facts,
    profile
  }
  const found = flowProblems({ dir: 'flows', readme, flows }, known, logs).filter((problem) =>
    /Model cell/.test(problem)
  )
  assert.equal(found.length, 1)
  assert.match(found[0], /\(it names Sonnet 5\.5 and Opus 5\.5\)/)
  assert.match(found[0], /step 1: the Model cell "Sonnet 5.5, Opus 5.5 for the C3 tasks" names more than one model/)
})
