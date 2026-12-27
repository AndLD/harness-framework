// The model of a flow step (issue I-51). A step is built by one model, or by several: the Model cell is a complexity marker (`C2`), the name of one model,
// `by marker` (each task or issue of the step goes to the model of its own marker, so the step is the sum over its ids), or a list of markers (`C2, C3`: the same,
// and the ids may carry only those). A cell that names more than one model in any other form cannot be read: the check of the flows refuses it, and until it
// is corrected the step takes the dearest model that the cell names.

/** The model of a sample of a step that mixed models: it belongs to no model, so the calibration leaves it out. */
export const MIXED = 'mixed'

const NONE = /^(?:—|-|–)?$/
const BY_MARKER = /^by markers?$/i
const LIST = /\s*(?:,|\/|\+|&|\band\b)\s*/i
// What a cell holds when it names more than one thing: a separator, or a word that joins or limits
const MANY = /[,;/+&]|\b(?:and|then|for|except|but|or|with)\b/i

const modelsOf = (profile) => profile?.plan?.complexity?.models ?? {}

/** The rank of a complexity marker in the scale of the profile (C1 below C2), or -1. */
export const rank = (marker, profile) => {
  const scale = Object.keys(profile?.plan?.complexity?.scale ?? {})
  return (scale.length ? scale : Object.keys(modelsOf(profile))).indexOf(marker ?? '')
}

/** The dearest of the markers (the highest on the scale), or null when none is on it. */
export function dearest(markers, profile) {
  const known = markers.filter((marker) => rank(marker, profile) >= 0)
  return known.length
    ? known.reduce((top, marker) => (rank(marker, profile) > rank(top, profile) ? marker : top))
    : null
}

// The markers whose model (or whose own name) a cell names
function namedMarkers(text, profile) {
  const lower = text.toLowerCase()
  return Object.entries(modelsOf(profile))
    .filter(([marker, model]) => {
      const name = model.replace(/\s+at\s+[\w-]+\s+effort$/i, '').toLowerCase()
      return lower.includes(name) || new RegExp(`\\b${marker}\\b`, 'i').test(text)
    })
    .map(([marker]) => marker)
}

/**
 * What a Model cell says: `{ kind: 'none' }` (a dash: the orchestrator's choice), `marker` (one complexity marker), `text` (one model), `by-marker`, `markers`
 * (a list, `markers` holds them) or `unreadable` (it names more than one model otherwise; `named` are the markers whose model it names).
 */
export function modelCell(cell, profile) {
  const text = (cell ?? '').trim()
  if (NONE.test(text)) return { kind: 'none' }
  const models = modelsOf(profile)
  if (models[text]) return { kind: 'marker', marker: text }
  if (BY_MARKER.test(text)) return { kind: 'by-marker' }
  const pieces = text.split(LIST).filter(Boolean)
  if (pieces.length > 1 && pieces.every((piece) => models[piece])) return { kind: 'markers', markers: pieces }
  if (MANY.test(text)) return { kind: 'unreadable', named: namedMarkers(text, profile) }
  return { kind: 'text' }
}

/**
 * The tasks and issues of a step with their marker and size, from the facts of the plan (`planFacts`): `[{ id, marker, sp }]` for the ids the scope names and
 * the open tasks of the phases it names.
 */
export function stepParts(step, facts) {
  const tasks = (facts.phases ?? []).flatMap((phase) => phase.tasks.map((task) => ({ ...task, phase: phase.number })))
  const issues = [...(facts.queue?.open ?? []), ...(facts.queue?.archived ?? [])]
  const byId = new Map([...tasks, ...issues].map((item) => [item.id, item]))
  const named = step.ids.map((id) => byId.get(id)).filter(Boolean)
  const ofPhases = tasks.filter((task) => step.phases.includes(task.phase) && task.status !== '✅')
  return [...named, ...ofPhases].map((item) => ({ id: item.id, marker: item.agent ?? null, sp: item.points ?? 0 }))
}

/**
 * The share of each model in a step that is built by marker: `[{ marker, text, sp }]` with the SP of the step divided in proportion to the sizes of its ids; null
 * for a step with one model (or whose ids are not read: `parts` is set by `readFlowsWithParts`).
 */
export function modelShares(step, profile) {
  const cell = modelCell(step.model, profile)
  if (!['by-marker', 'markers'].includes(cell.kind) || !step.parts?.length) return null
  const total = step.parts.reduce((sum, part) => sum + part.sp, 0)
  if (!(total > 0)) return null
  const groups = new Map()
  for (const part of step.parts) groups.set(part.marker, (groups.get(part.marker) ?? 0) + part.sp)
  return [...groups].map(([marker, sp]) => ({
    marker,
    text: modelsOf(profile)[marker] ?? null,
    sp: (step.sp || total) * (sp / total)
  }))
}

/** The problems of the Model cell of a step; `parts` are its ids with their markers (`stepParts`), when the step builds tasks. */
export function modelProblems(step, profile, parts) {
  const cell = modelCell(step.model, profile)
  const at = `step ${step.id}: the Model cell "${step.model}"`
  const scale = Object.keys(profile?.plan?.complexity?.scale ?? {})
  if (cell.kind === 'unreadable') {
    const names = [
      ...new Set(cell.named.map((marker) => modelsOf(profile)[marker].replace(/\s+at\s+[\w-]+\s+effort$/i, '')))
    ]
    const named = names.length ? ` (it names ${names.join(' and ')})` : ''
    return [
      `${at} names more than one model in a form the tools cannot read${named}: write a complexity marker (${scale.join(', ')}), \`by marker\` or a list of markers, or split the step by model`
    ]
  }
  if (!['by-marker', 'markers'].includes(cell.kind)) return []
  if (step.kind !== 'tasks' && step.kind !== 'triage-fix')
    return [`${at} builds nothing by marker: only a step of tasks or issues has ids with a marker each`]
  const problems = []
  for (const part of parts ?? []) {
    if (!part.marker) problems.push(`${at}: ${part.id} has no complexity marker`)
    else if (cell.kind === 'markers' && !cell.markers.includes(part.marker))
      problems.push(`${at}: ${part.id} has the marker ${part.marker}, which the list does not hold`)
  }
  if (!(parts ?? []).length) problems.push(`${at} finds no task or issue in the scope to take a marker from`)
  return problems
}
