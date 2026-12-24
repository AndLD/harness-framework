// `harness branch update`: brings the integration branch into the branch of a task that was stacked on the branch of the previous one, after the
// previous pull request was squash-merged. The squash puts the same changes on the integration branch as one new commit, which is not a descendant of the
// previous branch, so a plain merge sees the changes of the previous branch as new on the integration branch: it conflicts on every file the two branches
// changed, and it brings back a file that this branch deleted or moved. The script first takes the previous branch's tip into this branch, if this branch
// was made from an older commit of it. Then it looks for the squash commit (the first commit of the integration branch that holds all of the previous
// branch's changes and nothing else), merges its parent, records the squash commit itself as merged (`-s ours`: its content is already in this branch, with
// this branch's work on top) and merges the rest of the integration branch, whose conflicts are then the ones that someone else caused. Without a squash
// commit (a rebase merge, or a squash with more in it) it merges as Git does, and sets every file whose content on the integration branch is the content
// at the tip of the previous branch back to this branch's state, whether it conflicted or not.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { markerLines } from './conflict-markers.mjs'

const run = (root, args, { allowFailure = false } = {}) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  } catch (error) {
    if (allowFailure) {
      return null
    }
    throw new Error(`git ${args.join(' ')} failed: ${(error.stderr || error.message).trim()}`)
  }
}

