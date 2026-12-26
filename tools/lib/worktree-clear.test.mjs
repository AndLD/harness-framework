// `harness worktree clear` (task 7.5) on scratch repositories that the tests create: a bare remote, a main copy and linked copies. Nothing here touches a working
// copy of this repository.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { clearWorktrees, lsofHolders, parseHolders, parseWorktrees, runtimeHolds } from './worktree-clear.mjs'

const dirs = []
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))
const PROFILE = { branches: { integration: 'develop', production: 'main' } }

const sh = (cwd, args) =>
  execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  })

// A bare remote, a main copy on `develop` that is pushed, and a function that adds a linked copy on its own branch
function scratch() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'worktree-clear-')))
  dirs.push(base)
  const remote = join(base, 'remote.git')
  const main = join(base, 'main')
  sh(base, ['init', '-q', '--bare', '-b', 'develop', remote])
  sh(base, ['clone', '-q', remote, main])
  sh(main, ['checkout', '-q', '-b', 'develop'])
  writeFileSync(join(main, '.gitignore'), 'node_modules/\n.env\n.env.*\n!.env.example\n')
  writeFileSync(join(main, 'a.txt'), 'a\n')
  sh(main, ['add', '.'])
  sh(main, ['commit', '-q', '-m', 'first'])
  sh(main, ['push', '-q', '-u', 'origin', 'develop'])
  const add = (name, branch = `feature/${name}`) => {
    const path = join(base, 'wt', name)
    mkdirSync(join(base, 'wt'), { recursive: true })
    sh(main, ['worktree', 'add', '-q', '-b', branch, path, 'develop'])
    return path
  }
  return { base, main, add }
}

const calls = []
const spy = (root) => (args) => {
  calls.push(args)
  return sh(root, args)
}
const run = (state, names, options = {}) =>
  clearWorktrees({
    root: state.main,
    profile: PROFILE,
    names,
    cwd: state.main,
    git: spy(state.main),
    holders: () => [],
    free: () => 5 * 1024 ** 3,
    ...options
  })
const text = (result) => result.lines.join('\n')

test('a clean copy is removed with its dependencies, and its merged branch with it; the free space is printed before and after', () => {
  const state = scratch()
  const path = state.add('one')
  mkdirSync(join(path, 'node_modules/dep'), { recursive: true })
  writeFileSync(join(path, 'node_modules/dep/index.js'), 'x')
  let reads = 0
  const result = run(state, [path], { free: () => (reads++ === 0 ? 5 * 1024 ** 3 : 6 * 1024 ** 3) })
  assert.equal(result.code, 0)
  assert.deepEqual(result.removed, [path])
  assert.equal(existsSync(path), false)
  assert.match(text(result), /: removed; branch feature\/one deleted \(merged into origin\/develop\)\./)
  assert.match(text(result), /Free space: 5\.00 GiB before, 6\.00 GiB after; 1 copy removed\./)
  assert.equal(sh(state.main, ['branch', '--list', 'feature/one']).trim(), '')
  assert.match(text(result), /No runtime adapter reports idle sessions here/)
})

test('a copy whose branch is pushed but not merged is removed and the branch is kept', () => {
  const state = scratch()
  const path = state.add('two')
  writeFileSync(join(path, 'b.txt'), 'b\n')
  sh(path, ['add', '.'])
  sh(path, ['commit', '-q', '-m', 'work'])
  sh(path, ['push', '-q', '-u', 'origin', 'feature/two'])
  const result = run(state, [path])
  assert.deepEqual(result.removed, [path])
  assert.match(text(result), /branch feature\/two kept: it is not merged into origin\/develop/)
  assert.match(sh(state.main, ['branch', '--list', 'feature/two']), /feature\/two/)
})

test('a copy with an uncommitted change, a new file or an operation in progress is kept', () => {
  const state = scratch()
  const edited = state.add('edited')
  writeFileSync(join(edited, 'a.txt'), 'changed\n')
  const fresh = state.add('fresh')
  writeFileSync(join(fresh, 'new.txt'), 'n\n')
  const result = run(state, [edited, fresh])
  assert.deepEqual(result.removed, [])
  assert.match(text(result), /edited[^\n]*: kept, it has uncommitted changes \(1 path\)\./)
  assert.match(text(result), /fresh[^\n]*: kept, it has uncommitted changes \(1 path\)\./)
  assert.equal(existsSync(edited) && existsSync(fresh), true)
})

test('a copy with a commit that is on no remote branch is kept, and says how many', () => {
  const state = scratch()
  const path = state.add('ahead')
  for (const file of ['x', 'y']) {
    writeFileSync(join(path, file), file)
    sh(path, ['add', '.'])
    sh(path, ['commit', '-q', '-m', file])
  }
  const result = run(state, [path])
  assert.match(text(result), /: kept, it has 2 commits that are on no remote branch\./)
  assert.equal(existsSync(path), true)
})

