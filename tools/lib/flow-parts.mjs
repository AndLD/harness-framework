// The flows of a project with the ids of each step that is built by marker read from the plan (issue I-51): `step.parts` is `[{ id, marker, sp }]`, which the
// estimate, the model of the dispatch and the sample read apart from the prose of the Model cell.
import { modelCell, stepParts } from './flow-models.mjs'
import { planFacts } from './flow-check.mjs'
import { readFlowsOf } from './flows.mjs'

/** `readFlowsOf`, with `parts` on every step whose Model cell is `by marker` or a list of markers; `null` as it does. */
export function readFlowsWithParts(root, profile) {
  const read = readFlowsOf(root, profile)
  if (!read) return read
  const wants = (step) => ['by-marker', 'markers'].includes(modelCell(step.model, profile).kind)
  if (!read.flows.some((flow) => flow.steps.some(wants))) return read
  const facts = planFacts({ root, profile })
  for (const flow of read.flows) {
    for (const step of flow.steps) {
      if (wants(step)) step.parts = stepParts(step, facts)
    }
  }
  return read
}
