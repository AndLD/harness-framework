// `harness flow status`, `next` (task 5.4): the state of each step of a flow recomputed from the repository, compared with the State column (which is only a
// cache) and with the newest entries of the flow's log, so that an orchestrator that stopped in the middle of a step resumes from the truth.
// `flowTruth` is a pure function on a flow and on `facts`; `gatherFacts` reads the facts of a repository through its seams (the Git command, the lock of a
// consuming repository), so a test replaces them.
import { execFileSync } from 'node:child_process'
import { ENTRY_HEADING, entryBody, entryField, logHeadings } from './flow-check.mjs'
import { phaseSequence } from './next-task.mjs'
import { tokensOf } from './releases.mjs'
import { readLock } from './lock.mjs'
import { compareVersions } from './versions.mjs'
import { HOME_REPO } from './flow-steps.mjs'

const DONE = '✅'
const RUNNING = '🟡'
const NOT_STARTED = '⬜'
const WAITING = ['⏸', '⛔']
const PLAN_LINE = /^Plan:[ \t]*(.+)$/gm

/** Whether `text` names `version` as a whole token: not as part of a longer version (`1.0.0-dev.1`, `1.0.01`, `1.0.0.1`) or of a longer number before it. */
export function namesVersion(text, version) {
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\d.])${escaped}(?!\\d|\\.\\d|-\\w)`).test(text)
}

/** The ids of the `Plan:` lines of the bodies of the squash commits on `ref`, or null when Git cannot say. */
export function mergedPlanIds(git, ref) {
  try {
    const bodies = git(['log', ref, '--format=%B'])
    return new Set(
      [...bodies.matchAll(PLAN_LINE)].flatMap((line) => line[1].match(/\b(?:\d+\.\d+[a-z]?|[IB]-\d+)\b/g) ?? [])
    )
  } catch {
    return null
  }
}

/**
 * What the units of a flow read of the plan, from its tasks and its issues (the archived ones too: a unit that is done keeps its place in the map): the Maps
 * `needs` (the text of a `Needs` field), `touches` (the areas), `points`, `agents` (the marker) and `files` (the path of its file), each by id.
 * @param {{ phases: { tasks: object[] }[], queue?: { open?: object[], archived?: object[] } | null }} plan
 */
export function planUnitFacts(plan) {
  // The path of each task's or issue's file from the root, where the plan keeps one file for it
  const at = (folder, items) =>
    items.filter(Boolean).map((item) => ({ ...item, file: item.file && folder ? `${folder}/${item.file}` : null }))
  const folderOf = (phase) => (phase.file?.endsWith('/README.md') ? phase.file.slice(0, -'/README.md'.length) : null)
  const items = [
    ...plan.phases.flatMap((phase) => at(folderOf(phase), phase.tasks ?? [])),
    ...at(plan.queue?.dir, plan.queue?.open ?? []),
    ...at(plan.queue?.dir && `${plan.queue.dir}/archived`, plan.queue?.archived ?? [])
  ]
  const factOf = (read) => new Map(items.filter((item) => read(item) != null).map((item) => [item.id, read(item)]))
  return {
    needs: factOf((item) => item.needs),
    touches: factOf((item) => item.touches),
    points: factOf((item) => item.points),
    agents: factOf((item) => item.agent),
    files: factOf((item) => item.file)
  }
}

/** The ids of the tasks and issues whose branch exists (`<type>/<id>-<slug>`, local or remote), or null when Git cannot say. */
export function branchIds(git) {
  try {
    const names = git(['branch', '--all', '--format=%(refname:short)']).split('\n')
    return new Set(
      names.flatMap((name) => {
        const id = name
          .split('/')
          .at(-1)
          .match(/^(\d+\.\d+[a-z]?|[IB]-\d+)-/)?.[1]
        return id ? [id] : []
      })
    )
  } catch {
    return null
  }
}

/** The tags of the repository, or null when Git cannot say. */
export function tagsOf(git) {
  try {
    return new Set(git(['tag', '--list']).split('\n').filter(Boolean))
  } catch {
    return null
  }
}

/**
 * The facts a status needs from a repository. `git` runs a Git command and returns its output; `lockOf(repo)` returns the lock of a repository: the parsed
 * lock, `null` when the repository has none, `undefined` when it cannot be read from here (an external repository, which task 5.8 reaches through the host).
 * @param {{ root: string, profile: object, plan: ReturnType<import('./flow-check.mjs').planFacts>, git?: Function, lockOf?: Function, pullRequestsOf?: Function }} options
 *   `pullRequestsOf(repo, text)` returns the pull requests of an external repository that mention `text` (`{ pullRequests, error? }`), `undefined` when they cannot be asked.
 */
export function gatherFacts({ root, profile, plan, git, lockOf, pullRequestsOf }) {
  const run =
    git ?? ((args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  const integration = profile.branches.integration
  const merged = mergedPlanIds(run, `origin/${integration}`) ?? mergedPlanIds(run, integration)
  const statuses = new Map(plan.phases.flatMap((phase) => phase.tasks.map((task) => [task.id, task.status])))
  const titles = new Map(plan.phases.flatMap((phase) => phase.tasks.map((task) => [task.id, task.title])))
  for (const issue of plan.queue?.open ?? []) statuses.set(issue.id, issue.status ?? NOT_STARTED)
  for (const issue of plan.queue?.archived ?? []) statuses.set(issue.id, DONE)
  for (const issue of [...(plan.queue?.open ?? []), ...(plan.queue?.archived ?? [])])
    titles.set(issue.id, issue.title ?? '')
  return {
    statuses,
    titles,
    // What the units of a flow that runs by waves read (task 7.2): the ids a task needs, the areas it touches, its size and its marker, and the ids whose branch is pushed
    ...planUnitFacts(plan),
    branches: branchIds(run),
    merged,
    tags: tagsOf(run),
    lockOf: lockOf ?? ((repo) => (repo === HOME_REPO ? readLock(root) : undefined)),
    pullRequestsOf,
    releaseRows: plan.releaseRows,
    phases: plan.phases
  }
}

/** The ids that a release row names, in order; a "Phase N" token is the tasks of that phase in its own order. */
export function releaseIds(version, facts) {
  const row = facts.releaseRows.find((each) => each.release.replace(/`/g, '') === version)
  return (row ? tokensOf(row.tasks) : []).flatMap((token) =>
    typeof token === 'string'
      ? [token]
      : phaseSequence(facts.phases.find((phase) => phase.number === token.phase) ?? { tasks: [], order: null })
  )
}

