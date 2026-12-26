// What `harness flow status` and `next` print for a flow that runs by waves (task 7.2): the mode, each unit with its state and wave, what can start now and why
// each other ready unit waits. Pure functions on the view of `wavesView`.
import { runField } from './flow-waves.mjs'

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The line that says how the flow runs: the mode, the limit and where they came from. */
export const modeLine = (settings) =>
  `Run: ${runField(settings)}${settings.run === 'waves' ? `, ${plural(settings.workers, 'worker')}` : ''} (${settings.source}).${disagreement(settings)}`

// One more sentence when the settings block and the newest "running" entry give different values: the entry wins until a newer one is logged (I-59)
function disagreement(settings) {
  if (settings.source !== 'the "running" entry of the log' || !settings.differs?.length) return ''
  const words = settings.differs.map(
    ({ key, settings: said, entry }) => `${key}: the settings say ${said}, the newest "running" entry says ${entry}`
  )
  return ` The entry wins, so ${words.join('; ')}: log a "running" entry for the mode you mean, or make the settings agree.`
}

const unitText = (unit) => `${unit.key}${unit.id ? ` (step ${unit.stepId})` : ` [${unit.kind}]`}`

/** The units as lines, in the order of the table: state, wave, what a pending one waits for. */
export function unitLines({ units, plan }) {
  return units.map((unit) => {
    const wave = `wave ${plan.waves.get(unit.key)}`
    const area = unit.id ? (unit.touches ? `touches ${unit.touches.join(', ')}` : 'states no area') : ''
    const detail = unit.state === 'pending' ? `needs ${unit.blockedBy.join(', ')}` : ''
    return `  ${unitText(unit)}: ${unit.state}, ${wave}${area ? `, ${area}` : ''}${detail ? `, ${detail}` : ''}`
  })
}

/** What can start now, what waits and why, in words; `command` says how to get the prompt of a unit. */
export function startLines({ flow, plan, settings, harness }) {
  const lines = []
  const free = Math.max(0, settings.workers - plan.running.length)
  lines.push(
    `${plural(plan.running.length, 'unit')} running (${plan.running.map((unit) => unit.key).join(', ') || 'none'}), ${plural(free, 'free worker')} of ${settings.workers}${settings.rolling ? '' : `; strict waves, wave ${plan.open ?? '—'} is open`}.`
  )
  if (plan.waiting.length) lines.push(`Waiting for the owner: ${plan.waiting.map((unit) => unit.key).join(', ')}.`)
  if (plan.start.length) {
    lines.push(`Can start now (${plan.start.length}):`)
    for (const unit of plan.start)
      lines.push(
        `  ${unitText(unit)}: \`${harness} flow prompt ${flow.number} ${unit.stepId}${unit.id ? ` --unit ${unit.id}` : ''}\` prints its prompt; \`flow dispatch\` the same way hands it to a worker.`
      )
  } else lines.push('Nothing can start now.')
  for (const { unit, reasons } of plan.wait)
    lines.push(`  ${unitText(unit)} is ready but waits: ${reasons.join('; ')}.`)
  if (plan.pending.length)
    lines.push(
      `Not ready: ${plan.pending.map((unit) => `${unit.key} (needs ${unit.blockedBy.join(', ')})`).join('; ')}.`
    )
  return lines
}

/** The hints of `harness flow waves`: units without areas, the needs of a step that are wider than a task's, an id a text mentions and its `Needs` leaves out. */
export function hintLines({ hints, circles }) {
  const lines = []
  for (const circle of circles)
    lines.push(`A circle in the Needs: ${[...circle, circle[0]].join(' → ')}; the map cannot place these units.`)
  if (hints.noArea.length)
    lines.push(`Without Touches: (each runs alone, and nothing runs beside it): ${hints.noArea.join(', ')}.`)
  for (const each of hints.wider)
    lines.push(
      `Hint: ${each.unit} sits in a step that needs step ${each.step} as a whole, while its own Needs name ${each.named.join(', ')} of ${each.all.join(', ')}; the step's Needs are wider than the task's.`
    )
  for (const each of hints.mentioned)
    lines.push(
      `Hint: the text of ${each.unit} mentions ${each.ids.join(', ')}, which its Needs leave out; a hint, not a refusal.`
    )
  return lines
}

/** The line that says whether the flow's file holds a map of waves that agrees with its scope: `current`, `stale`, `absent` (and whether it is wanted). */
export const mapLine = ({ state, wanted }) =>
  state === 'current'
    ? 'The map of waves in the flow file agrees with its scope.'
    : state === 'stale'
      ? 'The map of waves in the flow file is stale: run `harness plan summary`.'
      : wanted
        ? 'The flow file has no map of waves yet: run `harness plan summary`.'
        : 'The flow file has no map of waves (the flow runs by steps and asked for none).'
