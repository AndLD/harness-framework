import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { checkValues } from '../../../tools/lib/values.mjs'
import { auditCi, isPinned } from './ci-audit.mjs'
import { renderTemplate, renderWorkflow } from './templates.mjs'
import { readJobNames, readTriggers } from './workflows.mjs'

const profile = {
  adapters: { stacks: ['x'], host: 'github' },
  branches: { production: 'prod', integration: 'dev' },
  requiredChecks: ['verify', 'pr-title'],
  coveragePackages: ['alpha', 'beta'],
  release: { versionFiles: ['package.json'] },
  checks: { roleOnlyPaths: ['.github/workflows/*'] }
}

const dirs = []
after(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

function rendered(options) {
  const root = mkdtempSync(join(tmpdir(), 'github-templates-'))
  dirs.push(root)
  mkdirSync(join(root, '.github', 'workflows'), { recursive: true })
  writeFileSync(join(root, '.github', 'workflows', 'ci.yml'), renderWorkflow('ci.yml', profile, options))
  writeFileSync(join(root, '.github', 'workflows', 'release.yml'), renderWorkflow('release.yml', profile))
  return root
}

test('a value is written as it is, a list joined, and a missing value is an error', () => {
  assert.equal(renderTemplate('a <%= x.y %> b <%= list %>', { x: { y: 1 }, list: ['p', 'q'] }), 'a 1 b p, q')
  assert.throws(() => renderTemplate('<%= nothing.here %>', {}), /needs a value for "nothing\.here"/)
})

test('the CI template triggers on the protected branches and defines the required checks of the profile', () => {
  const root = rendered({ jobs: ['static', 'tests'] })
  assert.deepEqual(
    readTriggers(root).map(({ event, branches }) => [event, branches]),
    [
      ['pull_request', ['dev', 'prod']],
      ['push', ['dev', 'prod']]
    ]
  )
  const jobs = readJobNames(root).map(({ name }) => name)
  for (const check of profile.requiredChecks) {
    assert.ok(jobs.includes(check), check)
  }
})

test('the rendered workflows pass `harness check values`: no branch outside a trigger, no literal list of the coverage packages', () => {
  const root = rendered({ jobs: ['static', 'tests'] })
  const files = ['.github/workflows/ci.yml', '.github/workflows/release.yml']
  assert.deepEqual(checkValues({ root, profile, files }).problems, [])
})

test('the aggregator needs the jobs of the stack, and the template refuses a render without them', () => {
  const ci = renderWorkflow('ci.yml', profile, { jobs: ['static', 'tests'] })
  assert.match(ci, /needs: \[changes, documentation, static, tests\]/)
  assert.throws(() => renderWorkflow('ci.yml', profile), /needs a value for "jobs"/)
})

test('the documentation checks are a job of their own that runs on every change, and the aggregator expects it to succeed', () => {
  const ci = renderWorkflow('ci.yml', profile, { jobs: ['static'] })
  const job = ci.match(/^ {2}documentation:\n([\s\S]*?)\n\n/m)?.[1] ?? ''
  assert.match(job, /run: node .*harness\.mjs check all/)
  assert.doesNotMatch(job, /^ {4}(needs|if):/m, 'not skipped with the code jobs')
  assert.match(
    ci,
    /if \.key == "changes" or \.key == "documentation" or \$code == "true" then "success" else "skipped"/
  )
})

test('the pull-request title check takes the commit types, and the release reads the version file of the profile', () => {
  assert.match(
    renderWorkflow('ci.yml', profile, { jobs: ['t'] }),
    /\^\(feat\|fix\|refactor\|test\|docs\|chore\|perf\|ci\)/
  )
  assert.match(renderWorkflow('release.yml', profile), /require\('\.\/package\.json'\)/)
})

test('every action of the workflow templates is pinned to a full commit, with its version in a comment', () => {
  const texts = [
    renderWorkflow('ci.yml', profile, { jobs: ['t'] }),
    renderWorkflow('release.yml', profile),
    renderWorkflow('update-branches.yml', profile)
  ]
  const uses = texts.flatMap((text) => text.match(/uses: .*/g) ?? [])
  assert.ok(uses.length > 0)
  for (const line of uses) {
    assert.ok(isPinned(line.split(/\s+/)[1]), line)
    assert.match(line, / # v\d+\.\d+\.\d+$/, line)
  }
})

test('the workflow templates grant read at the top and write only on the job, so the security probe on permissions finds nothing', () => {
  const files = [
    { path: 'ci.yml', text: renderWorkflow('ci.yml', profile, { jobs: ['t'] }) },
    { path: 'release.yml', text: renderWorkflow('release.yml', profile) },
    { path: 'update-branches.yml', text: renderWorkflow('update-branches.yml', profile) }
  ]
  assert.deepEqual(
    auditCi({ files }).filter(({ probe }) => probe === 'S3-001'),
    []
  )
  const update = files[2].text
  assert.match(update, /\npermissions:\n {2}contents: read\n\njobs:/)
  assert.match(
    update,
    /runs-on: ubuntu-latest\n {4}permissions:\n {6}contents: write\n {6}pull-requests: write\n {6}actions: write\n/
  )
})
