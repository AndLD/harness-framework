// The Git guards of the protected branches (design §4.4 and §7.3), run by the Git hooks `pre-commit` and `pre-push` through `harness guard`. They hold the
// rules where no agent runtime sees the command: a commit on a protected branch (except the root commit of a new repository, which the bootstrap
// makes on the integration branch), a push to a protected branch, the deletion of a remote branch, and (I-61) a push of a task's branch whose commits lack the
// `Plan:` line.
import { execFileSync } from 'node:child_process'

const ZERO = /^0+$/

const git = (root, ...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()

/** The message that refuses a commit on `branch`, or null. A repository with no commit yet may take its first (root) commit anywhere. */
export function commitRefusal({ branch, hasCommits, protectedBranches }) {
  if (!hasCommits || !protectedBranches.includes(branch)) {
    return null
  }
  return `You are on ${branch}, a protected branch: create a branch named by the Git rules of the entry file (branches) before you commit.`
}

/**
 * The message that refuses a push, or null. `stdin` holds the lines `<local ref> <local sha> <remote ref> <remote sha>` that Git gives the hook.
 * A remote ref of a protected branch is refused, and so is the deletion of any remote branch (an all-zero local object).
 */
export function pushRefusal(stdin, protectedBranches) {
  for (const line of stdin.split('\n').filter(Boolean)) {
    const [, localSha, remoteRef] = line.split(' ')
    const branch = remoteRef?.startsWith('refs/heads/') ? remoteRef.slice('refs/heads/'.length) : null
    if (branch === null) {
      continue
    }
    if (ZERO.test(localSha ?? '')) {
      return `Never delete a remote branch (${branch}): branches are kept for history (the Git rules of the entry file, branch retention).`
    }
    if (protectedBranches.includes(branch)) {
      return `Never push to ${branch} directly: open a pull request (the Git rules of the entry file).`
    }
  }
  return null
}

// A branch of a task or an issue: `<type>/<id>-<slug>`, the id of the plan's own shape (`2.1`, `2.1a`, `I-12`, `B-3`)
const TASK_BRANCH = /^[a-z]+\/(\d+\.\d+[a-z]?|[IB]-\d+)-/

/**
 * The message that refuses the commits of a task's branch, or null: each commit that is not a merge carries a `Plan: <id>` line naming the branch's id, since a
 * squash merge keeps the messages of the commits and not the body of the pull request, and a merged pull request with no such line fails the off-plan check
 * of every other pull request until a record merges (I-61). `commits` are `{ short, message }`; a branch with no id in its name is not a task's.
 */
export function planLineRefusal({ branch, commits }) {
  const id = TASK_BRANCH.exec(branch ?? '')?.[1]
  if (!id) {
    return null
  }
  const line = new RegExp(`^Plan:.*(?<![\\w.-])${id.replaceAll('.', '\\.')}(?![\\w.]*\\d)`, 'm')
  const missing = commits.filter((commit) => !line.test(commit.message)).map((commit) => commit.short)
  return missing.length
    ? `The commit${missing.length === 1 ? '' : 's'} ${missing.join(', ')} of ${branch} ${missing.length === 1 ? 'has' : 'have'} no "Plan: ${id}" line in the message (the Git rules of the entry file, commit and pull request rules): amend or add it before you push. A squash merge keeps the commit messages, not the body of the pull request, and a merged pull request with no such line fails the off-plan check of every other pull request.`
    : null
}

// The commits that a push adds on a task's branch: those after the remote's tip, or after the integration branch when the remote has none; none when git cannot say
function pushedCommits({ root, localSha, remoteSha, integration }) {
  const base = ZERO.test(remoteSha ?? '') ? integration : remoteSha
  try {
    const out = git(root, 'log', '--no-merges', '--format=%h%x01%B%x00', `${base}..${localSha}`)
    return out
      .split('\0')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const [short, ...rest] = entry.split('\x01')
        return { short, message: rest.join('\x01') }
      })
  } catch {
    return []
  }
}

/** `harness guard pre-commit` on a project: the exit code and the message. */
export function guardCommit({ root, profile }) {
  let branch = ''
  let hasCommits = true
  try {
    branch = git(root, 'symbolic-ref', '--short', 'HEAD')
  } catch {
    return { code: 0 } // a detached head is on no branch
  }
  try {
    git(root, 'rev-parse', '--verify', 'HEAD')
  } catch {
    hasCommits = false
  }
  const message = commitRefusal({ branch, hasCommits, protectedBranches: protectedOf(profile) })
  return message ? { code: 1, message } : { code: 0 }
}

/** `harness guard pre-push`: the exit code and the message for the refs on standard input. `root` lets it read the commits of a task's branch. */
export function guardPush({ stdin, profile, root = null }) {
  const message = pushRefusal(stdin, protectedOf(profile))
  if (message || !root) {
    return message ? { code: 1, message } : { code: 0 }
  }
  const integration = profile.branches?.integration ? `origin/${profile.branches.integration}` : null
  for (const line of stdin.split('\n').filter(Boolean)) {
    const [, localSha, remoteRef, remoteSha] = line.split(' ')
    const branch = remoteRef?.startsWith('refs/heads/') ? remoteRef.slice('refs/heads/'.length) : null
    if (!branch || !integration || !TASK_BRANCH.test(branch)) {
      continue
    }
    const refusal = planLineRefusal({ branch, commits: pushedCommits({ root, localSha, remoteSha, integration }) })
    if (refusal) {
      return { code: 1, message: refusal }
    }
  }
  return { code: 0 }
}

const protectedOf = (profile) => [profile.branches?.production, profile.branches?.integration].filter(Boolean)
