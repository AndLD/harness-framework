import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { isDocumentationOnly } from './changes.mjs'
import { changedFiles, planPush, rangesOfPush, runGate, UNREADABLE, withoutRepositoryEnv } from './gate.mjs'
import { STACKS } from './stacks.mjs'

const profile = (overrides = {}) => ({
  branches: { production: 'main', integration: 'develop' },
  coveragePackages: ['api', 'client', 'mcp'],
  adapters: { stacks: ['node-ts'], host: 'github' },
  gate: {
    outside: ['.github/**'],
    isolated: ['scripts/**', 'docs/**', 'harness/**', 'harness.lock.json'],
    needs: { database: ['api'] },
    prepare: { database: 'scripts/database.mjs' },
    steps: [
      { label: 'script tests', run: [['npm', 'run', 'test:scripts']], when: ['scripts/**'] },
      {
        label: 'generated files are up to date',
        run: [['npm', 'run', 'generate']],
        unlessOnly: ['mcp/**', 'scripts/**'],
        diff: ['api/openapi.json'],
        hint: 'Commit the regenerated files first'
      }
    ]
  },
  ...overrides
})
const plan = (files, overrides) => planPush(files, { profile: profile(overrides), exists: () => true })
const labels = (result) => [...new Set(result.steps.map((step) => step.label))]

test('a push that changes no file runs nothing (the empty claim push)', () => {
  assert.equal(plan([]).skip, 'the push changes no file')
  assert.equal(plan(['', '']).skip, 'the push changes no file')
})

test('a push that changes only Markdown runs the documentation checks and no code check', () => {
  const result = plan(['docs/profile.md', 'README.md'])
  assert.equal(result.skip, null)
  assert.deepEqual(result.steps, [{ label: 'documentation checks', command: 'harness', args: ['check', 'all'] }])
  assert.match(result.note, /only documentation/)
})

test('a push that changes code and Markdown runs the documentation checks too, first', () => {
  const result = plan(['README.md', 'client/src/a.ts'])
  assert.equal(result.steps[0].label, 'documentation checks')
  assert.ok(labels(result).includes('typecheck client'))
  assert.ok(!labels(plan(['client/src/a.ts'])).includes('documentation checks'))
})

test('one package: the checks of that package only, and the steps of the project that apply', () => {
  const result = plan(['client/src/a.ts'])
  assert.ok(!labels(result).some((label) => /api|mcp/.test(label)))
  assert.ok(labels(result).includes('generated files are up to date'))
  assert.ok(
    !labels(plan(['mcp/src/a.ts'])).includes('generated files are up to date'),
    'a change that stays in mcp cannot make them stale'
  )
  assert.ok(labels(plan(['scripts/a.mjs'])).includes('script tests'))
  assert.ok(!labels(plan(['client/src/a.ts'])).includes('script tests'))
})

test('a project step with commands and a diff check expands into them, the diff check carrying its hint', () => {
  const steps = plan(['api/src/a.ts']).steps.filter((step) => step.label === 'generated files are up to date')
  assert.deepEqual(
    steps.map((step) => [step.command, ...step.args].join(' ')),
    ['npm run generate', 'git diff --exit-code -- api/openapi.json']
  )
  assert.equal(steps[1].hint, 'Commit the regenerated files first')
})

test('the steps of a package that needs a database carry the need, and the others do not', () => {
  const steps = plan(['api/src/a.ts', 'client/src/b.ts']).steps
  assert.ok(steps.filter((step) => step.package === 'api').every((step) => step.need === 'database'))
  assert.ok(steps.filter((step) => step.package === 'client').every((step) => !step.need))
  assert.ok(steps.some((step) => step.need === 'database'))
})

test('files outside the gate need no check, and isolated ones no full run', () => {
  const outside = plan(['.github/workflows/ci.yml'])
  assert.equal(outside.skip, null)
  assert.deepEqual(
    outside.steps.map((step) => step.label),
    []
  )
  assert.ok(!labels(plan(['scripts/a.mjs'])).includes('typecheck'))
  assert.ok(labels(plan(['lib/a.ts'])).includes('typecheck'))
})

