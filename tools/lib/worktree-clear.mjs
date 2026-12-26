// `harness worktree clear <folder>...` (task 7.5): removes the linked working copies of units that have ended, so that waves do not fill the disk. Each unit has a
// working copy of its own with its dependencies installed, and with several workers the finished ones add up within days. The command deletes folders, so it is
// refused by default: it acts only on the folders it is given by name, and removes one only when every check passes. A check it cannot make (it cannot tell
// whether a process holds the folder, Git does not answer) keeps the copy and says so, and no flag overrides a check. It never forces a removal, never forces
// a branch deletion, and never touches a remote. An ignored environment file does not keep a copy and is never opened; the report names one that the main copy
// lacks. What a runtime adds (how an idle session holds a folder) is its adapter's role `worktree-holds`; the seams are the Git command, the process listing,
// that role, the free-space reading and the file-existence test, so a test replaces them.
import { execFileSync } from 'node:child_process'
import { existsSync, realpathSync, statfsSync } from 'node:fs'
import { basename, resolve, sep } from 'node:path'

const USAGE = 'usage: harness worktree clear <folder>... [--dry-run]'
const ENV_FILE = /^\.env(\..+)?$/
const ENV_TEMPLATE = /\.(example|sample|template|dist)$/

/** Whether `path` is `folder` or lies inside it (both real paths). */
export const isInside = (folder, path) => path === folder || path.startsWith(`${folder}${sep}`)

const real = (path) => {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

/** The linked working copies of a repository, from `git worktree list --porcelain`: `{ path, branch, locked, detached, bare, prunable }` (the first is the main one). */
export function parseWorktrees(text) {
  return text
    .split(/\n\s*\n/)
    .filter((block) => block.trim())
    .map((block) => {
      const lines = block.split('\n')
      const value = (key) => lines.find((line) => line === key || line.startsWith(`${key} `))?.slice(key.length + 1)
      return {
        path: value('worktree'),
        branch: value('branch')?.replace(/^refs\/heads\//, '') ?? null,
        locked: lines.some((line) => line === 'locked' || line.startsWith('locked ')),
        lockReason: value('locked') || null,
        detached: lines.includes('detached'),
        bare: lines.includes('bare'),
        prunable: lines.some((line) => line.startsWith('prunable'))
      }
    })
}

/** The processes whose working directory lies in `folder`, from the output of `lsof -F pcn -d cwd` (all processes): `[{ pid, name }]`. */
export function parseHolders(output, folder) {
  const holders = []
  let current = null
  for (const line of output.split('\n')) {
    if (line.startsWith('p')) current = { pid: line.slice(1), name: '' }
    else if (line.startsWith('c') && current) current.name = line.slice(1)
    else if (line.startsWith('n') && current && isInside(folder, line.slice(1))) holders.push({ ...current })
  }
  return holders
}

/** The processes that hold `folder` as their working directory by `lsof`, or null when that cannot be told (no `lsof`, or it fails without an answer). */
export function lsofHolders(folder) {
  let output
  try {
    output = execFileSync('lsof', ['-nP', '-F', 'pcn', '-d', 'cwd'], {
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore']
    })
  } catch (error) {
    // lsof exits with 1 when it could not read some process but still lists the others
    if (error.status === 1 && typeof error.stdout === 'string' && error.stdout.includes('\np')) output = error.stdout
    else return null
  }
  return withCommands(parseHolders(output, real(folder)))
}

// The full command line of each process (`ps`), so that the runtime adapter can tell a session's own program from a command it started; the name stands when `ps` fails
function withCommands(holders) {
  if (!holders.length) return holders
  let text = ''
  try {
    text = execFileSync('ps', ['-p', holders.map((each) => each.pid).join(','), '-o', 'pid=,command='], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    })
  } catch (error) {
    text = typeof error.stdout === 'string' ? error.stdout : ''
  }
  const commands = new Map(
    text
      .split('\n')
      .flatMap((line) => (line.trim() ? [[line.trim().split(/\s+/)[0], line.trim().replace(/^\d+\s+/, '')]] : []))
  )
  return holders.map((each) => ({ ...each, command: commands.get(each.pid) ?? '' }))
}

const gitIn = (cwd) => (args) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 })

/** The free bytes of the disk that holds `path`, or null when it cannot be read. */
export function freeBytes(path) {
  try {
    const stat = statfsSync(path)
    return stat.bavail * stat.bsize
  } catch {
    return null
  }
}

const gib = (bytes) => (bytes === null ? 'unknown' : `${(bytes / 1024 ** 3).toFixed(2)} GiB`)

