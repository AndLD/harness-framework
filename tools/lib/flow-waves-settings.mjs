// The settings of a flow's waves, checked (task 7.2): the `run` and `waves` of a flow's settings block or of the profile's `flows` role, the pins against the plan, and
// the flags that set the run for one command. Pure functions with no import, so that the check of the flows and the reading of the units both use them.

export const RUN_MODES = Object.freeze(['steps', 'waves'])

/** The words of the field `Run:` of a "running" entry of the log (the flow-log template). */
export const RUN_FIELD = Object.freeze({
  steps: 'by steps',
  strict: 'by waves, strict',
  rolling: 'by waves, rolling'
})
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The problems of the `run` and `waves` of a flow's settings, or of the profile's `flows.run` and `flows.waves` (`label` says which). */
export function wavesSettingsProblems(settings, label = 'the setting') {
  const problems = []
  if (settings.run !== undefined && !RUN_MODES.includes(settings.run))
    problems.push(`${label} run "${settings.run}" is not one of ${RUN_MODES.join(', ')}`)
  const waves = settings.waves
  if (waves === undefined) return problems
  if (!isObject(waves)) return [...problems, `${label} waves is not an object`]
  for (const key of Object.keys(waves)) {
    if (!['rolling', 'workers', 'pins', 'maxLoad'].includes(key))
      problems.push(`${label} waves has the key "${key}", not one of rolling, workers, pins, maxLoad`)
  }
  if (waves.rolling !== undefined && typeof waves.rolling !== 'boolean')
    problems.push(`${label} waves.rolling must be true or false`)
  if (waves.workers !== undefined && !(Number.isInteger(waves.workers) && waves.workers >= 1))
    problems.push(`${label} waves.workers must be a whole number from 1`)
  if (waves.maxLoad !== undefined && !(Number.isFinite(waves.maxLoad) && waves.maxLoad >= 0))
    problems.push(`${label} waves.maxLoad must be a load average per processor, a number from 0`)
  if (waves.pins !== undefined) {
    if (!isObject(waves.pins))
      problems.push(`${label} waves.pins is not an object ({ "<id or step <#>>": <the wave> })`)
    else {
      for (const [key, wave] of Object.entries(waves.pins)) {
        if (!(/^(?:\d+\.\d+[a-z]?|I-\d+)$/.test(key) || /^step \d+[a-z]?$/.test(key)))
          problems.push(`${label} waves.pins names "${key}", which is no task or issue id and not "step <#>"`)
        if (!(Number.isInteger(wave) && wave >= 1))
          problems.push(
            `${label} waves.pins gives "${key}" the wave ${JSON.stringify(wave)}, not a whole number from 1`
          )
      }
    }
  }
  return problems
}

/** The problems of the pins of a flow against its steps: a pin names a step of the flow, or a task or an issue of the plan. */
export function pinProblems(flow, knownIds) {
  const pins = flow.settings?.waves?.pins
  if (!isObject(pins)) return []
  return Object.keys(pins).flatMap((key) => {
    const step = key.match(/^step (\d+[a-z]?)$/)?.[1]
    if (step)
      return flow.steps.some((each) => each.id === step)
        ? []
        : [`waves.pins names step ${step}, which the flow does not have`]
    return /^(?:\d+\.\d+[a-z]?|I-\d+)$/.test(key) && !knownIds.has(key)
      ? [`waves.pins names ${key}, which is no task of the plan and no issue of the queue`]
      : []
  })
}

/** The problems of the flags that set the run (`--run`, `--workers`): none when they are well formed. */
export function runFlagProblems(flags) {
  const problems = []
  if (flags.run !== undefined && !RUN_MODES.includes(flags.run))
    problems.push(`--run is one of ${RUN_MODES.join(', ')}`)
  if (flags.workers !== undefined && !(Number.isInteger(Number(flags.workers)) && Number(flags.workers) >= 1))
    problems.push('--workers is a whole number from 1')
  if (flags.rolling && flags.strict) problems.push('--rolling and --strict exclude each other')
  return problems
}