test('the gate and CI agree on what is documentation only: one rule', () => {
  const cases = [
    ['README.md', 'docs/plan.md'],
    ['harness/core/method/method.md'],
    ['README.md', 'api/src/x.ts'],
    ['.github/workflows/ci.yml'],
    ['docs/profile.md', 'package.json']
  ]
  for (const files of cases) {
    const result = plan(files)
    const onlyDocumentation = result.steps.every((step) => step.label === 'documentation checks')
    assert.equal(onlyDocumentation && result.steps.length > 0, isDocumentationOnly(files), files.join(', '))
  }
  const patterns = ['**/*.md', 'docs/**']
  const withDocsFolder = plan(['docs/report/chart.svg'], { checks: { documentationPaths: patterns } })
  assert.deepEqual(labels(withDocsFolder), ['documentation checks'])
})

// Two stacks: the node-ts preset for the client and a stand-in for a second stack, each owning its folders
const second = {
  manifest: { roles: { 'local-gate-plan': { module: 'gate.mjs' } } },
  modules: {
    'gate.mjs': {
      plan: ({ files, packages }) => ({
        steps: [{ label: `second stack ${packages.join(',')}`, command: 'check', args: files }],
        coveragePackages: []
      })
    }
  }
}

test('with two stacks each changed file goes to the stack that owns it, and a file no stack owns to none', () => {
  const two = {
    adapters: {
      stacks: [
        { adapter: 'node-ts', packages: ['client'] },
        { adapter: 'second', packages: ['service'] }
      ],
      host: 'github'
    },
    coveragePackages: ['client', 'service']
  }
  const stacks = { 'node-ts': STACKS['node-ts'], second }
  const run = (files) => planPush(files, { profile: profile(two), stacks, exists: () => true })

  const client = run(['client/src/a.ts'])
  assert.ok(labels(client).includes('typecheck client'))
  assert.ok(!labels(client).some((label) => label.startsWith('second')))

  const service = run(['service/app.py'])
  const own = service.steps.find((step) => step.label.startsWith('second'))
  assert.deepEqual(
    [own.label, own.args],
    ['second stack service', ['service/app.py']],
    'the second stack plans for its folder and its files only'
  )
  assert.ok(!labels(service).some((label) => /client/.test(label)))

  const both = run(['client/src/a.ts', 'service/app.py'])
  assert.ok(labels(both).includes('typecheck client') && labels(both).includes('second stack service'))
  assert.ok(
    !run(['package-lock.json']).steps.some(
      (step) => step.label.includes('typecheck') || step.label.startsWith('second')
    ),
    'a root file is no stack’s'
  )
})

test('rangesOfPush reads the refs of a push: new branches against the integration branch, deletions skipped', () => {
  const zero = '0'.repeat(40)
  const stdin = [
    `refs/heads/a aaaa refs/heads/a ${zero}`,
    `refs/heads/b bbbb refs/heads/b cccc`,
    `refs/heads/c ${zero} refs/heads/c dddd`,
    ''
  ].join('\n')
  assert.deepEqual(rangesOfPush(stdin, 'develop'), ['origin/develop..aaaa', 'cccc..bbbb'])
  assert.deepEqual(rangesOfPush('', 'develop'), [])
})

const dirs = []
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

test('the files of a push come from Git, and a range that cannot be read makes the gate run everything', () => {
  const root = mkdtempSync(join(tmpdir(), 'gate-git-'))
  dirs.push(root)
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, encoding: 'utf8' }).trim()
  git('init', '--quiet', '--initial-branch', 'develop')
  writeFileSync(join(root, 'a.txt'), 'a')
  git('add', '.')
  git('commit', '--quiet', '-m', 'one')
  const first = git('rev-parse', 'HEAD')
  mkdirSync(join(root, 'src'))
  writeFileSync(join(root, 'src', 'b.ts'), 'b')
  git('add', '.')
  git('commit', '--quiet', '-m', 'two')
  assert.deepEqual(changedFiles(root, [`${first}..HEAD`]), ['src/b.ts'])
  assert.deepEqual(changedFiles(root, [`${'f'.repeat(40)}..HEAD`]), [UNREADABLE])
})

// The run of a plan, with the steps' processes and the project's preparation stood in for
function gateRun({ results = {}, prepare, verbose = false, text = '' }) {
  const root = mkdtempSync(join(tmpdir(), 'gate-run-'))
  dirs.push(root)
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, stdio: 'pipe' })
  mkdirSync(join(root, 'api', 'src'), { recursive: true })
  writeFileSync(join(root, 'api', 'src', 'a.ts'), 'a')
  git('init', '--quiet', '--initial-branch', 'develop')
  git('add', '.')
  git('commit', '--quiet', '-m', 'start')
  const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  writeFileSync(join(root, 'api', 'src', 'b.ts'), 'b')
  git('add', '.')
  git('commit', '--quiet', '-m', 'change')
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  const ran = []
  const out = []
  const err = []
  const files = []
  const run = (step, _root, _env, { file } = {}) => {
    if (file) {
      files.push(file)
      writeFileSync(file, text)
    }
    ran.push(`${step.command} ${step.args.join(' ')}`.trim())
    return results[step.command] ?? results[step.label] ?? 0
  }
  const promise = runGate({
    root,
    profile: profile(),
    stdin: `refs/heads/x ${head} refs/heads/x ${base}`,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    verbose,
    run,
    prepare
  })
  return promise.then((code) => ({ code, ran, out, err, files }))
}

