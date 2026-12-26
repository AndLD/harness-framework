import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { commitRefusal, guardCommit, guardPush, planLineRefusal, pushRefusal } from './git-guards.mjs'

const PROTECTED = ['main', 'develop']
const ZERO = '0'.repeat(40)
const SHA = 'a'.repeat(40)
const HOOKS = join(import.meta.dirname, '..', 'git-hooks')
const CLI = join(import.meta.dirname, '..', 'harness.mjs')
const profile = {
  branches: { production: 'main', integration: 'develop' },
  adapters: { stacks: ['node-ts'], host: 'github' }
}

test('a commit on a protected branch is refused, on any other branch allowed, and the root commit of a new repository passes', () => {
  assert.match(
    commitRefusal({ branch: 'develop', hasCommits: true, protectedBranches: PROTECTED }),
    /You are on develop, a protected branch/
  )
  assert.match(commitRefusal({ branch: 'main', hasCommits: true, protectedBranches: PROTECTED }), /You are on main/)
  assert.equal(commitRefusal({ branch: 'feature/1.1-x', hasCommits: true, protectedBranches: PROTECTED }), null)
  assert.equal(
    commitRefusal({ branch: 'develop', hasCommits: false, protectedBranches: PROTECTED }),
    null,
    'the bootstrap makes the root commit on the integration branch'
  )
})

test('a push to a protected remote ref is refused, and so is the deletion of any remote branch; tags and other branches pass', () => {
  const push = (local, localSha, remote) => `${local} ${localSha} ${remote} ${ZERO}`
  assert.match(pushRefusal(push('refs/heads/x', SHA, 'refs/heads/main'), PROTECTED), /Never push to main directly/)
  assert.match(pushRefusal(push('HEAD', SHA, 'refs/heads/develop'), PROTECTED), /Never push to develop/)
  assert.match(pushRefusal(push('(delete)', ZERO, 'refs/heads/old'), PROTECTED), /Never delete a remote branch \(old\)/)
  assert.match(
    pushRefusal(push('(delete)', ZERO, 'refs/heads/main'), PROTECTED),
    /Never delete a remote branch \(main\)/
  )
  assert.equal(pushRefusal(push('refs/heads/x', SHA, 'refs/heads/feature/x'), PROTECTED), null)
  assert.equal(pushRefusal(push('refs/tags/v1', SHA, 'refs/tags/v1'), PROTECTED), null)
  assert.equal(pushRefusal('', PROTECTED), null)
  assert.match(
    pushRefusal([push('a', SHA, 'refs/heads/ok'), push('b', SHA, 'refs/heads/main')].join('\n'), PROTECTED),
    /main/
  )
})

const dirs = []
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

// A repository on `branch`, with the Git hooks of the framework installed and a profile naming the protected branches
function repository(branch, overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), 'git-guards-'))
  dirs.push(root)
  const git = (...args) =>
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, encoding: 'utf8' })
  git('init', '--quiet', '--initial-branch', branch)
  writeFileSync(join(root, 'harness-profile.json'), JSON.stringify({ ...profile, ...overrides }))
  git('config', 'core.hooksPath', HOOKS)
  return { root, git }
}

test('the pre-commit hook lets the root commit through on the integration branch and refuses the next one', () => {
  const { root, git } = repository('develop')
  writeFileSync(join(root, 'a.txt'), 'a')
  git('add', '.')
  const first = git('commit', '--quiet', '-m', 'root')
  assert.equal(first.status, 0, first.stderr)
  writeFileSync(join(root, 'a.txt'), 'b')
  git('add', '.')
  const second = git('commit', '--quiet', '-m', 'second')
  assert.notEqual(second.status, 0)
  assert.match(second.stderr, /You are on develop, a protected branch/)
  git('checkout', '--quiet', '-b', 'feature/1.1-x')
  assert.equal(git('commit', '--quiet', '-m', 'second').status, 0)
})

test('guard commands report the message on standard error and exit 1', () => {
  const { root, git } = repository('main')
  writeFileSync(join(root, 'a.txt'), 'a')
  git('add', '.')
  git('commit', '--quiet', '--no-verify', '-m', 'root')
  assert.deepEqual(guardCommit({ root, profile }).code, 1)
  const refused = spawnSync(process.execPath, [CLI, 'guard', 'pre-push', '--root', root], {
    input: `refs/heads/x ${SHA} refs/heads/main ${ZERO}\n`,
    encoding: 'utf8'
  })
  assert.equal(refused.status, 1)
  assert.match(refused.stderr, /Never push to main directly/)
  assert.equal(guardPush({ stdin: `refs/heads/x ${SHA} refs/heads/x ${ZERO}`, profile }).code, 0)
})

