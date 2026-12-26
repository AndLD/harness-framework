// The Claude Code preset's role "worktree-holds": a session of the desktop app that is not archived holds its working directory.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { held, worktreeHoldsFor } from './worktree-holds.mjs'

const dirs = []
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

function app(sessions) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'worktree-holds-')))
  dirs.push(root)
  const folder = join(root, 'claude-code-sessions', 'account', 'organization')
  mkdirSync(folder, { recursive: true })
  for (const [id, content] of Object.entries(sessions))
    writeFileSync(join(folder, `${id}.json`), typeof content === 'string' ? content : JSON.stringify(content))
  return { apps: [root], projects: [] }
}

test('a session that is not archived holds the folder that is its working directory, or holds one inside it', () => {
  const roots = app({
    local_a: { cwd: '/work/one', title: 'Fix the thing', isArchived: false },
    local_b: { cwd: '/work/two/src', shellFolders: ['/work/three'], isArchived: false },
    local_c: { cwd: '/work/four', isArchived: true }
  })
  const answer = held({ folders: ['/work/one', '/work/two', '/work/three', '/work/four', '/work/five'], roots })
  assert.deepEqual(
    answer.holds.map((hold) => hold.folder),
    ['/work/one', '/work/two', '/work/three']
  )
  assert.match(answer.holds[0].reason, /the session local_a \("Fix the thing"\) of the desktop app is not archived/)
  assert.equal(answer.unknown, null)
})

test('a session file that cannot be read is an unknown, and no session files at all is no hold', () => {
  const answer = held({ folders: ['/work/one'], roots: app({ local_x: '{ not json' }) })
  assert.equal(answer.unknown, 'the session file local_x cannot be read')
  assert.deepEqual(held({ folders: ['/work/one'], roots: { apps: [], projects: [] } }), { holds: [], unknown: null })
})

test('the role gives its means and its reading', () => {
  const role = worktreeHoldsFor()
  assert.match(role.means, /claude-code-sessions/)
  assert.equal(typeof role.held, 'function')
})
