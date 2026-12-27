// The `Touches:` field of a task and of an issue (task 7.2): what it reads, and what it refuses.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseIssueFile } from './issue-queue.mjs'
import { parseTaskFile } from './phase-files.mjs'
import { MAX_AREA_LENGTH, readTouches } from './touches.mjs'

test('areas are listed with commas or semicolons, in lower case, without repeats', () => {
  assert.deepEqual(readTouches('Sync, Docs; sync'), { areas: ['sync', 'docs'], problem: null })
  assert.deepEqual(readTouches('the flow tools'), { areas: ['the flow tools'], problem: null })
})

test('no field, or a dash, is no area, and not a problem', () => {
  assert.deepEqual(readTouches(null), { areas: null, problem: null })
  assert.deepEqual(readTouches('—'), { areas: null, problem: null })
  assert.deepEqual(readTouches('-'), { areas: null, problem: null })
})

test('an empty field, a placeholder, an empty item and a sentence are refused', () => {
  assert.match(readTouches('').problem, /is empty/)
  assert.match(readTouches('<optional: the areas>').problem, /placeholder of the template/)
  assert.match(readTouches('sync,, docs').problem, /empty area/)
  assert.match(readTouches('x'.repeat(MAX_AREA_LENGTH + 1)).problem, /longer than 60 characters/)
  assert.equal(readTouches('x'.repeat(MAX_AREA_LENGTH)).problem, null)
})

test('a task file carries its areas, and a bad field is a problem of the file', () => {
  const task = (touches) =>
    parseTaskFile(
      '7.2.md',
      `# 7.2 — Tools\n\n**Status:** ⬜ · **Agent:** C2 · **Size:** 3 SP · **Needs:** 7.1 · **Touches:** ${touches}\n`
    )
  assert.deepEqual(task('flow tools, docs').touches, ['flow tools', 'docs'])
  assert.deepEqual(task('flow tools, docs').problems, [])
  assert.deepEqual(task('<areas>').problems, [
    '7.2.md: the Touches field "<areas>" is a placeholder of the template: list the areas'
  ])
  assert.equal(parseTaskFile('7.2.md', '# 7.2 — T\n\n**Status:** ⬜ · **Agent:** C2 · **Size:** 3 SP\n').touches, null)
})

test('an issue file carries its areas, and a bad field is a problem of the file', () => {
  const issue = (touches) =>
    parseIssueFile(
      'I-1.md',
      `# I-1 — Defect\n\n**Status:** ⬜ · **Agent:** C1 · **Size:** 1 SP · **Area:** Unclassified · **Reported:** — · **Touches:** ${touches}\n`
    )
  assert.deepEqual(issue('sync').touches, ['sync'])
  assert.deepEqual(issue('sync').problems, [])
  assert.match(issue('a,,b').problems.join(), /I-1\.md: the Touches field "a,,b" has an empty area/)
})