// The ignored environment files of a copy, by their path in it: named, never opened
function envFiles(git, folder) {
  const out = git([
    '-C',
    folder,
    'ls-files',
    '-z',
    '--others',
    '--ignored',
    '--exclude-standard',
    '--',
    ':(glob)**/.env',
    ':(glob)**/.env.*'
  ])
  return out
    .split('\0')
    .filter(Boolean)
    .filter((path) => ENV_FILE.test(basename(path)) && !ENV_TEMPLATE.test(basename(path)))
}

// Why a copy must be kept: every check that fails, each as a sentence. An empty list means that the copy passes them all.
function failures({ entry, main, root, cwd, git, held, verdict }) {
  const reasons = []
  const folder = real(entry.path)
  if (real(entry.path) === real(main.path)) return ['it is the main working copy']
  if (entry.bare) return ['it is a bare repository']
  if (isInside(folder, real(cwd)) || isInside(folder, real(root))) reasons.push('the command runs in it')
  if (entry.locked) reasons.push(`it is locked${entry.lockReason ? ` (${entry.lockReason})` : ''}`)
  // The processes that have the folder as their working directory keep it, except the program and the wrapper of a session that is idle (the runtime's word)
  if (held === null)
    reasons.push(
      'it cannot be told whether a process holds the folder (no answer from the process listing), so it is kept'
    )
  else {
    const own = new Set(verdict?.own ?? [])
    const other = held.filter((each) => !own.has(String(each.pid)))
    if (other.length)
      reasons.push(
        `a running process holds it as its working directory (${other.map((each) => `${each.name || 'process'} ${each.pid}`).join(', ')})`
      )
  }
  if (verdict) {
    reasons.push(...verdict.keeps)
    for (const why of verdict.unknown)
      reasons.push(`it cannot be told whether an idle session holds it (${why}), so it is kept`)
  }
  try {
    const status = git(['-C', folder, 'status', '--porcelain', '--untracked-files=all']).trim()
    if (status)
      reasons.push(
        `it has uncommitted changes (${status.split('\n').length} path${status.split('\n').length === 1 ? '' : 's'})`
      )
    for (const operation of ['MERGE_HEAD', 'REBASE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']) {
      try {
        git(['-C', folder, 'rev-parse', '-q', '--verify', operation])
        reasons.push(`a ${operation.replace('_HEAD', '').toLowerCase().replace('_', '-')} is in progress in it`)
      } catch {
        // no such operation
      }
    }
    for (const dir of ['rebase-merge', 'rebase-apply']) {
      const path = git(['-C', folder, 'rev-parse', '--git-path', dir]).trim()
      if (existsSync(resolve(folder, path))) reasons.push('a rebase is in progress in it')
    }
  } catch (error) {
    reasons.push(`Git does not say whether it has uncommitted changes (${firstLine(error)}), so it is kept`)
  }
  try {
    const remotes = git(['-C', folder, 'remote']).trim()
    const unpushed = git(['-C', folder, 'log', '--oneline', 'HEAD', '--not', '--remotes']).trim()
    if (unpushed) {
      const count = unpushed.split('\n').length
      reasons.push(
        `it has ${count} commit${count === 1 ? '' : 's'} that ${count === 1 ? 'is' : 'are'} on no remote branch${remotes ? '' : ' (the repository has no remote)'}`
      )
    }
  } catch (error) {
    reasons.push(`Git does not say whether it has commits on no remote branch (${firstLine(error)}), so it is kept`)
  }
  return reasons
}

const firstLine = (error) =>
  String(error.stderr || error.message || error)
    .trim()
    .split('\n')[0]

