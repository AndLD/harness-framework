// The waves of a flow (task 7.2; the procedure `run-flow`, "Waves"): the settings of how a flow runs, its units (a task or an issue of a `tasks` step, or a whole step),
// what each needs, what keeps two apart, when a unit runs, waits or is done, and which units may start now. Pure functions on a flow, on the `facts` of the plan
// (`gatherFacts`) and on the text of the flow's log, so that `harness flow status`, `next`, `gate` and `dispatch` read the units one way, and the generated map of the
// waves and its command (task 7.4) read them from here.
import { entryBody, entryField, logHeadings } from './flow-check.mjs'
import { flowTruth, idState, logEntries, stepIds } from './flow-status.mjs'
import { RUN_FIELD } from './flow-waves-settings.mjs'

export { pinProblems, RUN_FIELD, RUN_MODES, runFlagProblems, wavesSettingsProblems } from './flow-waves-settings.mjs'

/** The defaults of a flow's waves (the procedure `run-flow`): strict waves, three workers. */
export const WAVES_DEFAULTS = Object.freeze({ run: 'steps', rolling: false, workers: 3 })
/** The kinds of step that run alone and that no later unit overtakes: a cut takes what the integration branch holds, and a decision may change what follows. */
export const HARD_KINDS = Object.freeze(['cut', 'consumer-take', 'decision'])
const OWNER = 'waits for the owner'
const DONE_MARK = '✅'
const PLAN_ID = /\b(?:\d+\.\d+[a-z]?|[IB]-\d+)\b/g

/**
 * The fields of the newest "running" entry of a log: `{ run, rolling, workers }`, each undefined where the entry (or a log written before waves) does not say
 * (the flow-log template: `**Run:** by steps | by waves, strict | by waves, rolling`, `**Workers:** <the limit>`).
 */