/** The ids that a step builds: those of its releases in the order of the releases file, then the ids and phases it names; no duplicates. */
export function stepIds(step, facts) {
  const phaseIds = step.phases.flatMap((number) =>
    phaseSequence(facts.phases.find((phase) => phase.number === number) ?? { tasks: [], order: null })
  )
  return [...new Set([...step.versions.flatMap((version) => releaseIds(version, facts)), ...phaseIds, ...step.ids])]
}

// An id as the status shows it: its mark in the plan, and whether a merged pull request carries it
export function idState(id, facts) {
  const mark = facts.statuses.get(id)
  const merged = facts.merged === null ? null : facts.merged.has(id)
  return { id, mark: mark ?? null, merged, done: mark === DONE && merged !== false }
}

const describeId = ({ id, mark, merged }) =>
  mark === null
    ? `${id} unknown`
    : `${id} ${mark}${mark === DONE && merged === false ? ' (no merged pull request)' : ''}`

// The state of a step that builds ids: done when every id is done and merged, running when any has started, else not started
function idsTruth(ids, facts, waves = null) {
  if (!ids.length) return { state: null, evidence: 'its scope names no id, so nothing can be recomputed' }
  const states = ids.map((id) => idState(id, facts))
  const evidence = states.map(describeId).join(', ')
  if (states.every((each) => each.done)) return { state: DONE, evidence }
  // By waves, a unit has started when its branch is pushed, its task is 🟡 or its log has a "started" entry; a merged `Plan:` line alone does not say so: the
  // claim of a task that was never built is merged with one (task 7.2). By steps it reads as it always did.
  const started = waves
    ? states.some(
        (each) =>
          each.done || each.mark === RUNNING || (facts.branches?.has(each.id) ?? false) || waves.started.has(each.id)
      )
    : states.some((each) => each.done || each.mark === RUNNING || each.merged === true)
  return { state: started ? RUNNING : NOT_STARTED, evidence }
}

function cutTruth(step, facts) {
  const version = step.versions[0]
  if (!version) return { state: null, evidence: 'its scope names no version' }
  if (facts.tags === null) return { state: null, evidence: 'the tags cannot be read' }
  const tag = [`v${version}`, version].find((name) => facts.tags.has(name))
  return tag
    ? { state: DONE, evidence: `the tag ${tag} exists` }
    : { state: NOT_STARTED, evidence: `no tag v${version} or ${version}` }
}

