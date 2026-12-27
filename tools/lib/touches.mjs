// The `Touches:` field of a task and of an issue (task 7.2): the feature areas the unit changes, in the project's own words, which a flow that runs by waves
// uses to keep two units apart (the procedure `run-flow`, "Waves"). Pure functions on the text of the field.

/** The longest an area may be: a part of an app or a package named in a few words, never a sentence. */
export const MAX_AREA_LENGTH = 60
const NONE = /^(?:—|–|-)$/

/**
 * What a `Touches:` value says: `{ areas, problem }`. `areas` is the list of the areas, lower-cased and without repeats, or null when the field is absent or
 * holds a dash; `problem` names what is wrong with a value that is present (an empty value, a placeholder of the template that was not filled, an empty item,
 * an area that is a sentence), else null.
 * @param {string | null} value the text of the field after its label, or null when the task has none
 */
export function readTouches(value) {
  if (value === null || value === undefined) return { areas: null, problem: null }
  const text = value.trim()
  if (NONE.test(text)) return { areas: null, problem: null }
  if (!text) return { areas: null, problem: 'the Touches field is empty: list the areas, or leave the field out' }
  if (/[<>]/.test(text))
    return { areas: null, problem: `the Touches field "${text}" is a placeholder of the template: list the areas` }
  const items = text.split(/[,;]/).map((item) => item.trim())
  if (items.some((item) => !item))
    return { areas: null, problem: `the Touches field "${text}" has an empty area between its separators` }
  const long = items.find((item) => item.length > MAX_AREA_LENGTH)
  if (long)
    return {
      areas: null,
      problem: `the area "${long.slice(0, 40)}…" is longer than ${MAX_AREA_LENGTH} characters: name a part of the product, not a sentence`
    }
  return { areas: [...new Set(items.map((item) => item.toLowerCase()))], problem: null }
}
