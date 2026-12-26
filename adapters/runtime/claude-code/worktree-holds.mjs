// The Claude Code preset's role "worktree-holds" (runtime contract): which working copies an idle session of the Claude desktop app still holds. A session that is
// not archived keeps its working directory as its own, with no process to show for it, so `harness worktree clear` asks here before it removes a folder. The app
// keeps a file per session (`claude-code-sessions/<account>/<organization>/local_<id>.json`) with its working directory and whether it is archived.
import { readdirSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import { defaultRoots } from './transcripts.mjs'

const MEANS =
  'the session files of the Claude desktop app (`claude-code-sessions/<account>/<organization>/local_<id>.json`): a session that is not archived holds the folder that is its working directory (or one of its shell folders)'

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
 * The sessions of the desktop app that hold some of `folders`: `{ holds: [{ folder, reason }], unknown }`. A session holds a folder when it is not archived and its
 * working directory (or a shell folder of it) is the folder or inside it. `unknown` names a file that could not be read, so that the caller keeps the copy; without
 * any session file the answer is no hold. `roots` replaces the default folders (a test names its own).
 */
export function held({ folders: asked, roots = defaultRoots(homedir()) }) {
  const holds = []
  let unknown = null
  let files = []
  try {
    files = sessionFiles(roots.apps)
  } catch (error) {
    return { holds, unknown: `the session files of the desktop app cannot be listed (${error.code ?? error.message})` }
  }
  for (const { path, id } of files) {
    let session
    try {
      session = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      unknown = `the session file ${id} cannot be read`
      continue
    }
    if (session.isArchived) continue
    const where = [session.cwd, ...(Array.isArray(session.shellFolders) ? session.shellFolders : [])]
      .filter((value) => typeof value === 'string' && value)
      .map(real)
    for (const folder of asked) {
      if (where.some((place) => inside(folder, place)))
        holds.push({
          folder,
          reason: `the session ${id}${session.title ? ` ("${String(session.title).slice(0, 60)}")` : ''} of the desktop app is not archived and has it as its working directory`
        })
    }
  }
  return { holds, unknown }
}

/** The role's entry point: `{ means, held }`. */
export function worktreeHoldsFor() {
  return { means: MEANS, held }
}
