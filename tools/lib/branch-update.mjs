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
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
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

const lines = (text) => (text || '').split('\n').filter(Boolean)

const unmerged = (root) => lines(run(root, ['diff', '--name-only', '--diff-filter=U']))

const inProgress = (root) => run(root, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], { allowFailure: true }) !== null

// A generated block of a page: the text between `<!-- name:start -->` and `<!-- name:end -->`, which a tool of the project writes from other files
const BLOCK = /(<!-- ([\w.-]+):start -->\n)([\s\S]*?)(\n<!-- \2:end -->)/g

const HAS_BLOCK = /<!-- [\w.-]+:start -->/

// The text with the body of every generated block replaced by a placeholder, and the bodies by name
const neutral = (text) => {
  const bodies = new Map()
  const body = text.replace(BLOCK, (_, open, name, inner, close) => {
    bodies.set(name, inner)
    return `${open}@@generated:${name}@@${close}`
  })
  return { text: body, bodies }
}

// A file in conflict is merged again with its generated blocks left out; when what is left merges without a conflict, the blocks are taken from this
// branch's side (from the other side for a block that only that side has), and the plan summary writes them again. Returns the paths that are resolved.
function resolveGenerated(root, paths) {
  const resolved = []
  const folder = mkdtempSync(join(tmpdir(), 'branch-update-'))
  try {
    for (const path of paths) {
      const stage = (number) => run(root, ['show', `:${number}:${path}`], { allowFailure: true })
      const [base, ours, theirs] = [stage(1), stage(2), stage(3)]
      if (ours === null || theirs === null || !HAS_BLOCK.test(ours)) {
        continue
      }
      const sides = [base ?? '', ours, theirs].map(neutral)
      const files = sides.map((side, index) => {
        const file = join(folder, `${index}`)
        writeFileSync(file, `${side.text}\n`)
        return file
      })
      let text
      try {
        text = execFileSync('git', ['merge-file', '-p', files[1], files[0], files[2]], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe']
        })
      } catch {
        continue // a conflict outside the generated blocks: for a person
      }
      const body = (name) => sides[1].bodies.get(name) ?? sides[2].bodies.get(name) ?? ''
      writeFileSync(
        join(root, path),
        text.replace(/@@generated:([\w.-]+)@@/g, (_, name) => body(name)).replace(/\n$/, '')
      )
      run(root, ['add', '--', path])
      resolved.push(path)
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
  return resolved
}

// A merge of `ref`: whether it went through, and when it did not, the paths in conflict (empty when Git refused for another reason) and Git's own message.
// With `generated`, the conflicts in generated blocks are resolved, and `notes` says so. With `commit: false` a merge that went through is left uncommitted.
const merge = (root, ref, { flags = [], commit = true, notes = [], generated = false } = {}) => {
  try {
    execFileSync('git', ['merge', '--no-edit', '--no-commit', ...flags, ref], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe']
    })
  } catch (error) {
    const conflicted = unmerged(root)
    notes.push(...(generated ? resolveGenerated(root, conflicted) : []))
    const remaining = unmerged(root)
    if (!conflicted.length || remaining.length) {
      return {
        ok: false,
        conflicted: remaining,
        error: `${error.stderr || ''}${error.stdout || ''}`.trim() || error.message
      }
    }
  }
  if (commit && inProgress(root)) {
    run(root, ['commit', '--no-edit', '--quiet'])
  }
  return { ok: true, conflicted: [], error: '' }
}

// What a merge that failed without a path in conflict reports: Git's message, and that nothing was left in progress
const refused = (ref, branch, error) => `Merging ${ref} into ${branch} failed, and no file is in conflict: ${error}`

// The blob of `path` at `ref` (its content, by name), or null when the ref has no such file
const blobAt = (root, ref, path) =>
  run(root, ['rev-parse', '--verify', '--quiet', `${ref}:${path}`], { allowFailure: true })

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
 * The generated blocks of the pages (between `<!-- name:start -->` and `<!-- name:end -->`) are output: a conflict in them is resolved to this branch's side, and
 * `regenerate(root)` (the plan summary of the project; `{ problems: string[] }`) writes them again before the merge is committed, clean merges included.
 * @param {{ root: string, integration: string, production?: string, previous?: string, fetch?: boolean, regenerate?: (root: string) => { problems: string[] } }} options
 * @returns {{ code: number, messages: string[], problems: string[] }}
 */
export function updateBranch({ root, integration, production, previous: named, fetch = true, regenerate }) {
  const notes = []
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
    const first = merge(root, tip, { notes, generated: Boolean(regenerate) })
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
    return withNotes(mergeAroundSquash({ root, branch, previous, upstream, squash, regenerate, notes }), notes)
  }
  return withNotes(mergeAsGit({ root, branch, previous, upstream, tip, regenerate, notes }), notes)
}

