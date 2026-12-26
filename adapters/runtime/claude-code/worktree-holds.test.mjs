// The Claude Code preset's role "worktree-holds": a working session keeps its folder, an idle one does not, nor do its own processes; any other process keeps it;
// a session that cannot be told to be idle keeps it. Scratch folders and made-up session files only.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { IDLE_MARGIN_MINUTES, isSessionProcess, judge, sessionState, worktreeHoldsFor } from './worktree-holds.mjs'

const dirs = []
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))
const NOW = Date.UTC(2026, 11, 26, 12, 0, 0)
const MINUTE = 60000

function app(sessions) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'worktree-holds-')))
  dirs.push(root)
  const folder = join(root, 'claude-code-sessions', 'account', 'organization')
  mkdirSync(folder, { recursive: true })
  for (const [id, content] of Object.entries(sessions))
    writeFileSync(join(folder, `${id}.json`), typeof content === 'string' ? content : JSON.stringify(content))
  return { apps: [root], projects: [] }
}
const asking = (roots, ...folders) =>
  judge({ folders: folders.map((folder) => (typeof folder === 'string' ? { folder } : folder)), now: NOW, roots })

const PROGRAM = {
  pid: 10,
  name: 'claude',
  command:
    '/Users/x/Library/Application Support/Claude/claude-code-fixed/a/claude.app/Contents/MacOS/claude --args-from-env'
}
const WRAPPER = {
  pid: 9,
  name: 'disclaimer',
  command:
    '/Applications/Claude.app/Contents/Helpers/disclaimer --pgroup -- /Users/x/Library/Application Support/Claude/claude-code-fixed/a/claude.app/Contents/MacOS/claude --args-from-env'
}
const SERVER = { pid: 11, name: 'node', command: 'node /work/one/server.js' }

test('a working session keeps its folder: a turn is open, or it waits for an answer, or it has not started', () => {
  const roots = app({
    local_a: { cwd: '/work/one', title: 'Fix the thing', turnOpenAt: NOW - MINUTE, lastActivityAt: NOW - 90 * MINUTE },
    local_b: { cwd: '/work/two/src', turnOpenAt: null, interruptedAwaitingPerson: { question: 'which?' } },
    local_c: { cwd: '/work/three', turnOpenAt: null, pendingFirstStart: { since: 1 } },
    local_d: { cwd: '/work/four', turnOpenAt: null }
  })
  const [one, two, three, four] = asking(roots, '/work/one', '/work/two', '/work/three', '/work/four')
  assert.match(
    one.keeps[0],
    /the session local_a \("Fix the thing"\) of the desktop app is in the middle of a turn, so it holds the folder/
  )
  assert.match(two.keeps[0], /is waiting for an answer/)
  assert.match(three.keeps[0], /has not started yet/)
  assert.deepEqual([four.keeps, four.unknown], [[], []])
})

test('an idle session does not hold its folder, and is named, with its own processes, the program and the wrapper', () => {
  const roots = app({ local_a: { cwd: '/work/one', title: 'Done unit', turnOpenAt: null, lastActivityAt: NOW } })
  const [verdict] = asking(roots, { folder: '/work/one', processes: [WRAPPER, PROGRAM, SERVER] })
  assert.deepEqual(verdict.keeps, [])
  assert.deepEqual(verdict.unknown, [])
  assert.deepEqual(verdict.idle, [{ id: 'local_a', title: 'Done unit' }])
  assert.deepEqual(verdict.own, ['9', '10'], 'a server the session started is not its own process: it keeps the folder')
})

test('another process in the folder is not the session’s own, and a folder that no session names has nothing', () => {
  const roots = app({ local_a: { cwd: '/work/one', turnOpenAt: null } })
  const [none] = asking(roots, { folder: '/work/other', processes: [PROGRAM] })
  assert.deepEqual(none, { folder: '/work/other', keeps: [], unknown: [], idle: [], own: [] })
  assert.equal(isSessionProcess(PROGRAM), true)
  assert.equal(isSessionProcess(WRAPPER), true)
  assert.equal(isSessionProcess({ name: 'claude', command: 'claude -p hello' }), true)
  for (const other of [
    SERVER,
    { name: 'zsh', command: '/bin/zsh -c source /x/claude-shell.sh' },
    { name: 'vim', command: 'vim claude.md' }
  ])
    assert.equal(isSessionProcess(other), false, other.command)
})

test('a session whose file does not say whether a turn is open is idle only after the margin, and otherwise keeps the folder as unknown', () => {
  const roots = app({
    local_old: { cwd: '/work/one', lastActivityAt: NOW - (IDLE_MARGIN_MINUTES + 5) * MINUTE },
    local_new: { cwd: '/work/two', lastActivityAt: NOW - 5 * MINUTE, lastTurnEdgeAt: NOW - 20 * MINUTE },
    local_none: { cwd: '/work/three' }
  })
  const [old, fresh, none] = asking(roots, '/work/one', '/work/two', '/work/three')
  assert.deepEqual(
    old.idle.map((each) => each.id),
    ['local_old']
  )
  assert.match(
    fresh.unknown[0],
    /local_new: its file does not say whether a turn is open, and its last activity was 5 minutes ago \(under the 30 minutes it needs\)/
  )
  assert.match(none.unknown[0], /neither that a turn is open nor when it was last active/)
  assert.equal(sessionState({ turnOpenAt: null }, NOW).state, 'idle')
})

test('an archived session holds nothing; a file that cannot be read is an unknown for every folder', () => {
  const archived = app({ local_a: { cwd: '/work/one', isArchived: true, turnOpenAt: NOW } })
  assert.deepEqual(asking(archived, '/work/one')[0].keeps, [])
  const broken = app({ local_x: '{ not json' })
  assert.deepEqual(
    asking(broken, '/work/one', '/work/two').map((each) => each.unknown),
    [['the session file local_x cannot be read'], ['the session file local_x cannot be read']]
  )
  assert.deepEqual(asking({ apps: [], projects: [] }, '/work/one')[0], {
    folder: '/work/one',
    keeps: [],
    unknown: [],
    idle: [],
    own: []
  })
})

test('a session whose worktree path or shell folder is the folder holds it as well', () => {
  const roots = app({
    local_a: { cwd: '/elsewhere', worktreePath: '/work/one', turnOpenAt: NOW },
    local_b: { cwd: '/elsewhere', shellFolders: ['/work/two'], turnOpenAt: NOW }
  })
  const [one, two] = asking(roots, '/work/one', '/work/two')
  assert.equal(one.keeps.length + two.keeps.length, 2)
})

test('the role gives its means and its judgment', () => {
  const role = worktreeHoldsFor()
  assert.match(role.means, /turnOpenAt/)
  assert.equal(typeof role.judge, 'function')
})