// A merge of `ref`: whether it went through, and when it did not, the paths in conflict (empty when Git refused for another reason) and Git's own message
const merge = (root, ref, flags = ['--no-edit']) => {
  try {
    execFileSync('git', ['merge', ...flags, ref], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { ok: true, conflicted: [], error: '' }
  } catch (error) {
    const conflicted = run(root, ['diff', '--name-only', '--diff-filter=U']).split('\n').filter(Boolean)
    return { ok: false, conflicted, error: `${error.stderr || ''}${error.stdout || ''}`.trim() || error.message }
  }
}

// What a merge that failed without a path in conflict reports: Git's message, and that nothing was left in progress
const refused = (ref, branch, error) => `Merging ${ref} into ${branch} failed, and no file is in conflict: ${error}`

// The blob of `path` at `ref` (its content, by name), or null when the ref has no such file
const blobAt = (root, ref, path) =>
  run(root, ['rev-parse', '--verify', '--quiet', `${ref}:${path}`], { allowFailure: true })

const lines = (text) => (text || '').split('\n').filter(Boolean)

// The paths that differ between two commits, renames not paired, so that a move is a deletion and an addition; `paths` limits it. Literal: a name is not a pattern
const changed = (root, from, to, paths = []) =>
  lines(
    run(root, [
      '--literal-pathspecs',
      'diff',
      '--name-only',
      '--no-renames',
      from,
      to,
      ...(paths.length ? ['--', ...paths] : [])
    ])
  )

// The squash commit of the tip: the oldest commit on the first-parent line of the integration branch since the tip's merge base that changes only
// paths that the tip changed, changes at least one, and leaves every path that the tip changed with the content it has at the tip. Null when none.
function findSquash(root, upstream, tip) {
  const base = run(root, ['merge-base', tip, upstream], { allowFailure: true })
  if (!base) {
    return null
  }
  const own = changed(root, base, tip)
  if (!own.length) {
    return null
  }
  const candidates = lines(run(root, ['rev-list', '--first-parent', '--reverse', `${base}..${upstream}`]))
  return (
    candidates.find((commit) => {
      const touched = changed(root, `${commit}^`, commit)
      return (
        touched.length > 0 &&
        touched.every((path) => own.includes(path)) &&
        changed(root, tip, commit, own).length === 0
      )
    }) ?? null
  )
}

/**
 * Merges `origin/<integration>` into the current branch. What the squash of `previous` (the branch this one was stacked on) put on the integration branch
 * is not brought in again (it is in this branch, with its own work on top); any other conflict is left in the working tree for a person.
 * @param {{ root: string, integration: string, production?: string, previous?: string, fetch?: boolean }} options
 * @returns {{ code: number, messages: string[], problems: string[] }}
 */
export function updateBranch({ root, integration, production, previous: named, fetch = true }) {
  const previous = named?.replace(/^origin\//, '') // `origin/<branch>` and `<branch>` name the same branch
  const branch = run(root, ['symbolic-ref', '--short', 'HEAD'], { allowFailure: true })
  if (!branch) {
    return { code: 1, messages: [], problems: ['The head is detached: check out the branch of the task first.'] }
  }
  if ([integration, production].includes(branch)) {
    return { code: 1, messages: [], problems: [`You are on ${branch}: check out the branch of the task first.`] }
  }
  if (run(root, ['status', '--porcelain', '--untracked-files=no'])) {
    return {
      code: 1,
      messages: [],
      problems: ['The working tree has uncommitted changes: commit or stash them first.']
    }
  }
  if (fetch) {
    run(root, ['fetch', '--quiet', 'origin'])
  }
  const upstream = `origin/${integration}`
  if (run(root, ['merge-base', '--is-ancestor', upstream, 'HEAD'], { allowFailure: true }) !== null) {
    return { code: 0, messages: [`${branch} already has ${upstream}.`], problems: [] }
  }

  // This branch may have been made from an older commit of the previous one: take what the previous branch gained since first, so that "this branch's
  // side" of a conflict has all of the previous branch's work, and resolving to it drops nothing
  const tip = previous ? `origin/${previous}` : null
  if (tip && run(root, ['rev-parse', '--verify', '--quiet', `${tip}^{commit}`], { allowFailure: true }) === null) {
    return {
      code: 1,
      messages: [],
      problems: [
        `${tip} is not a branch that this repository knows (mistyped, or never pushed): nothing was merged, and the working tree is as it was.`
      ]
    }
  }
  if (tip && run(root, ['merge-base', '--is-ancestor', tip, 'HEAD'], { allowFailure: true }) === null) {
    const first = merge(root, tip)
    if (!first.ok) {
      return {
        code: 1,
        messages: [],
        problems: [
          first.conflicted.length
            ? `Merging ${tip} into ${branch} conflicts in ${first.conflicted.join(', ')}. This branch was made from an older commit of ${previous}: resolve these conflicts, commit the merge, and run this again. The merge is left in progress.`
            : refused(tip, branch, first.error)
        ]
      }
    }
  }

  const squash = tip ? findSquash(root, upstream, tip) : null
  if (squash) {
    return mergeAroundSquash({ root, branch, previous, upstream, squash })
  }
  return mergeAsGit({ root, branch, previous, upstream, tip })
}

// A file that this branch holds with the markers of an earlier conflict that was committed unresolved is not resolved by taking this branch's side
const withMarkers = (root, paths) =>
  paths.filter((path) => {
    try {
      return markerLines(readFileSync(join(root, path), 'utf8')).length > 0
    } catch {
      return false // not in the working tree
    }
  })

const inProgress = (root) => run(root, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { allowFailure: true }) !== null

const markersProblem = (branch, marked, others) =>
  `${marked.join(', ')} still hold(s) merge conflict markers from ${branch}'s side, so it is not resolved: remove the markers, add the file, and commit the merge${others.length ? ` (also in conflict: ${others.join(', ')})` : ''}. The merge is left in progress.`

// The three merges around the squash commit: its parent, the squash commit itself (recorded, not merged), and the rest of the integration branch
function mergeAroundSquash({ root, branch, previous, upstream, squash }) {
  const short = squash.slice(0, 9)
  const isMerged = (ref) => run(root, ['merge-base', '--is-ancestor', ref, 'HEAD'], { allowFailure: true }) !== null
  const notCaused = (paths) =>
    `Still in conflict, and not caused by the squash of ${previous} (${short}; the content on ${upstream} is not what ${previous} had): ${paths.join(', ')}. Resolve them, commit the merge, and run this again: the rest comes next.`
  const stops = (step, ref) =>
    step.conflicted.length
      ? { code: 1, messages: [], problems: [notCaused(step.conflicted)] }
      : { code: 1, messages: [], problems: [refused(ref, branch, step.error)] }

  if (!isMerged(`${squash}^`)) {
    const before = merge(root, `${squash}^`)
    if (!before.ok) {
      return stops(before, `${squash}^`)
    }
  }
  if (!isMerged(squash)) {
    const record = merge(root, squash, ['-s', 'ours', '--no-commit'])
    if (!record.ok) {
      return stops(record, squash)
    }
    if (inProgress(root)) {
      const marked = withMarkers(root, changed(root, `${squash}^`, squash))
      if (marked.length) {
        return { code: 1, messages: [], problems: [markersProblem(branch, marked, [])] }
      }
      run(root, [
        'commit',
        '--quiet',
        '-m',
        `Merge the squash commit ${short} of ${previous} into ${branch}, keeping ${branch}'s side`
      ])
    }
  }
  const rest = isMerged(upstream) ? { ok: true } : merge(root, upstream)
  if (!rest.ok) {
    return stops(rest, upstream)
  }
  return {
    code: 0,
    messages: [
      `Merged ${upstream} into ${branch}; the squash commit ${short} of ${previous} is recorded as merged, so nothing that ${branch} deleted or moved comes back.`
    ],
    problems: []
  }
}

// No squash commit to record: the merge as Git does it, then every file that the integration branch holds as the previous branch's tip does is set back to this branch's state
function mergeAsGit({ root, branch, previous, upstream, tip }) {
  const merged = merge(root, upstream, ['--no-edit', '--no-commit'])
  if (merged.ok && !inProgress(root)) {
    return { code: 0, messages: [`Merged ${upstream} into ${branch}; there were no conflicts.`], problems: [] }
  }
  if (!merged.ok && !merged.conflicted.length) {
    return { code: 1, messages: [], problems: [refused(upstream, branch, merged.error)] }
  }
  if (!previous) {
    if (merged.ok) {
      run(root, ['commit', '--no-edit', '--quiet'])
      return { code: 0, messages: [`Merged ${upstream} into ${branch}; there were no conflicts.`], problems: [] }
    }
    return {
      code: 1,
      messages: [],
      problems: [
        `Merging ${upstream} into ${branch} conflicts in ${merged.conflicted.join(', ')}. Name the branch this one was stacked on (--previous <branch>) and run it again, or resolve the conflicts yourself. The merge is left in progress.`
      ]
    }
  }

  const base = run(root, ['merge-base', tip, upstream])
  const squashOnly = changed(root, base, upstream).filter(
    (path) => blobAt(root, upstream, path) === blobAt(root, tip, path)
  )
  const pending = new Set(lines(run(root, ['diff', '--name-only', '--no-renames', '--cached', 'HEAD'])))
  const reset = squashOnly.filter((path) => pending.has(path))
  for (const path of reset) {
    if (blobAt(root, 'HEAD', path) === null) {
      run(root, ['rm', '--quiet', '--force', '--ignore-unmatch', '--', path])
    } else {
      run(root, ['checkout', 'HEAD', '--', path])
    }
  }
  const marked = withMarkers(root, reset)
  const others = lines(run(root, ['diff', '--name-only', '--diff-filter=U']))
  const resolved = reset.length ? [`Set to ${branch}'s side, the squash of ${previous} only: ${reset.join(', ')}.`] : []
  if (marked.length) {
    return { code: 1, messages: resolved, problems: [markersProblem(branch, marked, others)] }
  }
  if (others.length) {
    return {
      code: 1,
      messages: resolved,
      problems: [
        `Still in conflict, and not caused by the squash of ${previous} (the content on ${upstream.replace(/^origin\//, '')} is not what ${previous} had): ${others.join(', ')}. Resolve them, then commit the merge.`
      ]
    }
  }
  run(root, ['commit', '--no-edit', '--quiet'])
  return { code: 0, messages: [`Merged ${upstream} into ${branch}.`, ...resolved], problems: [] }
}