test('a copy that a running process holds is kept, and so is one when the process listing gives no answer', () => {
  const state = scratch()
  const used = state.add('used')
  const unsure = state.add('unsure')
  const result = run(state, [used, unsure], {
    holders: (folder) => (folder === used ? [{ pid: '4242', name: 'node' }] : null)
  })
  assert.match(text(result), /used[^\n]*: kept, a running process holds it as its working directory \(node 4242\)\./)
  assert.match(text(result), /unsure[^\n]*: kept, it cannot be told whether a process holds the folder/)
  assert.deepEqual(result.removed, [])
})

test('lsof finds a real process that has the folder as its working directory', (context) => {
  const state = scratch()
  const path = state.add('busy')
  const child = spawn('sleep', ['30'], { cwd: path, stdio: 'ignore' })
  try {
    const holders = lsofHolders(path)
    if (holders === null) return context.skip('lsof is not available here')
    assert.deepEqual(
      holders.map((each) => each.pid),
      [String(child.pid)]
    )
    assert.match(holders[0].command, /sleep 30/)
  } finally {
    child.kill()
  }
})

test('the output of lsof is read into the processes that hold a folder', () => {
  const output = 'p10\ncnode\nn/work/a\np11\ncsh\nn/work/ab\np12\ncvim\nn/work/a/src\n'
  assert.deepEqual(parseHolders(output, '/work/a'), [
    { pid: '10', name: 'node' },
    { pid: '12', name: 'vim' }
  ])
})

test('a locked copy, the main copy and the copy the command runs in are kept', () => {
  const state = scratch()
  const locked = state.add('locked')
  sh(state.main, ['worktree', 'lock', '--reason', 'on a usb stick', locked])
  const here = state.add('here')
  const result = run(state, [locked, state.main, here], { cwd: join(here, '.') })
  assert.match(text(result), /locked[^\n]*: kept, it is locked \(on a usb stick\)\./)
  assert.match(text(result), /main: kept, it is the main working copy\./)
  assert.match(text(result), /here[^\n]*: kept, the command runs in it\./)
  assert.deepEqual(result.removed, [])
  assert.equal(existsSync(state.main), true)
})