// The branch of a removed copy is deleted only when it is merged into the integration branch, and by the safe deletion
function branchLine({ entry, git, profile }) {
  if (!entry.branch) return null
  const protectedNames = [profile.branches?.integration, profile.branches?.production]
  if (protectedNames.includes(entry.branch)) return `branch ${entry.branch} kept: it is a protected branch`
  const integration = profile.branches?.integration
  let target = integration
  try {
    git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${integration}`])
    target = `origin/${integration}`
  } catch {
    // no remote-tracking copy of the integration branch: the local one stands
  }
  try {
    git(['merge-base', '--is-ancestor', `refs/heads/${entry.branch}`, target])
  } catch {
    return `branch ${entry.branch} kept: it is not merged into ${target}`
  }
  try {
    git(['branch', '-d', entry.branch])
    return `branch ${entry.branch} deleted (merged into ${target})`
  } catch (error) {
    return `branch ${entry.branch} kept: Git would not delete it (${firstLine(error)})`
  }
}

/**
 * Removes the linked working copies named by `names`, each only when every check passes; the report says what was removed and what was kept and why.
 * @param {{ root: string, profile: object, names: string[], dryRun?: boolean, cwd?: string, git?: Function, holders?: Function, idle?: object | null, free?: Function, now?: Date }} options
 *   `git(args)` runs Git in the main copy; `holders(folder)` lists the processes that hold it (or null); `idle({ folders: [{ folder, processes }] })` is the runtime adapter's role
 *   `worktree-holds` (`judge`: for each folder `{ folder, keeps, unknown, idle, own }`), or null when no adapter fills it; `free(path)` reads the free bytes.
 * @returns {{ lines: string[], code: number, removed: string[], kept: string[] }}
 */
export function clearWorktrees({
  root,
  profile,
  names,
  dryRun = false,
  cwd = process.cwd(),
  git = gitIn(root),
  holders = lsofHolders,
  idle = null,
  free = freeBytes
}) {
  if (!names.length)
    return {
      lines: [USAGE, 'It acts only on the folders it is given by name: no name, no folder, nothing removed.'],
      code: 2,
      removed: [],
      kept: []
    }
  let list
  try {
    list = parseWorktrees(git(['worktree', 'list', '--porcelain']))
  } catch (error) {
    return {
      lines: [`Git does not list the working copies (${firstLine(error)}); nothing was removed.`],
      code: 1,
      removed: [],
      kept: []
    }
  }
  const [main] = list
  const lines = []
  const removed = []
  const kept = []
  let code = 0
  const before = free(root)
  const entries = names.map((name) => {
    const path = real(resolve(root, name))
    return { name, path, entry: list.find((each) => real(each.path) === path) }
  })
  const known = entries.filter((each) => each.entry)
  for (const { name } of entries.filter((each) => !each.entry)) {
    lines.push(
      `${name}: refused, it is not a linked working copy of this repository (\`git worktree list\` does not name it).`
    )
    code = 1
  }
  // The processes of each folder first, then what the runtime says of its sessions (once for all the folders): an idle session does not hold its folder
  const processes = new Map(known.map(({ path }) => [path, holders(real(path))]))
  const judged = idle
    ? idle({ folders: known.map(({ path }) => ({ folder: real(path), processes: processes.get(path) ?? [] })) })
    : null
  if (!idle)
    lines.push(
      'No runtime adapter reports idle sessions here: only running processes were checked, not a session that holds a folder while idle.'
    )
  for (const { name, path, entry } of known) {
    const verdict = judged?.find((each) => each.folder === real(path)) ?? null
    const reasons = failures({ entry, main, root, cwd, git, held: processes.get(path), verdict })
    if (reasons.length) {
      kept.push(name)
      lines.push(`${name}: kept, ${reasons.join('; ')}.`)
      continue
    }
    const sessions = (verdict?.idle ?? []).map((each) => `${each.id}${each.title ? ` ("${each.title}")` : ''}`)
    const gone = sessions.length ? ` The idle session ${sessions.join(', ')} held it and cannot go on in it.` : ''
    const envs = envFilesOf(git, path)
    const lacking = envs.filter((file) => !existsSync(resolve(main.path, file)))
    const note = lacking.length
      ? ` It had an ignored environment file that the main copy lacks: ${lacking.join(', ')} (never opened; its content is gone with the copy).`
      : ''
    if (dryRun) {
      lines.push(`${name}: would be removed; it passes every check.${gone}${note}`)
      continue
    }
    try {
      git(['worktree', 'remove', path])
    } catch (error) {
      kept.push(name)
      lines.push(`${name}: kept, Git would not remove it without force (${firstLine(error)}).`)
      continue
    }
    removed.push(name)
    const branch = branchLine({ entry, git, profile })
    lines.push(`${name}: removed${branch ? `; ${branch}` : ''}.${gone}${note}`)
  }
  const after = dryRun ? before : free(root)
  lines.push(
    `Free space: ${gib(before)} before, ${gib(after)} after${dryRun ? ' (nothing was removed: --dry-run)' : ''}${removed.length ? `; ${removed.length} ${removed.length === 1 ? 'copy' : 'copies'} removed` : ''}.`
  )
  return { lines, code, removed, kept }
}

const envFilesOf = (git, folder) => {
  try {
    return envFiles(git, folder)
  } catch {
    return []
  }
}

/**
 * The runtime adapter's reading of idle sessions, for `clearWorktrees`: the first runtime of the profile whose adapter fills the role `worktree-holds` gives its
 * `judge({ folders })`; null when none does. `runtimes` is the adapters by name.
 */
export function runtimeHolds(profile, runtimes) {
  for (const name of profile?.adapters?.runtimes ?? []) {
    const adapter = runtimes?.[name]
    const entry = adapter?.manifest?.roles?.['worktree-holds']
    const make = entry && adapter.modules?.[entry.module]?.[entry.export]
    if (typeof make === 'function') return make(profile).judge
  }
  return null
}
