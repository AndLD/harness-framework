// The GitHub host adapter's remote state (task 5.8): the file of another repository and its pull requests, through the gh seam.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeObstacle, openPullRequests, remoteFile, remotePullRequests } from './remote.mjs'

const answer = (stdout, status = 0, stderr = '') => ({ status, stdout, stderr })
const file = (text) => JSON.stringify({ encoding: 'base64', content: Buffer.from(text).toString('base64') })

test('a file of the default branch is read through the contents API and decoded', () => {
  const seen = []
  const read = remoteFile({
    slug: 'acme/app',
    path: 'harness.lock.json',
    cli: (args) => (seen.push(args), answer(file('{"version":"1.0.0"}')))
  })
  assert.deepEqual(read, { found: true, text: '{"version":"1.0.0"}' })
  assert.deepEqual(seen[0], ['api', 'repos/acme/app/contents/harness.lock.json'])
})

test('a missing file is not an error; any other failure is returned, not thrown', () => {
  assert.deepEqual(remoteFile({ slug: 'a/b', path: 'x', cli: () => answer('', 1, 'gh: Not Found (HTTP 404)') }), {
    found: false
  })
  assert.deepEqual(remoteFile({ slug: 'a/b', path: 'x', cli: () => answer('', 1, 'gh: Bad credentials (HTTP 401)') }), {
    found: false,
    error: 'gh: Bad credentials (HTTP 401)'
  })
  assert.match(remoteFile({ slug: 'a/b', path: 'x', cli: () => answer('<html>') }).error, /answered no JSON/)
  assert.deepEqual(remoteFile({ slug: 'a/b', path: 'x', cli: () => answer(JSON.stringify([{ name: 'dir' }])) }), {
    found: false,
    error: 'not a file'
  })
})

test('the pull requests that mention a text come back with their state in lower case', () => {
  const seen = []
  const list = JSON.stringify([
    { number: 7, title: 'chore: take 1.0.0', url: 'https://github.com/acme/app/pull/7', state: 'OPEN' },
    { number: 5, title: 'chore: take 0.9.0', url: 'https://github.com/acme/app/pull/5', state: 'MERGED' }
  ])
  const found = remotePullRequests({ slug: 'acme/app', text: '1.0.0', cli: (args) => (seen.push(args), answer(list)) })
  assert.deepEqual(
    found.pullRequests.map((pr) => [pr.number, pr.state]),
    [
      [7, 'open'],
      [5, 'merged']
    ]
  )
  assert.deepEqual(seen[0].slice(0, 7), ['pr', 'list', '--repo', 'acme/app', '--state', 'all', '--search'])
  assert.equal(seen[0][7], '1.0.0')
  assert.deepEqual(remotePullRequests({ slug: 'a/b', text: 'x', cli: () => answer('', 1, 'no access') }), {
    pullRequests: [],
    error: 'no access'
  })
  assert.match(remotePullRequests({ slug: 'a/b', text: 'x', cli: () => answer('nope') }).error, /answered no JSON/)
})

const green = [
  { name: 'verify', status: 'COMPLETED', conclusion: 'SUCCESS' },
  { name: 'pr-title', status: 'COMPLETED', conclusion: 'SUCCESS' }
]
const pr = (fields) => ({
  isDraft: false,
  mergeable: 'MERGEABLE',
  mergeStateStatus: 'CLEAN',
  statusCheckRollup: green,
  autoMergeRequest: { enabledBy: { login: 'a' } },
  commits: [{ authors: [{ login: 'andrii' }] }],
  ...fields
})

test('why a pull request does not merge: a conflict, a run waiting, a red check, none or running checks, behind, held for approval, blocked, ready', () => {
  const code = (fields) => mergeObstacle(pr(fields)).code
  assert.equal(code({ isDraft: true }), 'draft')
  assert.equal(code({ mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY', statusCheckRollup: [] }), 'conflict')
  assert.match(mergeObstacle(pr({ mergeStateStatus: 'DIRTY' })).text, /starts no checks.*harness branch update/)
  assert.equal(
    code({ statusCheckRollup: [{ name: 'verify', status: 'COMPLETED', conclusion: 'ACTION_REQUIRED' }] }),
    'approval'
  )
  assert.equal(code({ statusCheckRollup: [{ name: 'verify', status: 'COMPLETED', conclusion: 'FAILURE' }] }), 'red')
  assert.equal(code({ statusCheckRollup: [] }), 'no-checks')
  assert.equal(code({ statusCheckRollup: [{ name: 'verify', status: 'IN_PROGRESS', conclusion: '' }] }), 'running')
  assert.equal(code({ mergeStateStatus: 'BEHIND' }), 'behind')
  assert.equal(code({ mergeStateStatus: 'BLOCKED' }), 'blocked')
  assert.equal(code({ autoMergeRequest: null }), 'no-auto-merge')
  assert.equal(code({}), 'ready')
})

test("a green pull request held after the bot's own commit is told apart from one that the rules hold otherwise", () => {
  const botLast = {
    mergeStateStatus: 'BLOCKED',
    commits: [{ authors: [{ login: 'andrii' }] }, { authors: [{ login: 'github-actions[bot]' }] }]
  }
  const held = mergeObstacle(pr(botLast))
  assert.equal(held.code, 'bot-update')
  assert.match(held.text, /I-58.*waits for the owner/)
  assert.equal(
    mergeObstacle(
      pr({ ...botLast, commits: [{ authors: [{ login: 'github-actions[bot]' }] }, { authors: [{ login: 'andrii' }] }] })
    ).code,
    'blocked'
  )
})

test('the open record pull requests of a flow are those that name it, each read whole, and a failure is returned', () => {
  const calls = []
  const cli = (args) => {
    calls.push(args.join(' '))
    if (args[1] === 'list')
      return answer(
        JSON.stringify([
          { number: 7, title: 'docs(plan): flow 6, step 2 is done', url: 'u7', headRefName: 'docs/flow-6-step-2' },
          { number: 8, title: 'fix: unrelated', url: 'u8', headRefName: 'bugfix/I-1-x' },
          { number: 9, title: 'docs(plan): flow 60, step 1', url: 'u9', headRefName: 'docs/flow-60-step-1' },
          { number: 10, title: 'chore: record', url: 'u10', headRefName: 'docs/flow-6-step-3' }
        ])
      )
    return answer(
      JSON.stringify({
        number: Number(args[2]),
        title: `t${args[2]}`,
        url: `u${args[2]}`,
        ...pr({ mergeable: 'CONFLICTING', statusCheckRollup: [] })
      })
    )
  }
  const found = openPullRequests({ flow: 6, cli })
  assert.deepEqual(
    found.pullRequests.map((each) => [each.number, each.code]),
    [
      [7, 'conflict'],
      [10, 'conflict']
    ]
  )
  assert.equal(
    calls.filter((call) => call.startsWith('pr view')).length,
    2,
    'only the pull requests of the flow are read whole'
  )
  assert.match(openPullRequests({ flow: 6, slug: 'a/b', cli: () => answer('', 1, 'no gh') }).error, /no gh/)
})
