// The Claude Code preset's role "worktree-holds" (runtime contract): what the sessions of the Claude desktop app and their processes mean for a working copy that
// `harness worktree clear` is asked to remove. A session that is working (in the middle of a turn, or waiting for an answer) keeps its folder. An idle session does not,
// and neither do its own processes (the session's program and the app's wrapper around it), which have the folder as their working directory while they sit idle;
// any other process in the folder keeps it, and so does a session that cannot be told to be idle. The app keeps a file per session
// (`claude-code-sessions/<account>/<organization>/local_<id>.json`) with its working directory, whether it is archived and whether a turn is open.
import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import { defaultRoots } from './transcripts.mjs'

const MEANS =
  "the session files of the Claude desktop app (`claude-code-sessions/<account>/<organization>/local_<id>.json`): `turnOpenAt` says that a turn is open (the session works), `interruptedAwaitingPerson` that it waits for an answer; a session with neither is idle and does not hold its folder, nor do its program and the app's wrapper around it"

/** The margin of a session whose file does not say directly whether a turn is open: it counts as idle only when its last activity is older than this. */
export const IDLE_MARGIN_MINUTES = 30

const folders = (dir) => {
  try {
    return readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  } catch {
    return []
  }
}

const real = (path) => {
  try {
    return realpathSync(path)
  } catch {
    return path
  }
}

const inside = (folder, path) => path === folder || path.startsWith(`${folder}${sep}`)

/** The session files of the desktop apps' data folders: `[{ path, id }]`. */
function sessionFiles(apps) {
  const found = []
  for (const app of apps)
    for (const account of folders(join(app, 'claude-code-sessions')))
      for (const organization of folders(join(app, 'claude-code-sessions', account.name))) {
        const dir = join(app, 'claude-code-sessions', account.name, organization.name)
        for (const file of readdirSync(dir))
          if (/^local_.+\.json$/.test(file)) found.push({ path: join(dir, file), id: file.replace(/\.json$/, '') })
      }
  return found
}

/**
 * Whether a process is the program of a session or the wrapper the app starts around it: the `claude` executable of the app (started with `--args-from-env`, or on
 * the command line), or the app's `disclaimer` wrapper of it. Any other process, a command or a server that a session started, is not.
 */
export function isSessionProcess({ name = '', command = '' }) {
  const text = command || name
  if (/\/Helpers\/disclaimer\b/.test(text) || (!command && name === 'disclaimer'))
    return /claude/i.test(text) || !command
  if (/--args-from-env\b/.test(text) && /\/claude(\.app\/Contents\/MacOS\/claude)?\s/.test(`${text} `)) return true
  return /(^|\/)claude(\s|$)/.test(text) || (!command && name === 'claude')
}

/**
 * The state of a session from its file, as `{ state, why }`: `working` (a turn is open, or it waits for an answer), `idle`, or `unknown` (the file does not say and
 * the last activity is not older than the margin, or there is none). `now` is in milliseconds.
 */
export function sessionState(session, now) {
  if (session.turnOpenAt) return { state: 'working', why: 'is in the middle of a turn' }
  if (session.interruptedAwaitingPerson) return { state: 'working', why: 'is waiting for an answer' }
  if (session.pendingFirstStart) return { state: 'working', why: 'has not started yet' }
  if ('turnOpenAt' in session) return { state: 'idle', why: 'has no turn open' }
  const last = Math.max(Number(session.lastActivityAt) || 0, Number(session.lastTurnEdgeAt) || 0)
  if (!last) return { state: 'unknown', why: 'its file says neither that a turn is open nor when it was last active' }
  const minutes = Math.floor((now - last) / 60000)
  return minutes >= IDLE_MARGIN_MINUTES
    ? {
        state: 'idle',
        why: `its file does not say whether a turn is open, and its last activity was ${minutes} minutes ago`
      }
    : {
        state: 'unknown',
        why: `its file does not say whether a turn is open, and its last activity was ${minutes} minutes ago (under the ${IDLE_MARGIN_MINUTES} minutes it needs)`
      }
}

/**
 * What the sessions say of each working copy. `asked` is `[{ folder, processes: [{ pid, name, command }] }]`: the copies and the processes that have each as their
 * working directory. For each folder: `keeps` (a session that is working holds it), `unknown` (a session that cannot be told to be idle, or a file that cannot be
 * read), `idle` (the sessions that are idle and do not hold it: `{ id, title }`), and `own` (the pids of the processes that are the program or the wrapper of an
 * idle session, which do not hold it). A folder that no session names has nothing. `roots` replaces the default folders (a test names its own).
 * @returns {{ folder: string, keeps: string[], unknown: string[], idle: { id: string, title: string }[], own: string[] }[]}
 */
export function judge({ folders: asked, now = Date.now(), roots = defaultRoots(homedir()) }) {
  const verdicts = asked.map(({ folder }) => ({ folder, keeps: [], unknown: [], idle: [], own: [] }))
  let files = []
  try {
    files = sessionFiles(roots.apps)
  } catch (error) {
    for (const verdict of verdicts)
      verdict.unknown.push(`the session files of the desktop app cannot be listed (${error.code ?? error.message})`)
    return verdicts
  }
  for (const { path, id } of files) {
    let session
    try {
      session = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      for (const verdict of verdicts) verdict.unknown.push(`the session file ${id} cannot be read`)
      continue
    }
    if (session.isArchived) continue
    const where = [
      session.cwd,
      session.worktreePath,
      ...(Array.isArray(session.shellFolders) ? session.shellFolders : [])
    ]
      .filter((value) => typeof value === 'string' && value)
      .map(real)
    const name = `the session ${id}${session.title ? ` ("${String(session.title).slice(0, 60)}")` : ''}`
    asked.forEach(({ folder, processes = [] }, at) => {
      if (!where.some((place) => inside(folder, place))) return
      const { state, why } = sessionState(session, now)
      if (state === 'working') verdicts[at].keeps.push(`${name} of the desktop app ${why}, so it holds the folder`)
      else if (state === 'unknown') verdicts[at].unknown.push(`${name}: ${why}`)
      else {
        verdicts[at].idle.push({ id, title: session.title ?? '' })
        for (const process of processes) if (isSessionProcess(process)) verdicts[at].own.push(String(process.pid))
      }
    })
  }
  return verdicts
}

/** The role's entry point: `{ means, judge }`. */
export function worktreeHoldsFor() {
  return { means: MEANS, judge }
}