test('a failing test fails the push with its exit code, names the step and runs nothing after it', async () => {
  const result = await gateRun({ results: { 'typecheck api': 0, 'lint api': 3 }, prepare: async () => ({}) })
  assert.equal(result.code, 3)
  assert.equal(result.err[0], 'pre-push: "lint api" failed')
  assert.ok(!result.ran.some((command) => command.includes('test:coverage') || command.includes('jest')))
})

test('a passing push runs every step in order, announcing each once', async () => {
  const result = await gateRun({ prepare: async () => ({ message: 'a database answers' }) })
  assert.equal(result.code, 0)
  assert.match(
    result.out[0],
    /pre-push: 1 changed file\(s\); checks: typecheck api, lint api, format changed files, tests related to 1 changed file\(s\) of api/
  )
  assert.ok(result.out.includes('a database answers'))
  assert.equal(result.out.at(-1), `pre-push: passed (${result.ran.length} step(s))`)
  assert.ok(!result.out.some((line) => line === 'pre-push: lint api'), 'a quiet gate does not announce the steps')
  assert.ok(
    result.files.length > 0 && result.files.length === result.ran.length,
    'every step wrote to a file of its own'
  )
  const loud = await gateRun({ verbose: true, prepare: async () => ({}) })
  assert.equal(loud.out.filter((line) => line === 'pre-push: lint api').length, 1)
  assert.deepEqual(loud.files, [], 'a verbose gate lets the steps print')
  assert.ok(!loud.out.some((line) => line.startsWith('pre-push: passed')))
  assert.ok(result.ran.at(-1).startsWith('git diff --exit-code'))
})

test('a failed step prints where its output is and its failing lines only, at most the cap, with the rest counted', async () => {
  const noise = Array.from({ length: 200 }, (_, index) => `ok line ${index}`)
  const failures = Array.from({ length: 60 }, (_, index) => `not ok ${index} - broke in a.test.mjs:${index}`)
  const result = await gateRun({
    results: { 'lint api': 2 },
    text: [...noise.slice(0, 100), ...failures, ...noise.slice(100)].join('\n'),
    prepare: async () => ({})
  })
  assert.equal(result.code, 2)
  assert.match(result.err[1], /^full output: .*lint-api\.log$/)
  const shown = result.err.slice(2, -1)
  assert.equal(shown.length, 40)
  assert.ok(shown.every((line) => line.startsWith('not ok')))
  assert.match(result.err.at(-1), /… 220 more line\(s\) in the file/)
  assert.equal(readFileSync(result.files.at(-1), 'utf8').split('\n').length, 260, 'the file holds everything')
})

test('the gate runs the quiet variant of a test step, and the plain one with --verbose', async () => {
  const quiet = await gateRun({ prepare: async () => ({}) })
  assert.ok(
    quiet.ran.some((command) => command.includes('--reporters=summary')),
    'the quiet variant ran'
  )
  const loud = await gateRun({ verbose: true, prepare: async () => ({}) })
  assert.ok(!loud.ran.some((command) => command.includes('--reporters=summary')), 'the plain command ran')
})

test('a need is prepared once, before the first step that has it; when the preparation stops the push, nothing runs', async () => {
  const prepared = []
  const passed = await gateRun({ prepare: async (need) => void prepared.push(need) })
  assert.equal(passed.code, 0)
  assert.deepEqual(prepared, ['database'])

  const stopped = await gateRun({
    prepare: async () => {
      throw new Error('start Docker Desktop, then push again')
    }
  })
  assert.equal(stopped.code, 1)
  assert.deepEqual(stopped.err, ['start Docker Desktop, then push again'])
  assert.ok(!stopped.ran.some((command) => command.includes('jest')), 'the tests did not run')
})