function takeTruth(step, facts) {
  const version = step.versions[0]
  if (!version) return { state: null, evidence: 'its scope names no version' }
  const lock = facts.lockOf(step.repo)
  if (lock === undefined)
    return { state: null, evidence: `the lock of the repository "${step.repo}" cannot be read from here` }
  if (lock === null) return { state: NOT_STARTED, evidence: `the repository "${step.repo}" has no lock` }
  if (lock.version === version) return { state: DONE, evidence: `the lock of "${step.repo}" names ${version}` }
  const base = `the lock of "${step.repo}" names ${lock.version}, not ${version}`
  // A later take supersedes this one: the lock names a later version, so this take is done when its pull request is merged or closed (or cannot be asked about)
  const later = compareVersions(lock.version, version) > 0
  const superseded = `the lock of "${step.repo}" names ${lock.version}, a later version than ${version}`
  // An external repository is read through the host, so its pull requests that mention the version say whether the step has begun
  const found = step.repo === HOME_REPO ? undefined : facts.pullRequestsOf?.(step.repo, version)
  if (!found) return later ? { state: DONE, evidence: superseded } : { state: NOT_STARTED, evidence: base }
  if (found.error && later) return { state: DONE, evidence: superseded }
  if (found.error)
    return { state: NOT_STARTED, evidence: `${base}; its pull requests could not be read (${found.error})` }
  // A search matches the body too, and a plan document may mention a version: only a pull request whose title names it is the one that takes it
  const named = found.pullRequests.filter((pr) => namesVersion(pr.title ?? '', version))
  const open = named.filter((pr) => pr.state === 'open')
  if (open.length)
    return {
      state: RUNNING,
      evidence: `${base}; ${open.map((pr) => `pull request #${pr.number} (${pr.title}) is open`).join(', ')}`
    }
  const merged = named.filter((pr) => pr.state === 'merged')
  if (later && merged.length)
    return { state: DONE, evidence: `${superseded}; pull request #${merged[0].number} (${merged[0].title}) is merged` }
  // A closed draft is the way a development take ends when a later take supersedes it
  const closed = named.filter((pr) => pr.state === 'closed')
  if (later && closed.length)
    return { state: DONE, evidence: `${superseded}; pull request #${closed[0].number} (${closed[0].title}) is closed` }
  return {
    state: NOT_STARTED,
    evidence: merged.length
      ? `${base}; pull request #${merged[0].number} (${merged[0].title}) is merged, but the lock on the default branch does not name ${version} yet`
      : `${base}; no pull request names ${version} in its title`
  }
}

/** The state of one step from the repository: `{ state, evidence }`, with `state` null where the repository cannot say (a decision, a custom step). */
export function stepTruth(step, facts, waves = null) {
  if (step.kind === 'tasks' || step.kind === 'triage-fix') return idsTruth(stepIds(step, facts), facts, waves)
  if (step.kind === 'cut') return cutTruth(step, facts)
  if (step.kind === 'consumer-take') return takeTruth(step, facts)
  return { state: null, evidence: `a ${step.kind} step leaves nothing in the repository to recompute from` }
}

/** The entries of a log as `{ heading, kind, step, status, at }`, oldest first; kind is running, started, ended, decision or stop. */
export function logEntries(logText) {
  return logHeadings(logText ?? '').flatMap((heading) => {
    const found = heading.match(ENTRY_HEADING)
    if (!found) return []
    const what = found[3]
    const kind = what.startsWith('step') ? (what.includes(' started') ? 'started' : 'ended') : what.split(/[ :]/)[0]
    const unit = entryField(entryBody(logText, heading), 'Unit')
    return [
      {
        heading,
        kind,
        step: found[4] ?? found[5] ?? null,
        status: found[6] ?? null,
        unit: unit && !/^(?:—|–|-|<.*>)$/.test(unit) ? unit : null,
        choice: kind === 'decision' ? entryField(entryBody(logText, heading), 'Choice') : null,
        at: `${found[1]} ${found[2]}`
      }
    ]
  })
}

// What the newest entries of the log say: the step left open (started, never ended, no stop after it), the claim (a running entry no stop follows)
function logTruth(entries, waves = null) {
  // By waves the entries of a unit (a "started" or "ended" entry with a `Unit:`) are those of the unit, read apart (`unitEntries`): the step's own are the entries without one
  if (waves) entries = entries.filter((entry) => !entry.unit)
  const last = (kind) => entries.findLastIndex((entry) => entry.kind === kind)
  const stop = last('stop')
  const running = last('running')
  const claimed = running > stop
  const started = entries.findLastIndex((entry) => entry.kind === 'started')
  const open =
    started >= 0 &&
    started > stop &&
    !entries.slice(started + 1).some((entry) => entry.kind === 'ended' && entry.step === entries[started].step)
  return {
    claimed,
    claimedAt: claimed ? entries[running].at : null,
    open: open ? entries[started] : null,
    ended: Object.fromEntries(
      entries.filter((entry) => entry.kind === 'ended').map((entry) => [entry.step, entry.status])
    )
  }
}