export function runningEntryOf(logText) {
  const text = logText ?? ''
  const heading = logHeadings(text).findLast((line) => /^### \S+ \S+ — running\s*$/.test(line))
  if (!heading) return {}
  const body = entryBody(text, heading)
  const run = entryField(body, 'Run')
  const workers = Number(entryField(body, 'Workers')?.match(/\d+/)?.[0])
  return {
    run:
      run === null
        ? undefined
        : run.startsWith('by waves')
          ? 'waves'
          : run.startsWith('by steps')
            ? 'steps'
            : undefined,
    rolling: run === null || !run.startsWith('by waves') ? undefined : /rolling/.test(run),
    workers: Number.isInteger(workers) && workers >= 1 ? workers : undefined
  }
}

/**
 * How a flow runs now: `{ run, rolling, workers, pins, maxLoad, source }`. The owner's word of this run (`flags.run`, `flags.rolling`, `flags.workers`) wins; then
 * the newest "running" entry of the log, which records the mode, the rolling and the limit of the run (the orchestrator logs it before it reads any state: a
 * "Continue" keeps it); then the flow's own settings, then the profile's `flows.run` and `flows.waves` (every key but `pins`), then the defaults.
 */
export function wavesSettings({ flow, profile, flags = {}, logText = '' }) {
  const own = flow.settings ?? {}
  const project = profile?.flows ?? {}
  const logged = runningEntryOf(logText)
  const first = (...values) => values.find((value) => value !== undefined && value !== null)
  const workersFlag = flags.workers === undefined ? undefined : Number(flags.workers)
  const rollingFlag = flags.rolling ? true : flags.strict ? false : undefined
  const run = first(flags.run, logged.run, own.run, project.run, WAVES_DEFAULTS.run)
  // What the settings alone say, for the note when the newest "running" entry (which wins over them) says otherwise (I-59)
  const said = {
    run: first(own.run, project.run, WAVES_DEFAULTS.run),
    rolling: first(own.waves?.rolling, project.waves?.rolling, WAVES_DEFAULTS.rolling),
    workers: first(own.waves?.workers, project.waves?.workers, WAVES_DEFAULTS.workers)
  }
  const differs = ['run', 'rolling', 'workers'].filter((key) => logged[key] !== undefined && logged[key] !== said[key])
  return {
    differs: differs.map((key) => ({ key, settings: said[key], entry: logged[key] })),
    run,
    rolling: first(rollingFlag, logged.rolling, own.waves?.rolling, project.waves?.rolling, WAVES_DEFAULTS.rolling),
    workers: first(workersFlag, logged.workers, own.waves?.workers, project.waves?.workers, WAVES_DEFAULTS.workers),
    pins: own.waves?.pins ?? {},
    maxLoad: first(own.waves?.maxLoad, project.waves?.maxLoad),
    source:
      flags.run !== undefined
        ? 'the owner’s word'
        : logged.run !== undefined
          ? 'the "running" entry of the log'
          : 'the settings'
  }
}

/** The line of the field `Run:` of a "running" entry for these settings. */
export const runField = (settings) =>
  settings.run === 'waves' ? (settings.rolling ? RUN_FIELD.rolling : RUN_FIELD.strict) : RUN_FIELD.steps

// ---- The log: what each unit's entries say ----

/**
 * What the log says of units: the ones left open (a "started" entry with no "ended" entry of the same step and unit after it), and the ones that wait for the
 * owner (the newest decision entry that names the unit reads "waits for the owner"; a later one with another choice ends the wait).
 * @returns {{ open: Set<string>, started: Set<string>, waiting: Set<string> }} the keys are `<step>/<unit or ''>`; `started` holds every unit with a "started" entry
 */
export function logUnits(entries) {
  const open = new Set()
  const started = new Set()
  for (const entry of entries) {
    if (entry.kind === 'started') {
      open.add(unitKey(entry.step, entry.unit))
      started.add(unitKey(entry.step, entry.unit))
    } else if (entry.kind === 'ended') open.delete(unitKey(entry.step, entry.unit))
  }
  const newest = new Map()
  for (const entry of entries) {
    if (entry.kind === 'decision' && entry.unit) newest.set(entry.unit, entry.choice ?? '')
  }
  const waiting = new Set(
    [...newest].filter(([, choice]) => choice.trim().toLowerCase().startsWith(OWNER)).map(([unit]) => unit)
  )
  return { open, started, waiting }
}

/** The key of a unit in the sets of `logUnits`: its step and its id (empty for a step run as a whole). */
export const unitKey = (step, unit) => `${step}/${unit ?? ''}`

// ---- The units ----

const planIds = (text) => text?.match(PLAN_ID) ?? []

/** The areas a unit changes, lower-cased, from the `Touches:` of its task or issue; null when it states none. A unit that is a whole step states none. */
const touchesOf = (id, facts) => (id ? (facts.touches?.get(id) ?? null) : null)

/**
 * The units of a flow, in the order of its table: `{ key, id, step, stepId, kind, hard, touches, needs, stepNeeds, pin }`. A task or an issue of a `tasks` step is a
 * unit (`id`), unless the step has a "Stops for" (then the step is one unit); any other step is one unit (`id` null), and `key` is `step <#>`. `needs` are the ids the
 * task needs (its `Needs`), `stepNeeds` the steps its step needs. `hard` marks a unit that runs alone and that no later unit overtakes. `step` is the row of the flow.
 */
export function unitsOf(flow, facts, pins = flow.settings?.waves?.pins ?? {}) {
  return flow.steps.flatMap((step) => {
    const common = {
      step,
      stepId: step.id,
      kind: step.kind,
      hard: HARD_KINDS.includes(step.kind),
      stepNeeds: step.needs
    }
    const stepPin = pins[`step ${step.id}`]
    if (step.kind !== 'tasks' || step.stopsFor)
      return [{ ...common, key: `step ${step.id}`, id: null, touches: null, needs: [], pin: stepPin ?? null }]
    const ids = stepIds(step, facts)
    // A task or an issue that the scope names but the plan does not know is still a unit: the check refuses it, and it can never be done
    return ids.map((id) => ({
      ...common,
      key: id,
      id,
      touches: touchesOf(id, facts),
      needs: [...new Set(planIds(facts.needs?.get(id)))],
      pin: pins[id] ?? stepPin ?? null
    }))
  })
}

const unitDone = (unit, facts, truth) =>
  unit.id ? idState(unit.id, facts).done : truth?.steps.find((each) => each.id === unit.stepId)?.state === DONE_MARK

/** The branch ids of the repository (`gatherFacts`): a unit whose branch is pushed has started. */
const hasBranch = (id, facts) => facts.branches?.has(id) ?? false

/**
 * The state of each unit, by the repository and the log: `done` (its task is ✅ and merged, or its step is ✅); `waiting` (the newest decision entry that names it
 * reads "waits for the owner", and it is not done); `running` (not done, and started: a branch is pushed, the task is 🟡, or the log has a "started" entry that no
 * "ended" entry follows; a step run as a whole by its truth or its log); `ready` (every need is done); `pending` (a need is not done).
 * @param {{ units: object[], facts: object, truth?: object, entries?: object[] }} input `truth` is the `flowTruth` of the flow (the state of the steps run as a whole)
 * @returns {object[]} the units, each with `state` and, for a pending one, `blockedBy` (the ids and steps it waits for)
 */
export function unitStates({ units, facts, truth = null, entries = [] }) {
  const log = logUnits(entries)
  const doneIds = new Set(units.filter((unit) => unitDone(unit, facts, truth)).map((unit) => unit.key))
  const stepDone = (stepId) => units.filter((unit) => unit.stepId === stepId).every((unit) => doneIds.has(unit.key))
  return units.map((unit) => {
    const done = doneIds.has(unit.key)
    const held = !unit.id && ['⏸', '⛔'].includes(truth?.steps.find((each) => each.id === unit.stepId)?.state)
    const waits =
      held || (unit.id ? log.waiting.has(unit.id) : log.waiting.has(unit.key) || log.waiting.has(unit.stepId))
    const loggedOpen = log.open.has(unitKey(unit.stepId, unit.id))
    const stepRuns = !unit.id && truth?.steps.find((each) => each.id === unit.stepId)?.state === '🟡'
    const started = unit.id
      ? idState(unit.id, facts).mark === '🟡' || hasBranch(unit.id, facts) || loggedOpen
      : stepRuns || loggedOpen
    const blockedBy = [
      ...unit.needs.filter((need) => !idState(need, facts).done),
      ...unit.stepNeeds.filter((need) => !stepDone(need)).map((need) => `step ${need}`)
    ]
    const state = done ? 'done' : waits ? 'waiting' : started ? 'running' : blockedBy.length ? 'pending' : 'ready'
    return { ...unit, state, blockedBy: state === 'pending' ? blockedBy : [] }
  })
}

// ---- The map of waves ----

/**
 * The wave of each unit (a Map from its key): the one after the latest wave of what it needs, moved later by its pin; a hard unit is a wave of its own, after every
 * unit before it in the table, and no unit after it is in a wave before it ends. Built from the scope of the flow, not from its state, so it changes only when the
 * scope does.
 */
export function waveMap(units) {
  const byKey = new Map(units.map((unit) => [unit.key, unit]))
  const unitsOfStep = (stepId) => units.filter((unit) => unit.stepId === stepId)
  const memo = new Map()
  const visiting = new Set()
  const index = new Map(units.map((unit, at) => [unit.key, at]))
  const waveOf = (unit) => {
    if (memo.has(unit.key)) return memo.get(unit.key)
    if (visiting.has(unit.key)) return 1
    visiting.add(unit.key)
    const needed = [
      ...unit.needs.map((id) => byKey.get(id)).filter(Boolean),
      ...unit.stepNeeds.flatMap((stepId) => unitsOfStep(stepId))
    ]
    const before = units.slice(0, index.get(unit.key))
    const floor = 1 + Math.max(0, ...before.filter((each) => each.hard).map(waveOf))
    let wave = Math.max(1, floor, unit.pin ?? 1, ...needed.map((each) => 1 + waveOf(each)))
    if (unit.hard) wave = Math.max(wave, 1 + Math.max(0, ...before.map(waveOf)))
    visiting.delete(unit.key)
    memo.set(unit.key, wave)
    return wave
  }
  for (const unit of units) waveOf(unit)
  return memo
}

// ---- What may start now ----

const share = (a, b) => (a.touches ?? []).find((area) => (b.touches ?? []).includes(area))

/**
 * Which units may start now, and why each other ready unit waits. `units` carry their `state` (`unitStates`); `settings` are those of `wavesSettings`. A unit starts
 * when it is ready, a worker is free (`workers` less the units that run and the ones chosen before it), no running or chosen unit shares an area with it, it and
 * they state an area (else it runs alone), no hard unit before it is unfinished (a hard unit starts when nothing runs and every unit before it is done or waits for
 * the owner), and, with strict waves, its wave is the one that is open: the lowest wave that still holds a unit that is neither done nor waiting for the owner.
 * @returns {{ start: object[], wait: { unit: object, reasons: string[] }[], pending: object[], running: object[], waiting: object[], done: object[], waves: Map<string, number>, open: number | null }}
 */
export function startable({ units, settings }) {
  const waves = waveMap(units)
  const running = units.filter((unit) => unit.state === 'running')
  const open = Math.min(
    Infinity,
    ...units.filter((unit) => !['done', 'waiting'].includes(unit.state)).map((unit) => waves.get(unit.key))
  )
  const chosen = []
  const wait = []
  const slots = () => settings.workers - running.length - chosen.length
  const taken = () => [...running, ...chosen]
  for (const unit of units.filter((each) => each.state === 'ready')) {
    const reasons = []
    const at = units.indexOf(unit)
    const barrier = units.slice(0, at).find((each) => each.hard && each.state !== 'done')
    if (barrier)
      reasons.push(`${barrier.key} (a ${barrier.kind} step) runs alone and no unit after it starts before it is done`)
    if (unit.hard) {
      const busy = taken()
      if (busy.length)
        reasons.push(
          `it runs alone: ${busy.map((each) => each.key).join(', ')} ${busy.length > 1 ? 'run' : 'runs'} first`
        )
      const earlier = units.slice(0, at).filter((each) => !['done', 'waiting'].includes(each.state))
      if (earlier.length) reasons.push(`it comes after ${earlier.map((each) => each.key).join(', ')}, not done yet`)
    } else {
      const alone = taken().find((each) => each.hard || !each.touches)
      if (alone)
        reasons.push(`${alone.key} ${alone.hard ? 'runs alone' : 'states no area (Touches:), so it runs alone'}`)
      if (!unit.touches && taken().length)
        reasons.push(
          `it states no area (Touches:), so it runs alone: ${taken()
            .map((each) => each.key)
            .join(', ')} run first`
        )
      for (const other of taken()) {
        const area = share(unit, other)
        if (area)
          reasons.push(
            `it shares the area "${area}" with ${other.key}, which ${other.state === 'running' ? 'runs' : 'starts now'}`
          )
      }
    }
    if (slots() <= 0) reasons.push(`the limit of ${settings.workers} workers is reached`)
    if (!settings.rolling && waves.get(unit.key) > open)
      reasons.push(`wave ${waves.get(unit.key)} starts when wave ${open} is done (strict waves)`)
    if (reasons.length) wait.push({ unit, reasons })
    else chosen.push(unit)
  }
  const by = (state) => units.filter((unit) => unit.state === state)
  return {
    start: chosen,
    wait,
    pending: by('pending'),
    running,
    waiting: by('waiting'),
    done: by('done'),
    waves,
    open: Number.isFinite(open) ? open : null
  }
}

/**
 * The state of a step from its units, by waves: 🟡 while a unit of it runs, ⏸ when nothing of it runs and a unit of it waits for the owner, ✅ when every unit is
 * done, else null (the repository's own reading stands). A step is never ✅ before its last unit is.
 */
export function stepStateByUnits(stepId, states) {
  const own = states.filter((unit) => unit.stepId === stepId)
  if (!own.length) return null
  if (own.every((unit) => unit.state === 'done')) return DONE_MARK
  if (own.some((unit) => unit.state === 'running')) return '🟡'
  if (own.some((unit) => unit.state === 'waiting')) return '⏸'
  return null
}

// ---- A unit as a step of its own ----

/**
 * The step of a flow narrowed to one unit: the unit's id as its scope and ids, its size and the model of its marker (the estimate, the model of a worker and the
 * prompt read it as a step of one task), the rest as the step's. A unit that is a whole step is the step itself.
 */
export function narrowStep(step, unitId, facts) {
  if (!unitId) return step
  const marker = facts.agents?.get(unitId) ?? null
  return {
    ...step,
    scope: unitId,
    ids: [unitId],
    versions: [],
    phases: [],
    sp: facts.points?.get(unitId) ?? 0,
    model: marker ?? step.model,
    parts: undefined,
    unit: unitId
  }
}

/** The units of a step by their ids: the ids a `tasks` step builds, or null when the step is one unit. */
export function unitIdsOf(step, facts) {
  return step.kind === 'tasks' && !step.stopsFor ? stepIds(step, facts) : null
}

// ---- The whole reading ----

/** The "started" entries of a log that no "ended" entry of the same step and unit follows, oldest first. */
export const openLogEntries = (entries) => {
  const open = new Map()
  for (const entry of entries) {
    if (entry.kind === 'started') open.set(unitKey(entry.step, entry.unit), entry)
    else if (entry.kind === 'ended') open.delete(unitKey(entry.step, entry.unit))
  }
  return [...open.values()]
}

/**
 * Everything the commands read of a flow that runs by waves, in one place: `{ entries, truth, units, plan }`. `truth` is `flowTruth` with the steps read by their
 * units; `units` each carry their `state`; `plan` is `startable` (what starts now, what waits and why, what runs). `facts` are those of `gatherFacts`, `logText` the
 * flow's log and `settings` those of `wavesSettings`.
 */
export function wavesView({ flow, facts, logText, settings }) {
  const entries = logEntries(logText)
  const started = new Set(entries.filter((entry) => entry.kind === 'started' && entry.unit).map((entry) => entry.unit))
  const first = flowTruth(flow, facts, entries, { started })
  const units = unitStates({ units: unitsOf(flow, facts, settings.pins), facts, truth: first, entries })
  const stepStates = new Map(
    flow.steps.map((step) => [step.id, stepStateByUnits(step.id, units)]).filter(([, state]) => state)
  )
  const settled = new Set(
    units.filter((unit) => ['done', 'waiting'].includes(unit.state)).map((unit) => unitKey(unit.stepId, unit.id))
  )
  const openUnits = openLogEntries(entries).filter((entry) => !settled.has(unitKey(entry.step, entry.unit)))
  const truth = flowTruth(flow, facts, entries, { started, stepStates, openUnits })
  return { entries, truth, units, plan: startable({ units, settings }) }
}

// ---- The map, and what is wrong with the needs ----

/**
 * The circles in the needs of a flow's units: each as the keys of the units that wait for each other, one per circle found. A unit needs the units of its own
 * `Needs` that the flow holds, and every unit of the steps its step needs. The map of waves cannot place a circle, so the check refuses one.
 */
export function needsCircles(units) {
  const byKey = new Map(units.map((unit) => [unit.key, unit]))
  const needed = (unit) => [
    ...unit.needs.map((id) => byKey.get(id)).filter(Boolean),
    ...unit.stepNeeds.flatMap((stepId) => units.filter((each) => each.stepId === stepId))
  ]
  const circles = []
  const done = new Set()
  const walk = (unit, path) => {
    if (path.includes(unit.key)) {
      const circle = path.slice(path.indexOf(unit.key))
      if (!circles.some((each) => each.length === circle.length && circle.every((key) => each.includes(key))))
        circles.push(circle)
      return
    }
    if (done.has(unit.key)) return
    for (const next of needed(unit)) walk(next, [...path, unit.key])
    done.add(unit.key)
  }
  for (const unit of units) walk(unit, [])
  // a circle that runs through another one adds nothing: the shorter one is what to mend
  return circles.filter(
    (circle) => !circles.some((other) => other.length < circle.length && other.every((key) => circle.includes(key)))
  )
}

/** The ids a text mentions: tasks (`7.1`) and issues (`I-51`), each once. */
export const idsIn = (text) => [...new Set(planIds(text))]

/**
 * What the map and the command `harness flow waves` name as hints, never as a refusal: the units that state no area, the `Needs` of a step that are wider than
 * those of its tasks (the unit's own `Needs` name some of the units of a step its step needs, not all), and an id that a unit's text mentions but its `Needs`
 * leaves out. `textOf(id)` is the text of the task or issue file, or null.
 * @returns {{ noArea: string[], wider: { unit: string, step: string, named: string[], all: string[] }[], mentioned: { unit: string, ids: string[] }[] }}
 */
export function waveHints(units, textOf = () => null) {
  const own = units.filter((unit) => unit.id)
  const ids = new Set(own.map((unit) => unit.id))
  const wider = own.flatMap((unit) =>
    unit.stepNeeds.flatMap((stepId) => {
      const all = own.filter((each) => each.stepId === stepId).map((each) => each.id)
      const named = unit.needs.filter((id) => all.includes(id))
      return named.length && named.length < all.length ? [{ unit: unit.key, step: stepId, named, all }] : []
    })
  )
  const mentioned = own.flatMap((unit) => {
    const text = textOf(unit.id)
    if (!text) return []
    const left = idsIn(text).filter((id) => id !== unit.id && ids.has(id) && !unit.needs.includes(id))
    return left.length ? [{ unit: unit.key, ids: left }] : []
  })
  return { noArea: own.filter((unit) => !unit.touches).map((unit) => unit.key), wider, mentioned }
}