test('a failed diff check prints the hint of the step', async () => {
  const result = await gateRun({ results: { git: 1 }, prepare: async () => ({}) })
  assert.equal(result.code, 1)
  assert.equal(result.err.at(-1), 'Commit the regenerated files first')
  assert.ok(result.err.includes('pre-push: "generated files are up to date" failed'))
})

test('--dry-run prints the plan and runs nothing', async () => {
  const root = mkdtempSync(join(tmpdir(), 'gate-dry-'))
  dirs.push(root)
  mkdirSync(dirname(join(root, 'x')), { recursive: true })
  const ran = []
  const out = []
  const code = await runGate({
    root,
    profile: profile(),
    stdin: '',
    dryRun: true,
    out: (line) => out.push(line),
    err: () => {},
    run: (step) => ran.push(step)
  })
  assert.equal(code, 0)
  assert.deepEqual(ran, [])
  assert.match(out[0], /the push changes no file/)
})

test('the variables that point Git at a repository are left out of the environment of the steps, and the others kept', () => {
  const env = withoutRepositoryEnv({
    PATH: '/bin',
    GIT_DIR: '/repo/.git/worktrees/w',
    GIT_WORK_TREE: '/w',
    GIT_INDEX_FILE: '/repo/.git/worktrees/w/index',
    GIT_COMMON_DIR: '/repo/.git',
    GIT_OBJECT_DIRECTORY: '/repo/.git/objects',
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'core.bare',
    GIT_CONFIG_VALUE_0: 'true',
    GIT_AUTHOR_NAME: 't'
  })
  assert.deepEqual(env, { PATH: '/bin', GIT_AUTHOR_NAME: 't' })
})

test('a step of the gate started with the GIT_DIR of a linked worktree runs Git in its own folder and leaves the repository alone', async () => {
  const root = mkdtempSync(join(tmpdir(), 'gate-linked-'))
  const elsewhere = mkdtempSync(join(tmpdir(), 'gate-elsewhere-'))
  dirs.push(root, elsewhere)
  const git = (cwd, ...args) =>
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' }).trim()
  git(root, 'init', '--quiet', '--initial-branch', 'develop')
  git(root, 'config', 'core.hooksPath', 'tools/git-hooks')
  writeFileSync(join(root, 'a.txt'), 'a')
  git(root, 'add', '.')
  git(root, 'commit', '--quiet', '-m', 'start')
  const base = git(root, 'rev-parse', 'HEAD')
  const worktree = join(root, '.claude', 'worktrees', 'w')
  mkdirSync(dirname(worktree), { recursive: true })
  git(root, 'worktree', 'add', '--quiet', '-b', 'bugfix/x', worktree)
  writeFileSync(join(worktree, 'b.txt'), 'b')
  git(worktree, 'add', 'b.txt')
  git(worktree, 'commit', '--quiet', '-m', 'change')
  const head = git(worktree, 'rev-parse', 'HEAD')

  const err = []
  const code = await runGate({
    root: worktree,
    profile: {
      branches: { production: 'main', integration: 'develop' },
      adapters: { stacks: [] },
      gate: {
        steps: [
          {
            label: 'tests',
            run: [
              [
                'sh',
                '-c',
                'cd "$1" && git init --quiet && git config core.hooksPath harness/tools/git-hooks',
                'sh',
                elsewhere
              ]
            ]
          }
        ]
      }
    },
    stdin: `refs/heads/bugfix/x ${head} refs/heads/bugfix/x ${base}`,
    env: { ...process.env, GIT_DIR: git(worktree, 'rev-parse', '--absolute-git-dir') },
    out: () => {},
    err: (line) => err.push(line)
  })
  assert.equal(code, 0, err.join('\n'))
  assert.equal(git(root, 'config', 'core.bare'), 'false')
  assert.equal(git(root, 'config', 'core.hooksPath'), 'tools/git-hooks')
  assert.equal(
    git(elsewhere, 'config', 'core.hooksPath'),
    'harness/tools/git-hooks',
    'the step acted on its own folder'
  )
})

test('a push of the measurements of the flows alone runs the documentation checks and no code check, and a set list replaces the default', () => {
  const flows = { paths: { flows: 'docs/flows' } }
  const alone = plan(['docs/flows/usage.jsonl'], flows)
  assert.deepEqual(labels(alone), ['documentation checks'])
  assert.match(alone.note, /only documentation/)
  assert.notDeepEqual(
    labels(plan(['docs/flows/usage.jsonl'], { ...flows, checks: { documentationPaths: ['**/*.md'] } })),
    ['documentation checks']
  )
})