test('the pre-push hook refuses a push to a protected branch and a deletion before it runs anything else', () => {
  const { root, git } = repository('develop')
  const remote = mkdtempSync(join(tmpdir(), 'git-guards-remote-'))
  dirs.push(remote)
  execFileSync('git', ['init', '--quiet', '--bare', remote])
  writeFileSync(join(root, 'a.txt'), 'a')
  git('add', '.')
  git('commit', '--quiet', '-m', 'root')
  git('remote', 'add', 'origin', remote)
  git('checkout', '--quiet', '-b', 'feature/x')
  const toProtected = git('push', 'origin', 'feature/x:main')
  assert.notEqual(toProtected.status, 0)
  assert.match(toProtected.stderr, /Never push to main directly/)
  assert.equal(
    git('push', '--no-verify', 'origin', 'feature/x:old').status,
    0,
    'the setup of the test, without the hook'
  )
  const deletion = git('push', 'origin', ':old')
  assert.match(deletion.stderr, /Never delete a remote branch \(old\)/)
})

test('the pre-push hook given the arguments Git gives it (the remote name and address) runs the gate on the refs of standard input', () => {
  const { root } = repository('develop')
  const result = spawnSync('sh', [join(HOOKS, 'pre-push'), 'origin', 'https://example.test/repo.git'], {
    cwd: root,
    input: '',
    encoding: 'utf8'
  })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /pre-push: no check needed, the push changes no file/)
})

test('a push from a linked worktree runs the gate without the Git variables of the hook, so a test that runs Git in its own folder leaves the repository alone', () => {
  // Git runs the hook of a linked worktree with GIT_DIR=<repo>/.git/worktrees/<name>; a step that kept it and ran `git init` in another folder
  // made the repository bare, and one that set core.hooksPath rewrote the repository's hooks (I-8)
  const elsewhere = mkdtempSync(join(tmpdir(), 'git-guards-elsewhere-'))
  const remote = mkdtempSync(join(tmpdir(), 'git-guards-remote-'))
  dirs.push(elsewhere, remote)
  const step = 'cd "$1" && git init --quiet && git config core.hooksPath harness/tools/git-hooks'
  const { root, git } = repository('develop', {
    adapters: { stacks: [], host: 'github' },
    gate: { steps: [{ label: 'tests', run: [['sh', '-c', step, 'sh', elsewhere]] }] }
  })
  execFileSync('git', ['init', '--quiet', '--bare', remote])
  writeFileSync(join(root, 'a.txt'), 'a')
  git('add', '.')
  git('commit', '--quiet', '-m', 'root')
  git('remote', 'add', 'origin', remote)
  assert.equal(
    git('push', '--quiet', '--no-verify', 'origin', 'develop').status,
    0,
    'the setup of the test, without the hook'
  )

  const worktree = join(root, '.claude', 'worktrees', 'w')
  mkdirSync(join(root, '.claude', 'worktrees'), { recursive: true })
  git('worktree', 'add', '--quiet', '-b', 'bugfix/I-1-x', worktree)
  const inWorktree = (...args) =>
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: worktree, encoding: 'utf8' })
  writeFileSync(join(worktree, 'b.txt'), 'b')
  inWorktree('add', 'b.txt')
  inWorktree('commit', '--quiet', '-m', 'change', '-m', 'Plan: I-1')

  const pushed = inWorktree('push', '--quiet', 'origin', 'bugfix/I-1-x')
  assert.equal(pushed.status, 0, pushed.stderr)
  assert.equal(git('config', 'core.bare').stdout.trim(), 'false')
  assert.equal(git('config', 'core.hooksPath').stdout.trim(), HOOKS)
  assert.equal(
    spawnSync('git', ['config', 'core.hooksPath'], { cwd: elsewhere, encoding: 'utf8' }).stdout.trim(),
    'harness/tools/git-hooks',
    'the step acted on its own folder'
  )
})