// The state of the step to go by: the repository where it can say, else the mark of the column
export function effectiveOf(marked, computed) {
  if (computed === null) return marked
  if (computed === DONE || computed === RUNNING) return computed
  return WAITING.includes(marked) ? marked : computed
}

// How the mark and the repository disagree, or null. A step the owner or a blocker holds (⏸, ⛔) is not a mismatch while the repository shows it undone.
export function mismatchOf(marked, computed) {
  if (computed === null || marked === computed) return null
  if (WAITING.includes(marked) && computed !== DONE) return null
  return `marked ${marked || 'empty'}, the repository shows ${computed}`
}

const OWNER = 'waits for the owner'

/**
 * The units that wait for the owner, from the entries of a log: the newest decision entry that names a unit reads "waits for the owner" (a later one with another
 * choice ends the wait). The one reading of it, by waves and by steps alike (I-60).
 */
export function waitingUnits(entries) {
  const newest = new Map()
  for (const entry of entries) {
    if (entry.kind === 'decision' && entry.unit) newest.set(entry.unit, entry.choice ?? '')
  }
  return new Set(
    [...newest].filter(([, choice]) => choice.trim().toLowerCase().startsWith(OWNER)).map(([unit]) => unit)
  )
}

/**
 * The truth of a flow: `{ steps, mismatches, claim, open, next, finished }`. Each step is `{ id, kind, marked, computed, evidence, state, mismatch }`; `next` is
 * the first step that is not done and whose `Needs` are, or null; `finished` when every step is done. `entries` are those of `logEntries`. `waves` is `null` for a
 * flow that runs by steps, which reads exactly as it always did; by waves it is `{ started, stepStates?, openUnits? }`: the ids of the "started" entries that carry a unit
 * (see `idsTruth`), the state of each step by its units (`stepStateByUnits`) and the log's open units that no worker is known to run.
 */
export function flowTruth(flow, facts, entries = [], waves = null) {
  const log = logTruth(entries, waves)
  const waiting = waitingUnits(entries)
  const steps = flow.steps.map((step) => {
    const read = stepTruth(step, facts, waves)
    // By waves, a step is 🟡 while a unit of it runs, ⏸ when nothing of it runs and a unit waits for the owner, ✅ when its last unit is done (`stepStateByUnits`)
    const byUnits = waves?.stepStates?.get(step.id) ?? null
    // By steps a step that holds a unit waiting for the owner is ⏸ as well, not a step to start: the log says so before any State column does (I-60)
    const held = !waves && read.state !== DONE && stepIds(step, facts).some((id) => waiting.has(id)) ? WAITING[0] : null
    const computed = byUnits ?? held ?? read.state
    const evidence = byUnits ? `${read.evidence}; by its units: ${byUnits}` : read.evidence
    return {
      id: step.id,
      kind: step.kind,
      step,
      marked: step.state,
      computed,
      evidence,
      state: effectiveOf(step.state, computed),
      mismatch: mismatchOf(step.state, computed)
    }
  })
  const done = new Set(steps.filter((each) => each.state === DONE).map((each) => each.id))
  const mismatches = steps
    .filter((each) => each.mismatch)
    .map((each) => `step ${each.id}: ${each.mismatch} (${each.evidence})`)
  for (const each of steps) {
    if (log.ended[each.id] === 'done' && each.computed !== null && each.computed !== DONE) {
      mismatches.push(
        `step ${each.id}: the log says it ended done, the repository shows ${each.computed} (${each.evidence})`
      )
    }
  }
  if (log.open) {
    const state = steps.find((each) => each.id === log.open.step)
    mismatches.push(
      `step ${log.open.step}: the log has "step ${log.open.step} started" (${log.open.at}) and no end or stop after it; an orchestrator stopped in the middle of it, and the repository shows ${state?.computed ?? state?.marked ?? 'nothing'}`
    )
  }
  // A unit the log left open, when no orchestrator holds the flow any more (a stop follows the last "running" entry): one stopped in the middle of it. While the
  // flow is claimed, the units that the log shows open are the ones that run, several at once, and no mismatch.
  if (!log.claimed) {
    for (const open of waves?.openUnits ?? []) {
      mismatches.push(
        `step ${open.step}, unit ${open.unit ?? '(the step)'}: the log has "step ${open.step} started" (${open.at}) and no end after it; an orchestrator stopped in the middle of it`
      )
    }
  }
  const next = steps.find((each) => each.state !== DONE && each.step.needs.every((need) => done.has(need))) ?? null
  return {
    steps,
    mismatches,
    claim: log.claimed ? log.claimedAt : null,
    open: log.open,
    next,
    finished: steps.length > 0 && steps.every((each) => each.state === DONE)
  }
}
