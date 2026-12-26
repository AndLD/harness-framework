// What `harness flow status` and `next` print for a flow that runs by waves (task 7.2): the mode, each unit with its state and wave, what can start now and why
// each other ready unit waits. Pure functions on the view of `wavesView`.
import { runField } from './flow-waves.mjs'

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The line that says how the flow runs: the mode, the limit and where they came from. */
export const modeLine = (settings) =>
  `Run: ${runField(settings)}${settings.run === 'waves' ? `, ${plural(settings.workers, 'worker')}` : ''} (${settings.source}).`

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