test('a hook installed from the main checkout runs the tools of the linked worktree that pushes, so the worktree is checked against its own core', () => {
  const main = mkdtempSync(join(tmpdir(), 'git-guards-main-'))
  dirs.push(main)
  const git = (cwd, ...args) =>
    spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' })
  const stub = (label) => `process.stderr.write('tools of ${label}\\n')\n`
  git(main, 'init', '--quiet', '--initial-branch', 'develop')
  mkdirSync(join(main, 'tools', 'git-hooks'), { recursive: true })
  for (const hook of ['pre-push', 'pre-commit']) copyFileSync(join(HOOKS, hook), join(main, 'tools', 'git-hooks', hook))
  writeFileSync(join(main, 'tools', 'harness.mjs'), stub('main'))
  git(main, 'add', '.')
  git(main, 'commit', '--quiet', '-m', 'root')
  const worktree = join(main, 'linked')
  assert.equal(git(main, 'worktree', 'add', '--quiet', '-b', 'feature/x', worktree).status, 0)
  writeFileSync(join(worktree, 'tools', 'harness.mjs'), stub('worktree'))
  const run = (cwd, hook) =>
    spawnSync('sh', [join(main, 'tools', 'git-hooks', hook)], { cwd, input: '', encoding: 'utf8' })
  assert.match(run(worktree, 'pre-push').stderr, /tools of worktree/)
  assert.match(run(worktree, 'pre-commit').stderr, /tools of worktree/)
  assert.match(run(main, 'pre-push').stderr, /tools of main/)
})

test('the commits of a task’s branch must carry its Plan line; a merge, a branch with no id and a longer id do not count (I-61)', () => {
  const commit = (short, message) => ({ short, message })
  const ok = commit('a1', 'feat: x\n\nPlan: 2.1')
  assert.equal(planLineRefusal({ branch: 'feature/2.1-x', commits: [ok] }), null)
  assert.equal(planLineRefusal({ branch: 'bugfix/I-59-x', commits: [commit('b', 'x\n\nPlan: I-59')] }), null)
  assert.equal(planLineRefusal({ branch: 'feature/2.1a-x', commits: [commit('b', 'x\n\nPlan: 2.1a, 2.1')] }), null)
  assert.equal(planLineRefusal({ branch: 'docs/flow-6-step-13-end', commits: [commit('c', 'no line')] }), null)
  assert.equal(planLineRefusal({ branch: 'feature/2.1-x', commits: [] }), null)
  const refused = planLineRefusal({
    branch: 'feature/2.1-x',
    commits: [ok, commit('b2', 'claim'), commit('c3', 'x\n\nPlan: 2.11'), commit('d4', 'Plan: I-2.1')]
  })
  assert.match(refused, /^The commits b2, c3, d4 of feature\/2\.1-x have no "Plan: 2\.1" line/)
  assert.match(refused, /fails the off-plan check of every other pull request/)
})

test('the pre-push guard reads the commits a push adds on a task’s branch, and lets a push with the line through', () => {
  const { root, git } = repository('develop')
  const remote = mkdtempSync(join(tmpdir(), 'git-guards-remote-'))
  dirs.push(remote)
  execFileSync('git', ['init', '--quiet', '--bare', remote])
  writeFileSync(join(root, 'a.txt'), 'a')
  git('add', '.')
  git('commit', '--quiet', '-m', 'root')
  git('remote', 'add', 'origin', remote)
  git('push', '--quiet', '--no-verify', 'origin', 'develop')
  git('fetch', '--quiet', 'origin')
  git('checkout', '--quiet', '-b', 'feature/1.1-x')
  git('commit', '--quiet', '--allow-empty', '-m', 'chore(plan): claim task 1.1')
  const sha = () => git('rev-parse', 'HEAD').stdout.trim()
  const zero = '0'.repeat(40)
  const push = (remoteSha) =>
    guardPush({ stdin: `refs/heads/feature/1.1-x ${sha()} refs/heads/feature/1.1-x ${remoteSha}`, profile, root })
  const refused = push(zero)
  assert.equal(refused.code, 1)
  assert.match(refused.message, /no "Plan: 1\.1" line/)
  git('commit', '--quiet', '--amend', '--allow-empty', '-m', 'chore(plan): claim task 1.1', '-m', 'Plan: 1.1')
  assert.equal(push(zero).code, 0)
  // A push to a remote branch that exists reads only what it adds
  const tip = sha()
  git('commit', '--quiet', '--allow-empty', '-m', 'second commit with no line')
  assert.equal(push(tip).code, 1)
  assert.equal(push(zero).code, 1)
  // With no integration branch on the remote the guard cannot say, and lets the push through
  git('update-ref', '-d', 'refs/remotes/origin/develop')
  assert.equal(push(zero).code, 0)
})