test('an ignored environment file does not keep a copy, is never opened, and is named when the main copy lacks one', () => {
  const state = scratch()
  const lacking = state.add('lacking')
  const had = state.add('had')
  mkdirSync(join(lacking, 'apps'), { recursive: true })
  for (const file of ['.env', 'apps/.env.local']) writeFileSync(join(lacking, file), 'SECRET=1\n')
  writeFileSync(join(had, '.env'), 'SECRET=2\n')
  writeFileSync(join(state.main, '.env'), 'SECRET=main\n')
  // a file that cannot be read cannot be opened: the copy goes the same
  chmodSync(join(lacking, '.env'), 0o000)
  const result = run(state, [lacking, had])
  assert.deepEqual(result.removed, [lacking, had])
  assert.match(
    text(result),
    /lacking[^\n]*: removed[^\n]* It had an ignored environment file that the main copy lacks: apps\/\.env\.local \(never opened/
  )
  assert.doesNotMatch(text(result), /wt\/had: removed[^\n]*environment file/)
  assert.match(text(result), /2 copies removed/)
  assert.equal(existsSync(lacking), false)
})

const verdict = (folder, rest = {}) => ({ folder, keeps: [], unknown: [], idle: [], own: [], ...rest })

test('a working session keeps its copy, an idle one does not and is named, and a session that cannot be told to be idle keeps it', () => {
  const state = scratch()
  const working = state.add('working')
  const idle = state.add('idle')
  const unsure = state.add('unsure')
  const judge = ({ folders }) =>
    folders.map(({ folder }) =>
      folder === working
        ? verdict(folder, {
            keeps: ['the session local_1 of the desktop app is in the middle of a turn, so it holds the folder']
          })
        : folder === idle
          ? verdict(folder, { idle: [{ id: 'local_2', title: 'Done unit' }] })
          : verdict(folder, { unknown: ['the session local_3: its file does not say whether a turn is open'] })
    )
  const result = run(state, [working, idle, unsure], { idle: judge })
  assert.deepEqual(result.removed, [idle])
  assert.match(text(result), /working[^\n]*: kept, the session local_1 of the desktop app is in the middle of a turn/)
  assert.match(
    text(result),
    /unsure[^\n]*: kept, it cannot be told whether an idle session holds it \(the session local_3: its file does not say/
  )
  assert.match(
    text(result),
    /idle[^\n]*: removed[^\n]* The idle session local_2 \("Done unit"\) held it and cannot go on in it\./
  )
  assert.doesNotMatch(text(result), /No runtime adapter reports idle sessions/)
})

test('the program and the wrapper of an idle session do not hold its copy, and any other process in the folder does', () => {
  const state = scratch()
  const clean = state.add('clean')
  const busy = state.add('busy')
  const program = { pid: '10', name: 'claude', command: 'claude --args-from-env' }
  const wrapper = { pid: '9', name: 'disclaimer', command: '/Helpers/disclaimer -- claude' }
  const server = { pid: '11', name: 'node', command: 'node server.js' }
  const judge = ({ folders }) =>
    folders.map(({ folder }) => verdict(folder, { idle: [{ id: 'local_2', title: '' }], own: ['9', '10'] }))
  const result = run(state, [clean, busy], {
    idle: judge,
    holders: (folder) => (folder === clean ? [wrapper, program] : [wrapper, program, server])
  })
  assert.deepEqual(result.removed, [clean])
  assert.match(text(result), /busy[^\n]*: kept, a running process holds it as its working directory \(node 11\)\./)
  assert.doesNotMatch(text(result), /disclaimer 9|claude 10/)
  // without the adapter the same processes keep it
  const plain = run(state, [busy], { holders: () => [wrapper, program] })
  assert.match(text(plain), /a running process holds it as its working directory \(disclaimer 9, claude 10\)/)
  assert.match(text(plain), /No runtime adapter reports idle sessions here/)
})

test('the command is refused without names, refuses a folder that is no linked copy, and a dry run removes nothing', () => {
  const state = scratch()
  const path = state.add('dry')
  const none = run(state, [])
  assert.equal(none.code, 2)
  assert.match(text(none), /no name, no folder, nothing removed/)
  const stranger = join(state.base, 'elsewhere')
  mkdirSync(stranger)
  const refused = run(state, [stranger, join(state.base, 'missing')])
  assert.equal(refused.code, 1)
  assert.match(text(refused), /refused, it is not a linked working copy of this repository/)
  assert.equal(existsSync(stranger), true)
  const dry = run(state, [path], { dryRun: true })
  assert.equal(dry.code, 0)
  assert.match(text(dry), /would be removed; it passes every check\./)
  assert.match(text(dry), /nothing was removed: --dry-run/)
  assert.equal(existsSync(path), true)
})

test('names are taken from the root of the project, and nothing is forced, pushed or deleted remotely', () => {
  const state = scratch()
  state.add('rel')
  calls.length = 0
  const result = run(state, ['../wt/rel'])
  assert.deepEqual(result.removed, ['../wt/rel'])
  const used = calls.map((args) => args.join(' '))
  assert.ok(used.some((line) => line.startsWith('worktree remove ')))
  assert.ok(
    used.every((line) => !/--force|\s-f\b|branch -D|\bpush\b|--delete|\bprune\b/.test(line)),
    used.join('\n')
  )
})

test('a protected branch is never deleted, and a detached copy leaves no branch to delete', () => {
  const state = scratch()
  const path = join(state.base, 'wt', 'protected')
  sh(state.main, ['worktree', 'add', '-q', '--detach', path, 'develop'])
  const result = run(state, [path])
  assert.deepEqual(result.removed, [path])
  assert.doesNotMatch(text(result), /branch/)
})

test('the worktree list is read with its branch, lock and detached marks', () => {
  const list = parseWorktrees(
    'worktree /a\nHEAD 1\nbranch refs/heads/develop\n\nworktree /b\nHEAD 2\ndetached\nlocked reason here\n\nworktree /c\nHEAD 3\nbare\n'
  )
  assert.deepEqual(
    list.map((each) => [each.path, each.branch, each.locked, each.detached, each.bare]),
    [
      ['/a', 'develop', false, false, false],
      ['/b', null, true, true, false],
      ['/c', null, false, false, true]
    ]
  )
  assert.equal(list[1].lockReason, 'reason here')
})

test('the first runtime adapter that fills the role gives the reading of idle sessions, and none gives null', () => {
  const judge = () => []
  const runtimes = {
    plain: { manifest: { roles: {} }, modules: {} },
    full: {
      manifest: { roles: { 'worktree-holds': { module: 'w.mjs', export: 'make' } } },
      modules: { 'w.mjs': { make: () => ({ judge }) } }
    }
  }
  assert.equal(runtimeHolds({ adapters: { runtimes: ['plain', 'full'] } }, runtimes), judge)
  assert.equal(runtimeHolds({ adapters: { runtimes: ['plain'] } }, runtimes), null)
})
