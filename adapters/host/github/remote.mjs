// The GitHub host adapter's remote state (design §4.3, role "remote-state", task 5.8): what a flow may read of another repository without a clone of it: a file
// of its default branch and its pull requests. Every function takes `slug` (owner/name) and the `cli(args, input) → { status, stdout, stderr }` seam that tests
// replace. A failure is returned as `error`, not thrown: the status of a step then says the repository cannot be read from here.
import { runGh } from './protect.mjs'

const NOT_FOUND = /\b404\b|not found/i

/**
 * A file of the default branch of `slug`.
 * @returns {{ found: boolean, text?: string, error?: string }} `found: false` without `error` is a repository without that file
 */
export function remoteFile({ slug, path, cli = (args, input) => runGh(args, input) }) {
  const answer = cli(['api', `repos/${slug}/contents/${path}`], undefined)
  if (answer.status !== 0) {
    const said = (answer.stderr || answer.stdout || '').trim()
    return NOT_FOUND.test(said) ? { found: false } : { found: false, error: said || `gh api exited ${answer.status}` }
  }
  try {
    const file = JSON.parse(answer.stdout)
    if (file.encoding !== 'base64' || typeof file.content !== 'string') return { found: false, error: 'not a file' }
    return { found: true, text: Buffer.from(file.content, 'base64').toString('utf8') }
  } catch (error) {
    return { found: false, error: `gh api answered no JSON (${error.message})` }
  }
}

/**
 * The pull requests of `slug` (open, merged and closed) that mention `text`, newest first.
 * @returns {{ pullRequests: { number: number, title: string, url: string, state: 'open' | 'merged' | 'closed' }[], error?: string }}
 */
export function remotePullRequests({ slug, text, cli = (args, input) => runGh(args, input) }) {
  const answer = cli(
    [
      'pr',
      'list',
      '--repo',
      slug,
      '--state',
      'all',
      '--search',
      text,
      '--limit',
      '20',
      '--json',
      'number,title,url,state'
    ],
    undefined
  )
  if (answer.status !== 0)
    return {
      pullRequests: [],
      error: (answer.stderr || answer.stdout || '').trim() || `gh pr list exited ${answer.status}`
    }
  try {
    return {
      pullRequests: JSON.parse(answer.stdout).map((pr) => ({
        number: pr.number,
        title: pr.title,
        url: pr.url,
        state: String(pr.state).toLowerCase()
      }))
    }
  } catch (error) {
    return { pullRequests: [], error: `gh pr list answered no JSON (${error.message})` }
  }
}

const BOT = /\[bot\]$|^github-actions$/i
const RED = ['FAILURE', 'CANCELLED', 'TIMED_OUT', 'STARTUP_FAILURE', 'ERROR']

/**
 * Why a pull request does not merge, from what the host says of it (the fields of `gh pr list --json`): `{ code, text }`. In the order of what stops it first: a
 * draft; a conflict (the host starts no checks on a pull request in conflict, so auto-merge never fires); a run that waits for approval; a red check; checks
 * that are still running, or none at all; a branch behind the integration branch; a green pull request that the host holds for a person's approval after
 * the bot's own commit (the ruleset's extra approval for unattributed changes, issue I-58); a green one that the rules hold otherwise; one that waits for
 * auto-merge, or that has none turned on.
 */
export function mergeObstacle(pr) {
  const checks = pr.statusCheckRollup ?? []
  const conclusion = (check) => String(check.conclusion ?? check.state ?? '').toUpperCase()
  const red = checks.filter((check) => RED.includes(conclusion(check)))
  const waiting = checks.filter((check) => conclusion(check) === 'ACTION_REQUIRED')
  const running = checks.filter(
    (check) => (check.status && check.status !== 'COMPLETED') || conclusion(check) === 'PENDING'
  )
  const name = (check) => check.name ?? check.context
  if (pr.isDraft) return { code: 'draft', text: 'it is a draft' }
  if (pr.mergeable === 'CONFLICTING' || pr.mergeStateStatus === 'DIRTY')
    return {
      code: 'conflict',
      text: 'it is in conflict with its base: the host starts no checks on it and auto-merge never fires; bring the base in (`harness branch update`)'
    }
  if (waiting.length)
    return {
      code: 'approval',
      text: `a run waits for approval (${waiting.map(name).join(', ')}): nothing runs until a person approves it`
    }
  if (red.length) return { code: 'red', text: `a check is red: ${red.map(name).join(', ')}` }
  if (!checks.length) return { code: 'no-checks', text: 'no check was reported on it yet' }
  if (running.length) return { code: 'running', text: `checks are still running: ${running.map(name).join(', ')}` }
  if (pr.mergeStateStatus === 'BEHIND')
    return {
      code: 'behind',
      text: 'it is behind its base, which the ruleset requires it not to be; the update workflow brings it in'
    }
  const last = (pr.commits ?? []).at(-1)
  const byBot = (last?.authors ?? []).length > 0 && last.authors.every((author) => BOT.test(author.login ?? ''))
  if (pr.mergeStateStatus === 'BLOCKED')
    return byBot
      ? {
          code: 'bot-update',
          text: "every check is green, and the host holds it for a person's approval: its last commit is the bot's update (the extra approval for unattributed changes, issue I-58); it waits for the owner"
        }
      : {
          code: 'blocked',
          text: 'every check is green, and the rules of the branch hold it (a required review, a required check that did not report, or a conversation left open)'
        }
  if (!pr.autoMergeRequest) return { code: 'no-auto-merge', text: 'it is ready, and auto-merge is not turned on' }
  return { code: 'ready', text: 'it is ready and waits for auto-merge' }
}

/**
 * The open pull requests of the repository that record a step of a flow (`flow <n>` in the title, or `flow-<n>` in the branch), each with `mergeObstacle`.
 * `slug` is optional (the repository of the current folder).
 * @returns {{ pullRequests: { number: number, title: string, url: string, code: string, text: string }[], error?: string }}
 */
export function openPullRequests({ slug, flow, cli = (args, input) => runGh(args, input) }) {
  const repo = slug ? ['--repo', slug] : []
  const failed = (answer, what) => ({
    pullRequests: [],
    error: (answer.stderr || answer.stdout || '').trim() || `${what} exited ${answer.status}`
  })
  // The list is light, so that the host does not refuse it; each pull request of the flow is then read whole
  const listed = cli(
    ['pr', 'list', ...repo, '--state', 'open', '--limit', '100', '--json', 'number,title,url,headRefName'],
    undefined
  )
  if (listed.status !== 0) return failed(listed, 'gh pr list')
  try {
    const title = new RegExp(`\\bflow\\s+${flow}\\b`, 'i')
    const branch = new RegExp(`(^|[/-])flow-${flow}(-|$)`)
    const records = JSON.parse(listed.stdout).filter(
      (pr) => title.test(pr.title ?? '') || branch.test(pr.headRefName ?? '')
    )
    const pullRequests = []
    for (const record of records) {
      const whole = cli(
        [
          'pr',
          'view',
          String(record.number),
          ...repo,
          '--json',
          'number,title,url,isDraft,mergeable,mergeStateStatus,statusCheckRollup,autoMergeRequest,commits'
        ],
        undefined
      )
      if (whole.status !== 0) return failed(whole, 'gh pr view')
      const pr = JSON.parse(whole.stdout)
      pullRequests.push({ number: pr.number, title: pr.title, url: pr.url, ...mergeObstacle(pr) })
    }
    return { pullRequests }
  } catch (error) {
    return { pullRequests: [], error: `gh answered no JSON (${error.message})` }
  }
}