const withNotes = (result, notes) =>
  notes.length
    ? {
        ...result,
        messages: [
          `Generated blocks in ${[...new Set(notes)].join(', ')}: this branch's side taken in the conflict, written again by the plan summary.`,
          ...result.messages
        ]
      }
    : result

// The end of a merge that has no conflict left: the generated pages are written again, what that changed is staged, and the merge is committed (a change
// after a fast-forward is a commit of its own). Returns the problems that the regeneration reports.
function conclude(root, branch, regenerate) {
  const problems = []
  if (regenerate) {
    const untracked = new Set(lines(run(root, ['ls-files', '--others', '--exclude-standard'])))
    try {
      problems.push(...regenerate(root).problems)
    } catch (error) {
      problems.push(`The plan summary failed: ${error.message}`)
    }
    run(root, ['add', '--update'])
    const added = lines(run(root, ['ls-files', '--others', '--exclude-standard'])).filter(
      (path) => !untracked.has(path)
    )
    if (added.length) {
      run(root, ['add', '--', ...added])
    }
  }
  if (inProgress(root)) {
    run(root, ['commit', '--no-edit', '--quiet'])
  } else if (run(root, ['status', '--porcelain', '--untracked-files=no'])) {
    run(root, ['commit', '--quiet', '-m', `chore(plan): write the generated pages again on ${branch}`])
  }
  return problems
}

const regenerated = (problems) =>
  problems.length
    ? { code: 1, problems: [`The merge is committed, and the plan summary reports: ${problems.join('; ')}`] }
    : { code: 0, problems: [] }

// A file that this branch holds with the markers of an earlier conflict that was committed unresolved is not resolved by taking this branch's side
const withMarkers = (root, paths) =>
  paths.filter((path) => {
    try {
      return markerLines(readFileSync(join(root, path), 'utf8')).length > 0
    } catch {
      return false // not in the working tree
    }
  })

const markersProblem = (branch, marked, others) =>
  `${marked.join(', ')} still hold(s) merge conflict markers from ${branch}'s side, so it is not resolved: remove the markers, add the file, and commit the merge${others.length ? ` (also in conflict: ${others.join(', ')})` : ''}. The merge is left in progress.`

// The three merges around the squash commit: its parent, the squash commit itself (recorded, not merged), and the rest of the integration branch
function mergeAroundSquash({ root, branch, previous, upstream, squash, regenerate, notes }) {
  const short = squash.slice(0, 9)
  const isMerged = (ref) => run(root, ['merge-base', '--is-ancestor', ref, 'HEAD'], { allowFailure: true }) !== null
  const notCaused = (paths) =>
    `Still in conflict, and not caused by the squash of ${previous} (${short}; the content on ${upstream} is not what ${previous} had): ${paths.join(', ')}. Resolve them, commit the merge, and run this again: the rest comes next.`
  const stops = (step, ref) =>
    step.conflicted.length
      ? { code: 1, messages: [], problems: [notCaused(step.conflicted)] }
      : { code: 1, messages: [], problems: [refused(ref, branch, step.error)] }

  if (!isMerged(`${squash}^`)) {
    const before = merge(root, `${squash}^`, { notes, generated: Boolean(regenerate) })
    if (!before.ok) {
      return stops(before, `${squash}^`)
    }
  }
  if (!isMerged(squash)) {
    const record = merge(root, squash, { flags: ['-s', 'ours'], commit: false, notes, generated: Boolean(regenerate) })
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
  const rest = isMerged(upstream)
    ? { ok: true }
    : merge(root, upstream, { commit: false, notes, generated: Boolean(regenerate) })
  if (!rest.ok) {
    return stops(rest, upstream)
  }
  const { code, problems } = regenerated(conclude(root, branch, regenerate))
  return {
    code,
    problems,
    messages: [
      `Merged ${upstream} into ${branch}; the squash commit ${short} of ${previous} is recorded as merged, so nothing that ${branch} deleted or moved comes back.`
    ]
  }
}

// No squash commit to record: the merge as Git does it, then every file that the integration branch holds as the previous branch's tip does is set back to this branch's state
function mergeAsGit({ root, branch, previous, upstream, tip, regenerate, notes }) {
  const merged = merge(root, upstream, { commit: false, notes, generated: Boolean(regenerate) })
  const done = (message) => ({ messages: [message], ...regenerated(conclude(root, branch, regenerate)) })
  if (merged.ok && !previous) {
    return done(`Merged ${upstream} into ${branch}; there were no conflicts.`)
  }
  if (!merged.ok && !merged.conflicted.length) {
    return { code: 1, messages: [], problems: [refused(upstream, branch, merged.error)] }
  }
  if (!previous) {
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
  const others = unmerged(root)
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
  const concluded = regenerated(conclude(root, branch, regenerate))
  return { ...concluded, messages: [`Merged ${upstream} into ${branch}.`, ...resolved] }
}
