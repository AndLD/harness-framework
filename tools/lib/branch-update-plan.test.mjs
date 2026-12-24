// `harness branch update` and the generated pages of the plan (issue I-53): two branches that finish neighbouring issues change the same lines of the
// indexes, and the merge must give the pages the plan summary writes, with no work by hand.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { updateBranch } from './branch-update.mjs'
import { planSummary } from './plan.mjs'

const dirs = []
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

const saved = {}
before(() => {
  // The code under test commits: a fixed identity, and none of the machine's own Git configuration
  const folder = mkdtempSync(join(tmpdir(), 'git-config-'))
  dirs.push(folder)
  const config = join(folder, 'gitconfig')
  writeFileSync(config, '')
  const env = {
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: config
  }
  for (const [key, value] of Object.entries(env)) {
    saved[key] = process.env[key]
    process.env[key] = value
  }
})
after(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

const git = (cwd, ...args) =>
  execFileSync('git', ['-c', 'commit.gpgsign=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim()

const profile = {
  paths: { phases: 'plan/phases', planIndex: 'plan/README.md', issues: 'plan/issues', frameworkDir: '.' },
  plan: { complexity: { scale: { C1: 'a' } } },
  branches: { integration: 'develop', production: 'main' }
}
const issue = (id, status) =>
  `[← Issue queue](./README.md)\n\n# ${id} — Issue ${id}\n\n**Status:** ${status} · **Agent:** C1 · **Size:** 2 SP · **Area:** Git rules · **Reported:** —\n\nWhat ${id} is.\n`

// A project with the plan, the issues I-1 to I-4 open, on `develop` of an origin; the clone `work` is on develop
function plan({ markers = true } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'branch-update-plan-'))
  dirs.push(base)
  const origin = join(base, 'origin.git')
  const work = join(base, 'work')
  git(base, 'init', '--quiet', '--bare', '--initial-branch', 'develop', origin)
  git(base, 'clone', '--quiet', origin, work)
  git(work, 'checkout', '--quiet', '-b', 'develop')
  const write = (path, text) => {
    mkdirSync(dirname(join(work, path)), { recursive: true })
    writeFileSync(join(work, path), text)
  }
  const block = (name) => (markers ? `<!-- ${name}:start -->\n<!-- ${name}:end -->\n` : '')
  write('migrations/areas.json', JSON.stringify({ areas: { 'Git rules': [] } }))
  write(
    'plan/README.md',
    '# Plan\n\n<!-- plan-summary:start -->\n<!-- plan-summary:end -->\n\n<!-- plan-issues:start -->\n<!-- plan-issues:end -->\n\n**Order of development**\n\n| Release | Tasks, in order |\n| - | - |\n| `1.0.0` | 5.1 |\n\n---\n\n<!-- plan-contents:start -->\n<!-- plan-contents:end -->\n'
  )
  write(
    'plan/phases/phase-5-five.md',
    '# Phase 5 — Five (1 SP)\n\n**Status:** ✅ Done\n\n| # | Task | Agent | SP | Status |\n| - | - | - | - | - |\n| 5.1 | x | C1 | 1 | ✅ |\n'
  )
  write('plan/issues/README.md', `# Issue queue\n\n${block('issue-queue')}`)
  write('plan/issues/archived/README.md', `# Archived\n\n${block('issue-queue')}`)
  for (const id of ['I-1', 'I-2', 'I-3', 'I-4']) write(`plan/issues/${id}.md`, issue(id, '⬜'))
  const summary = () => planSummary({ root: work, profile })
  summary()
  const commit = (message) => {
    git(work, 'add', '-A')
    git(work, 'commit', '--quiet', '-m', message)
  }
  commit('start')
  git(work, 'push', '--quiet', 'origin', 'develop')
  // a branch that finishes one issue, with the pages written by the plan summary
  const finish = (branch, id) => {
    git(work, 'checkout', '--quiet', '-b', branch, 'develop')
    write(`plan/issues/${id}.md`, issue(id, '✅'))
    summary()
    commit(`finish ${id}`)
    git(work, 'push', '--quiet', 'origin', branch)
  }
  // the squash merge of a branch into develop, as the host does it
  const squash = (branch) => {
    git(work, 'checkout', '--quiet', 'develop')
    git(work, 'merge', '--squash', '--quiet', branch)
    commit(`squash ${branch}`)
    git(work, 'push', '--quiet', 'origin', 'develop')
  }
  const read = (path) => readFileSync(join(work, path), 'utf8')
  const update = (options = {}) =>
    updateBranch({
      root: work,
      integration: 'develop',
      production: 'main',
      regenerate: (root) => planSummary({ root, profile }),
      ...options
    })
  return { work, finish, squash, read, update, summary }
}

test('two branches that finish neighbouring issues give correct generated pages after the update, with no work by hand', () => {
  const { work, finish, squash, read, update } = plan()
  finish('bugfix/a', 'I-2')
  finish('bugfix/b', 'I-3')
  squash('bugfix/a')
  git(work, 'checkout', '--quiet', 'bugfix/b')

  const plain = updateBranch({ root: work, integration: 'develop', production: 'main' })
  assert.equal(plain.code, 1, 'without the plan summary the two indexes are in conflict')
  git(work, 'merge', '--abort')

  const result = update()
  assert.deepEqual(result.problems, [])
  assert.equal(result.code, 0)
  assert.match(
    result.messages.join('\n'),
    /Generated blocks in .*issues\/README\.md.*written again by the plan summary/
  )
  assert.equal(git(work, 'status', '--porcelain'), '')
  assert.deepEqual(planSummary({ root: work, profile, check: true }).problems, [])
  assert.ok(
    existsSync(join(work, 'plan/issues/archived/I-2.md')) && existsSync(join(work, 'plan/issues/archived/I-3.md'))
  )
  assert.match(read('plan/README.md'), /\[2 open\]\(\.\/issues\/README\.md\), 4 SP; 2 archived\./)
  assert.doesNotMatch(read('plan/issues/README.md'), /I-2|I-3/)
  assert.match(read('plan/issues/archived/README.md'), /I-2[\s\S]*I-3/)
})

test('a clean merge writes the generated pages again before it is committed', () => {
  const { work, finish, squash, read, update } = plan()
  finish('bugfix/a', 'I-1')
  finish('bugfix/b', 'I-4') // far from I-1: the indexes merge without a conflict, and the count of the plan index is wrong
  squash('bugfix/a')
  git(work, 'checkout', '--quiet', 'bugfix/b')
  const result = update()
  assert.equal(result.code, 0)
  assert.deepEqual(planSummary({ root: work, profile, check: true }).problems, [])
  assert.match(read('plan/README.md'), /\[2 open\]\(\.\/issues\/README\.md\), 4 SP; 2 archived\./)
  assert.equal(git(work, 'status', '--porcelain'), '')
})

test('a branch with no plan is merged as before, and a failing regeneration is reported after the merge is committed', () => {
  const { work, finish, squash, update } = plan()
  finish('bugfix/a', 'I-1')
  finish('bugfix/b', 'I-4')
  squash('bugfix/a')
  git(work, 'checkout', '--quiet', 'bugfix/b')
  const result = update({ regenerate: () => ({ problems: ['the plan is broken'] }) })
  assert.equal(result.code, 1)
  assert.match(result.problems.join('\n'), /The merge is committed, and the plan summary reports: the plan is broken/)
  assert.equal(git(work, 'status', '--porcelain'), '')
})

test('a conflict outside the generated blocks is left for a person, and the merge is not committed', () => {
  const { work, finish, squash, update } = plan()
  finish('bugfix/a', 'I-2')
  git(work, 'checkout', '--quiet', 'bugfix/a')
  writeFileSync(
    join(work, 'plan/README.md'),
    readFileSync(join(work, 'plan/README.md'), 'utf8').replace('# Plan\n', '# Plan A\n')
  )
  git(work, 'commit', '--quiet', '-am', 'title a')
  git(work, 'push', '--quiet', 'origin', 'bugfix/a')
  finish('bugfix/b', 'I-3')
  writeFileSync(
    join(work, 'plan/README.md'),
    readFileSync(join(work, 'plan/README.md'), 'utf8').replace('# Plan\n', '# Plan B\n')
  )
  git(work, 'commit', '--quiet', '-am', 'title b')
  squash('bugfix/a')
  git(work, 'checkout', '--quiet', 'bugfix/b')
  const result = update()
  assert.equal(result.code, 1)
  assert.match(result.problems.join('\n'), /conflicts in plan\/README\.md/)
  assert.match(git(work, 'status', '--porcelain'), /^UU plan\/README\.md/m)
})
