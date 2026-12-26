// The map of a flow's waves in its file (task 7.4): a table between markers, written by `harness plan summary` from the flow's scope (its steps, the `Needs` and
// `Touches:` of its tasks, its pins) and never from its state, so that it changes only when the scope does and the records of parallel steps never conflict in
// it. A flow that runs by steps and never asked for waves has none. Also the edit of the flow's settings block that `harness flow waves --switch` makes.
import { isDeepStrictEqual } from 'node:util'
import { unitsOf, waveMap } from './flow-waves.mjs'

export const WAVES_START = '<!-- flow-waves:start -->'
export const WAVES_END = '<!-- flow-waves:end -->'
const NOTE =
  '<!-- The block between the markers is generated from the steps, the `Needs` and `Touches:` of the tasks and the pins of the settings by `harness plan summary`; edit one of those, not the table. -->'

/**
 * Whether a flow's file holds the map: it runs by waves (its own `run`, else the profile's `flows.run`), or it already has the block, which then stays in step
 * (a flow switched back to steps keeps its map until the owner takes it out).
 */
export function wantsWavesBlock(flow, profile) {
  const run = flow.settings?.run ?? profile?.flows?.run
  return run === 'waves' || flow.text.includes(WAVES_START)
}

const cell = (text) => (text === '' ? '—' : text.replace(/\|/g, '\\|'))

/** The block of a flow, markers included: the units in the order of their waves, each with its step, what it needs and what it touches. */
export function wavesBlock(flow, facts) {
  const units = unitsOf(flow, facts)
  const waves = waveMap(units)
  const rows = units
    .map((unit, at) => ({ unit, at, wave: waves.get(unit.key) }))
    .sort((a, b) => a.wave - b.wave || a.at - b.at)
    .map(({ unit, wave }) => {
      const needs = [...unit.needs, ...unit.stepNeeds.map((id) => `step ${id}`)].join(', ')
      const pin = unit.pin ? `pinned to wave ${unit.pin}` : ''
      const name = unit.id ?? `${unit.key} (${unit.kind})`
      return `| ${wave} | ${cell(name)} | ${unit.stepId} | ${cell([needs, pin].filter(Boolean).join('; '))} | ${cell((unit.touches ?? []).join(', '))} |`
    })
  return [
    WAVES_START,
    NOTE,
    '| Wave | Unit | Step | Needs | Touches |',
    '| ---- | ---- | ---- | ----- | ------- |',
    ...rows,
    WAVES_END
  ].join('\n')
}

/**
 * The text of a flow file with its block: the block between the markers is replaced; a file without them gets a section `## Waves` before the first section that
 * follows the steps (or at its end). Everything else stays byte for byte.
 */
export function withWavesBlock(text, block) {
  const from = text.indexOf(WAVES_START)
  const to = text.indexOf(WAVES_END)
  if (from >= 0 && to > from) return `${text.slice(0, from)}${block}${text.slice(to + WAVES_END.length)}`
  const steps = text.search(/^## Steps\s*$/m)
  const after = steps < 0 ? -1 : text.slice(steps + 1).search(/^## /m)
  const section = `## Waves\n\n${block}\n`
  if (after < 0) return `${text.replace(/\n*$/, '\n')}\n${section}`
  const at = steps + 1 + after
  return `${text.slice(0, at)}${section}\n${text.slice(at)}`
}

// ---- The settings block ----

const SETTINGS_BLOCK = /(^## Settings\s*$[\s\S]*?^```json\n)([\s\S]*?)(^```)/m

// The end of the JSON value that starts at `at` in `src`: a string, an object or an array by its brackets, else up to the next `,` `}` or `]`
function valueEnd(src, at) {
  let depth = 0
  let quoted = false
  for (let index = at; index < src.length; index += 1) {
    const char = src[index]
    if (quoted) {
      if (char === '\\') index += 1
      else if (char === '"') {
        quoted = false
        if (depth === 0) return index + 1
      }
    } else if (char === '"') quoted = true
    else if (char === '{' || char === '[') depth += 1
    else if (char === '}' || char === ']') {
      if (depth === 0) return index
      depth -= 1
      if (depth === 0) return index + 1
    } else if (char === ',' && depth === 0) return index
  }
  return src.length
}

// Where the key `key` of the object that opens at `open` in `src` has its value: `{ start, end }`, or null
function findKey(src, open, key) {
  let depth = 0
  let quoted = false
  for (let index = open; index < src.length; index += 1) {
    const char = src[index]
    if (quoted) {
      if (char === '\\') index += 1
      else if (char === '"') quoted = false
      continue
    }
    if (char === '{' || char === '[') depth += 1
    else if (char === '}' || char === ']') {
      depth -= 1
      if (depth === 0) return null
    } else if (char === '"') {
      const end = src.indexOf('"', index + 1)
      if (depth === 1 && src.slice(index + 1, end) === key && /^\s*:/.test(src.slice(end + 1))) {
        const colon = src.indexOf(':', end)
        const start = colon + 1 + (src.slice(colon + 1).match(/^\s*/)?.[0].length ?? 0)
        return { start, end: valueEnd(src, start) }
      }
      quoted = true
    }
  }
  return null
}

// `src` (an object as text) with `key` set to `value` (JSON text): the value replaced where the key is, else the key added first, in the object's own layout
function setKey(src, open, key, value) {
  const found = findKey(src, open, key)
  if (found) return `${src.slice(0, found.start)}${value}${src.slice(found.end)}`
  const rest = src.slice(open + 1)
  const empty = /^\s*\}/.test(rest)
  const multi = /^[ \t]*\n/.test(rest)
  const entry = `"${key}": ${value}`
  if (empty) return `${src.slice(0, open + 1)} ${entry} ${src.slice(open + 1).trimStart()}`
  if (multi) {
    const indent = rest.match(/\n([ \t]*)\S/)?.[1] ?? '  '
    return `${src.slice(0, open + 1)}\n${indent}${entry},${src.slice(open + 1)}`
  }
  return `${src.slice(0, open + 1)} ${entry},${src.slice(open + 1)}`
}

/**
 * The text of a flow file with `run` and/or `waves.rolling` set in its settings block, and nothing else changed: the key is replaced where it is, else added in
 * the block's own layout. `change` is `{ run?: 'steps' | 'waves', rolling?: boolean }`. The result is checked: the block parses, and differs from the old one in
 * the keys asked for only.
 * @returns {{ text: string } | { error: string }}
 */
export function withSettings(text, change) {
  const found = text.match(SETTINGS_BLOCK)
  if (!found) return { error: 'the flow has no settings block (a fenced JSON block under "## Settings")' }
  const [, head, json, tail] = found
  let before
  try {
    before = JSON.parse(json)
  } catch (error) {
    return { error: `the settings block is not valid JSON (${error.message})` }
  }
  let next = json
  if (change.run !== undefined) next = setKey(next, next.indexOf('{'), 'run', JSON.stringify(change.run))
  if (change.rolling !== undefined) {
    const waves = findKey(next, next.indexOf('{'), 'waves')
    next = waves
      ? setKey(next, next.indexOf('{', waves.start), 'rolling', JSON.stringify(change.rolling))
      : setKey(next, next.indexOf('{'), 'waves', `{ "rolling": ${JSON.stringify(change.rolling)} }`)
  }
  const expected = structuredClone(before)
  if (change.run !== undefined) expected.run = change.run
  if (change.rolling !== undefined) expected.waves = { ...(expected.waves ?? {}), rolling: change.rolling }
  let parsed
  try {
    parsed = JSON.parse(next)
  } catch {
    return { error: 'the settings block could not be edited in place; edit "run" and "waves.rolling" by hand' }
  }
  if (!isDeepStrictEqual(parsed, expected))
    return { error: 'the settings block could not be edited in place; edit "run" and "waves.rolling" by hand' }
  return { text: text.replace(SETTINGS_BLOCK, () => `${head}${next}${tail}`) }
}
