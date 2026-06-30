import './styles.css'
import { Editor, type EditorStatus } from './editor/editor'
import { FONT_OPTIONS, FONT_SIZES, loadSettings, saveSettings } from './editor/editor-settings'
import {
  DockManager,
  type SerializedLayout,
  type ViewContext,
  type ViewRegistry
} from './workbench/dock'
import { ExplorerView } from './workbench/explorer'
import { AgentPanel } from './workbench/agent-panel'
import { TerminalPanel } from './workbench/terminal-panel'
import { FileService, baseName, joinPath } from './services/file-service'
import { QuickOpen } from './workbench/quick-open'
import { DiagnosticsStore } from './services/diagnostics'
import { ProblemsPanel } from './workbench/problems-panel'
import { ReferencesStore } from './services/references'
import { ReferencesPanel } from './workbench/references-panel'
import { parseTasks, type Task } from './services/tasks'
import { parseLaunchConfigs, type LaunchConfig } from './services/launch'
import { parseLspServers } from './services/lsp-config'
import { ListPicker } from './workbench/list-picker'
import { SymbolsPanel } from './workbench/symbols-panel'
import { SettingsPanel } from './workbench/settings-panel'
import { WelcomePanel } from './workbench/welcome-panel'
import { getLanguageId, getTreeSitterGrammar } from './lang/languages'
import type { CompletionItem } from './lang/completion'
import { applyLspEdits, type LspTextEdit } from './lang/lsp-edits'
import { CommandRegistry } from './services/commands'
import { KeybindingService } from './services/keybindings'
import { CommandPalette } from './workbench/command-palette'
import { ThemeService, THEMES } from './services/theme-service'
import { SettingsStore } from './services/settings-store'
import { showContextMenu } from './workbench/context-menu'
import { toasts } from './workbench/notifications'
import { debugService } from './services/debug-service'
import { DebugPanel } from './workbench/debug-panel'

// Surface uncaught renderer errors: log them to the main process (on-disk log)
// and show a single non-blocking toast, rather than failing silently.
let errorToastShown = false
window.addEventListener('error', (e) => {
  window.vidus?.log.error(`${e.message} @ ${e.filename}:${e.lineno}:${e.colno}`)
  if (!errorToastShown) {
    errorToastShown = true
    toasts.error('An unexpected error occurred. See the log for details.')
  }
})
window.addEventListener('unhandledrejection', (e) => {
  const reason = e.reason instanceof Error ? e.reason.stack : String(e.reason)
  window.vidus?.log.error(`unhandledrejection: ${reason}`)
})

const app = document.getElementById('app')!

app.innerHTML = `
  <div class="topbar">
    <div class="topbar__left">
      <span class="brand">vidus</span>
      <span class="muted topbar__ws" id="workspace">no folder</span>
    </div>
    <button class="omnibox" id="omnibox" type="button" title="Search & commands (Ctrl/⌘+K)">
      <span class="omnibox__icon">⌕</span>
      <span class="omnibox__text">Ask Vidus anything…</span>
      <span class="omnibox__kbd">⌘K</span>
    </button>
    <div class="topbar__right">
      <button class="chip" id="newfile" type="button" title="New file (Ctrl+N)">＋ New</button>
      <button class="chip" id="run" type="button" title="Run current file (Ctrl+F5)">▶ Run</button>
    </div>
  </div>

  <aside class="activitybar" id="activitybar"></aside>

  <main class="stage" id="stage"></main>

  <footer class="statusbar">
    <span class="muted" id="pos">Ln 1, Col 1</span>
    <button class="statusbar__btn" id="problems" type="button" title="Problems"></button>
    <div class="statusbar__group">
      <span class="muted statusbar__lsp" id="lsp" title=""></span>
      <span class="muted" id="lang"></span>
      <span class="muted" id="eol"></span>
      <select id="font" class="ctl" title="Editor font"></select>
      <select id="size" class="ctl" title="Font size"></select>
      <button class="statusbar__btn" id="theme" type="button" title="Color theme"></button>
      <span class="muted" id="env"></span>
    </div>
  </footer>
`

const stage = document.getElementById('stage')!
const posEl = document.getElementById('pos')!
const langEl = document.getElementById('lang')!
const eolEl = document.getElementById('eol')!
const envEl = document.getElementById('env')!
const workspaceEl = document.getElementById('workspace')!

const settingsStore = new SettingsStore()
const settings = loadSettings(settingsStore)
const fileService = new FileService()
const themeService = new ThemeService(settingsStore)

const themeBtn = document.getElementById('theme')!

/** Open the color-theme picker anchored at a point (or the status-bar button). */
function openThemePicker(x?: number, y?: number): void {
  const rect = themeBtn.getBoundingClientRect()
  const current = themeService.current()
  showContextMenu(
    x ?? rect.left,
    y ?? rect.top,
    THEMES.map((t) => ({
      label: t.label,
      checked: t.id === current,
      run: () => themeService.set(t.id)
    }))
  )
}

function refreshThemeLabel(): void {
  themeBtn.textContent = `◑ ${themeService.currentLabel()}`
}
refreshThemeLabel()
themeBtn.addEventListener('click', () => openThemePicker())
window.addEventListener('vidus:theme', refreshThemeLabel)

function setStatus(s: EditorStatus): void {
  let text = `Ln ${s.line + 1}, Col ${s.column + 1}`
  if (s.cursors > 1) text += ` · ${s.cursors} cursors`
  if (s.selected > 0) text += ` · ${s.selected} selected`
  posEl.textContent = text
  langEl.textContent = s.languageId
  eolEl.textContent = s.eol
}

/** Language-server status for the active editor, shown in the status bar. */
type LspStatusState = 'none' | 'starting' | 'ready' | 'unavailable'
const lspEl = document.getElementById('lsp')!
function updateLspStatus(state: LspStatusState, lang: string): void {
  switch (state) {
    case 'ready':
      lspEl.textContent = '● LSP'
      lspEl.title = `Language server connected${lang ? ` (${lang})` : ''}`
      break
    case 'starting':
      lspEl.textContent = '◌ LSP'
      lspEl.title = 'Language server starting…'
      break
    case 'unavailable':
      lspEl.textContent = '○ LSP'
      lspEl.title =
        'No language server running. Install one (e.g. typescript-language-server, pyright) for go-to-definition, references, rename, and format.'
      break
    default:
      lspEl.textContent = ''
      lspEl.title = ''
  }
  lspEl.classList.toggle('is-ready', state === 'ready')
}

function setWorkspaceLabel(root: string): void {
  workspaceEl.textContent = baseName(root)
  workspaceEl.title = root
}

// ── LSP helpers ──────────────────────────────────────────────────────────────

function pathToUri(p: string): string {
  let path = p.replace(/\\/g, '/')
  if (!path.startsWith('/')) path = `/${path}` // C:/x → /C:/x
  return `file://${encodeURI(path)}`
}

function fileDir(p: string): string {
  const i = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'))
  return i >= 0 ? p.slice(0, i) : ''
}

/** Inverse of pathToUri — best-effort, for diagnostics whose file isn't open. */
function uriToPath(uri: string): string {
  let p = decodeURI(uri.replace(/^file:\/\//, ''))
  if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1) // /C:/x → C:/x
  return p
}

/** The precise languageId a TS/Python server expects (distinguishes JSX/TSX). */
function lspLanguageId(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase()
  if (ext === 'tsx') return 'typescriptreact'
  if (ext === 'jsx') return 'javascriptreact'
  if (ext === 'ts' || ext === 'mts' || ext === 'cts') return 'typescript'
  if (ext === 'js' || ext === 'mjs' || ext === 'cjs') return 'javascript'
  if (ext === 'py' || ext === 'pyw') return 'python'
  return 'plaintext'
}

const scratch = [
  '// Vidus — Phase 4: files & the explorer.',
  '//',
  '//  • click "Open Folder" in the Explorer panel (left)',
  '//  • click any file in the tree to open it in a tab here',
  '//  • edit it — the tab shows a ● when there are unsaved changes',
  '//  • press Ctrl+S to save back to disk',
  '//',
  '// This is a scratch buffer (not a file). Open a real file to edit it.',
  ''
].join('\n')

const editors: Editor[] = []
let activeEditor: Editor | null = null

/** Path-aware handle to the focused editor, for Save As / Run File commands. */
interface EditorHandle {
  getPath(): string | undefined
  /** Save to disk, prompting Save As when the buffer is untitled. Returns the path or undefined if cancelled. */
  save(): Promise<string | undefined>
  /** Always prompt for a new location. */
  saveAs(): Promise<string | undefined>
}
let activeHandle: EditorHandle | null = null

/**
 * Open file editors register a reconciler so they can react when their file
 * changes on disk (external edit, git, or the agent). Keyed reconcilers receive
 * the set of changed paths (normalized for cross-platform comparison).
 */
const fileReconcilers = new Set<(changed: Set<string>) => void>()
const normPath = (p: string): string => p.replace(/\\/g, '/').toLowerCase()

// Open file editors by path (for "reveal at position" from Problems / go-to-def),
// uri↔path for diagnostics, and reveals queued until a file finishes loading.
const editorsByPath = new Map<string, Editor>()
const pathByUri = new Map<string, string>()
const pendingReveals = new Map<string, { line: number; col: number }>()
const diagnostics = new DiagnosticsStore()
const references = new ReferencesStore()

// Observers notified when the active editor changes or its content edits (Symbols panel).
const activeEditorListeners = new Set<() => void>()
function notifyActiveEditor(): void {
  for (const cb of activeEditorListeners) cb()
}

/** Open `path` (or focus it) and move the caret to (line, col), even if it's still loading. */
function openAt(path: string, line: number, col: number): void {
  dock.openFile(path, baseName(path))
  const ed = editorsByPath.get(path)
  if (ed) ed.revealPosition(line, col)
  else pendingReveals.set(path, { line, col })
}

/** F12: ask the language server for the definition and jump there. */
async function goToDefinition(uri: string, line: number, character: number): Promise<void> {
  const lsp = window.vidus?.lsp
  if (!lsp) return
  const loc = await lsp.definition({ uri, line, character })
  if (!loc) {
    toasts.info('No definition found.')
    return
  }
  openAt(loc.path, loc.line, loc.character)
}

/** F2: prompt for a new name and apply the server's workspace-wide rename edits. */
async function renameSymbol(uri: string, line: number, character: number): Promise<void> {
  const lsp = window.vidus?.lsp
  if (!lsp) return
  const newName = window.prompt('Rename symbol to:')?.trim()
  if (!newName) return
  const changes = await lsp.rename({ uri, line, character, newName })
  if (!changes || changes.length === 0) {
    toasts.info('Nothing to rename, or the server declined.')
    return
  }
  let touched = 0
  let edits = 0
  for (const change of changes) {
    edits += change.edits.length
    const open = editorsByPath.get(change.path)
    if (open) {
      open.applyTextEdits(change.edits as LspTextEdit[]) // undoable; user saves
    } else {
      try {
        const text = await fileService.readFile(change.path)
        await fileService.writeFile(change.path, applyLspEdits(text, change.edits as LspTextEdit[]))
      } catch {
        continue // unreadable/locked — skip this file
      }
    }
    touched++
  }
  toasts.success(`Renamed across ${touched} file${touched === 1 ? '' : 's'} (${edits} edits).`)
}

/** The identifier under (line, character) in `text`, for labelling a search. */
function wordAt(text: string, line: number, character: number): string {
  const ln = text.split(/\r\n|\r|\n/)[line]
  if (!ln) return ''
  const isWord = (c: string): boolean => /[A-Za-z0-9_$]/.test(c)
  let s = character
  let e = character
  while (s > 0 && isWord(ln[s - 1])) s--
  while (e < ln.length && isWord(ln[e])) e++
  return ln.slice(s, e)
}

/** Shift+F12: ask the language server for all references and list them in a panel. */
async function findReferences(uri: string, line: number, character: number): Promise<void> {
  const lsp = window.vidus?.lsp
  if (!lsp) return
  const refs = await lsp.references({ uri, line, character })
  if (!refs || refs.length === 0) {
    toasts.info('No references found.')
    return
  }
  references.set(wordAt(activeEditor?.getText() ?? '', line, character), refs)
  dock.focusOrOpenView('references', 'References')
}

/** The shell command that runs a file of the given path, or null if unknown. */
function runCommandForPath(path: string): string | null {
  const ext = path.split('.').pop()?.toLowerCase()
  const q = `"${path}"`
  switch (ext) {
    case 'py':
    case 'pyw':
      return `python ${q}`
    case 'js':
    case 'mjs':
    case 'cjs':
      return `node ${q}`
    case 'ts':
    case 'mts':
    case 'cts':
      return `npx -y tsx ${q}`
    case 'sh':
      return `bash ${q}`
    case 'rb':
      return `ruby ${q}`
    case 'go':
      return `go run ${q}`
    default:
      return null
  }
}

// ── Views ───────────────────────────────────────────────────────────────────

const registry: ViewRegistry = {
  editor: {
    mount(container, ctx: ViewContext) {
      const lsp = window.vidus?.lsp
      let path = typeof ctx.params?.path === 'string' ? ctx.params.path : undefined
      const isScratch = ctx.params?.scratch === true

      // LSP is wired only for files opened with a path at mount (the common
      // case). A New File saved later via Save As gets full LSP when reopened.
      const hasInitialPath = Boolean(path)
      const uri = path ? pathToUri(path) : ''
      const lspLang = path ? lspLanguageId(path) : ''
      const root = path ? localStorage.getItem('vidus.workspace') || fileDir(path) : ''
      let lspAvailable = false
      let lspState: LspStatusState = 'none'
      let version = 1
      let changeTimer: number | undefined
      let diagUnsub: (() => void) | null = null
      let dirty = false
      let conflictPending = false

      // Reflect this editor's language-server state into the status bar, but only
      // while it's the active editor (each editor owns its own state).
      const publishLsp = (): void => {
        if (activeEditor === ed) updateLspStatus(lspState, lspLang)
      }

      const persist = async (target: string): Promise<void> => {
        await fileService.writeFile(target, ed.getText())
        ed.markClean()
        dirty = false
        ctx.setDirty(false)
      }

      // Prompt for a location, retarget this editor to it (title, language,
      // grammar, persisted params), and write the current contents.
      const saveAs = async (): Promise<string | undefined> => {
        const chosen = await fileService.saveFileDialog(path ? baseName(path) : 'untitled.txt')
        if (!chosen) return undefined
        path = chosen
        editorsByPath.set(chosen, ed)
        ctx.setParams({ path: chosen })
        ctx.setTitle(baseName(chosen))
        ed.setLanguageId(getLanguageId(chosen))
        ed.setGrammar(getTreeSitterGrammar(chosen))
        await persist(chosen)
        return chosen
      }

      // Save to the current path, or prompt Save As for an untitled buffer.
      const save = async (): Promise<string | undefined> => {
        if (!path) return saveAs()
        await persist(path)
        return path
      }

      const ed = new Editor(container, {
        initialText: path ? '' : isScratch ? scratch : '',
        fontFamily: settings.fontFamily,
        fontSize: settings.fontSize,
        languageId: path ? getLanguageId(path) : isScratch ? 'typescript' : 'plaintext',
        grammar: path ? getTreeSitterGrammar(path) : isScratch ? 'typescript' : null,
        onStatus: setStatus,
        onFocus: () => {
          activeEditor = ed
          activeHandle = { getPath: () => path, save, saveAs }
          notifyActiveEditor()
          publishLsp()
        },
        onModified: () => {
          dirty = true
          ctx.setDirty(true)
        },
        onSave: () => void save(),
        onSaveAs: () => void saveAs(),
        onChange: () => {
          notifyActiveEditor() // refresh the symbols outline
          if (hasInitialPath && lsp && lspAvailable) {
            if (changeTimer) window.clearTimeout(changeTimer)
            changeTimer = window.setTimeout(() => {
              void lsp.didChange({ uri, version: ++version, text: ed.getText() })
            }, 250)
          }
        },
        lspComplete:
          hasInitialPath && lsp
            ? async (line, character) => {
                if (!lspAvailable) return []
                const items = await lsp.completion({ uri, line, character })
                return items.map((it) => ({
                  label: it.label,
                  kind: it.kind as CompletionItem['kind'],
                  insertText: it.insertText
                }))
              }
            : undefined,
        lspHover:
          hasInitialPath && lsp
            ? (line, character) =>
                lspAvailable ? lsp.hover({ uri, line, character }) : Promise.resolve(null)
            : undefined,
        lspSignature:
          hasInitialPath && lsp
            ? (line, character) =>
                lspAvailable ? lsp.signatureHelp({ uri, line, character }) : Promise.resolve(null)
            : undefined,
        onDefinition:
          hasInitialPath && lsp
            ? (line, character) => {
                if (lspAvailable) void goToDefinition(uri, line, character)
              }
            : undefined,
        onRename:
          hasInitialPath && lsp
            ? (line, character) => {
                if (lspAvailable) void renameSymbol(uri, line, character)
              }
            : undefined,
        onReferences:
          hasInitialPath && lsp
            ? (line, character) => {
                if (lspAvailable) void findReferences(uri, line, character)
              }
            : undefined,
        lspFormat:
          hasInitialPath && lsp
            ? async () => (lspAvailable ? lsp.format({ uri, tabSize: 2 }) : [])
            : undefined,
        getBreakpoints: () => (path ? debugService.breakpointsFor(path) : []),
        onToggleBreakpoint: (line) => {
          if (path) debugService.toggleBreakpoint(path, line)
        },
        getPausedLine: () => (path ? debugService.pausedLineIn(path) : -1)
      })
      // Repaint this editor's gutter when breakpoints / the paused line change.
      const unsubDebug = debugService.subscribe(() => ed.redraw())
      editors.push(ed)
      activeEditor = ed
      activeHandle = { getPath: () => path, save, saveAs }

      container.addEventListener('contextmenu', (e) => {
        e.preventDefault()
        ed.focus()
        showEditorContextMenu(e.clientX, e.clientY)
      })

      // Reconcile with disk when this file changes externally (git, agent, editor).
      const reconcile = (changed: Set<string>): void => {
        const p = path
        if (!p || !changed.has(normPath(p))) return
        void fileService
          .readFile(p)
          .then(async (disk) => {
            if (disk === ed.getText()) return // our own save, or no real change
            if (!dirty) {
              ed.setText(disk)
            } else if (!conflictPending) {
              conflictPending = true
              const reload = await toasts.confirm(
                `${baseName(p)} changed on disk, but you have unsaved changes here. Reload from disk and discard your changes?`,
                { confirmLabel: 'Reload', cancelLabel: 'Keep mine', danger: true }
              )
              conflictPending = false
              if (reload) {
                ed.setText(disk)
                dirty = false
                ctx.setDirty(false)
              }
            }
          })
          .catch(() => {
            /* file deleted or unreadable — keep the buffer so the user can re-save */
          })
      }
      fileReconcilers.add(reconcile)

      if (path) {
        const filePath = path
        editorsByPath.set(filePath, ed)
        if (uri) pathByUri.set(uri, filePath)
        void fileService
          .readFile(filePath)
          .then((text) => {
            ed.setText(text)
            // Apply a reveal that was queued (e.g. from Problems / go-to-def) before load.
            const pending = pendingReveals.get(filePath)
            if (pending) {
              pendingReveals.delete(filePath)
              ed.revealPosition(pending.line, pending.col)
            }
            if (lsp && uri && root && lspLang !== 'plaintext') {
              diagUnsub = lsp.onDiagnostics((p) => {
                if (p.uri === uri) ed.setDiagnostics(p.diagnostics)
              })
              lspState = 'starting'
              publishLsp()
              void lsp
                .didOpen({ uri, languageId: lspLang, root, version, text })
                .then(({ available }) => {
                  lspAvailable = available
                  lspState = available ? 'ready' : 'unavailable'
                  publishLsp()
                })
            }
          })
          .catch((err) =>
            ed.setText(
              `// Could not open ${filePath}\n// ${err instanceof Error ? err.message : err}\n`
            )
          )
      }

      return {
        focus: () => ed.focus(),
        dispose: () => {
          if (changeTimer) window.clearTimeout(changeTimer)
          diagUnsub?.()
          unsubDebug()
          if (lspAvailable && lsp) void lsp.didClose(uri)
          fileReconcilers.delete(reconcile)
          if (path && editorsByPath.get(path) === ed) editorsByPath.delete(path)
          if (uri) pathByUri.delete(uri)
          const i = editors.indexOf(ed)
          if (i >= 0) editors.splice(i, 1)
          if (activeEditor === ed) {
            activeEditor = editors[editors.length - 1] ?? null
            updateLspStatus('none', '') // surviving editor republishes on focus
          }
          if (activeHandle?.getPath() === path && activeEditor !== ed) activeHandle = null
          ed.dispose()
        }
      }
    }
  },

  explorer: {
    mount(container, ctx: ViewContext) {
      // The explorer mounts during DockManager construction, before the `dock`
      // const is assigned — so dock access is guarded and the subscription is
      // deferred to a microtask (by then `dock` exists).
      const view = new ExplorerView(container, {
        fileService,
        openFile: (p, t) => ctx.openFile(p, t),
        onRootChange: setWorkspaceLabel,
        openEditors: () => {
          try {
            return dock.listEditors()
          } catch {
            return []
          }
        },
        focusEditor: (id) => {
          try {
            dock.focusPanel(id)
          } catch {
            /* dock not ready */
          }
        },
        closeEditor: (id) => {
          try {
            dock.closePanelById(id)
          } catch {
            /* dock not ready */
          }
        },
        subscribeEditors: (cb) => {
          let unsub = (): void => {}
          queueMicrotask(() => {
            try {
              unsub = dock.onLayoutChange(cb)
              cb() // initial populate now that dock exists
            } catch {
              /* dock not ready */
            }
          })
          return () => unsub()
        },
        recentFolders: () => recentFolders(),
        openFolderPath: (path) => applyWorkspace(path)
      })
      return { dispose: () => view.dispose() }
    }
  },

  agent: {
    mount(container) {
      const panel = new AgentPanel(container, {
        getWorkspaceRoot: () => localStorage.getItem('vidus.workspace')
      })
      return { dispose: () => panel.dispose() }
    }
  },

  terminal: {
    mount(container) {
      const panel = new TerminalPanel(container, {
        getWorkspaceRoot: () => localStorage.getItem('vidus.workspace')
      })
      return { dispose: () => panel.dispose() }
    }
  },

  problems: {
    mount(container) {
      const panel = new ProblemsPanel(container, {
        store: diagnostics,
        open: (uri, line, character) =>
          openAt(pathByUri.get(uri) ?? uriToPath(uri), line, character),
        label: (uri) => baseName(pathByUri.get(uri) ?? uriToPath(uri))
      })
      return { dispose: () => panel.dispose() }
    }
  },

  references: {
    mount(container) {
      const panel = new ReferencesPanel(container, {
        store: references,
        open: (path, line, character) => openAt(path, line, character),
        label: (path) => baseName(path)
      })
      return { dispose: () => panel.dispose() }
    }
  },

  symbols: {
    mount(container) {
      const panel = new SymbolsPanel(container, {
        getActive: () => {
          if (!activeEditor) return null
          const p = activeHandle?.getPath()
          return { text: activeEditor.getText(), grammar: p ? getTreeSitterGrammar(p) : null }
        },
        subscribe: (cb) => {
          activeEditorListeners.add(cb)
          return () => activeEditorListeners.delete(cb)
        },
        reveal: (line, column) => activeEditor?.revealPosition(line, column)
      })
      return { dispose: () => panel.dispose() }
    }
  },

  settings: {
    mount(container) {
      // Lazy deps: this view may mount (from a persisted layout) before the
      // composition root finishes wiring services. `buildSettingsDeps` is a hoisted
      // function and SettingsPanel defers its first render until it returns non-null.
      const panel = new SettingsPanel(container, () => buildSettingsDeps())
      return { dispose: () => panel.dispose() }
    }
  },

  welcome: {
    mount(container) {
      const panel = new WelcomePanel(container, () => buildWelcomeDeps())
      return { dispose: () => panel.dispose() }
    }
  },

  debug: {
    mount(container) {
      const panel = new DebugPanel(container, {
        start: () => void startDebugging(),
        reveal: (file, line) => openAt(file, line, 0),
        listConfigs: () => discoverLaunchConfigs(),
        startConfig: (name) =>
          void discoverLaunchConfigs().then((cfgs) => {
            const cfg = cfgs.find((c) => c.name === name)
            if (cfg) void startLaunchConfig(cfg)
          })
      })
      return { dispose: () => panel.dispose() }
    }
  }
}

// ── Default layout: Explorer | Editor | Agent ───────────────────────────────

const defaultLayout: SerializedLayout = {
  root: {
    kind: 'split',
    id: 'root',
    dir: 'col',
    sizes: [0.72, 0.28],
    children: [
      {
        kind: 'split',
        id: 'top',
        dir: 'row',
        sizes: [0.2, 0.55, 0.25],
        children: [
          {
            kind: 'tabs',
            id: 'g_explorer',
            panels: ['p_explorer'],
            active: 'p_explorer'
          },
          {
            kind: 'tabs',
            id: 'g_editor',
            panels: ['p_welcome', 'p_editor'],
            active: 'p_welcome'
          },
          { kind: 'tabs', id: 'g_agent', panels: ['p_agent'], active: 'p_agent' }
        ]
      },
      {
        kind: 'tabs',
        id: 'g_terminal',
        panels: ['p_terminal', 'p_problems'],
        active: 'p_terminal'
      }
    ]
  },
  panels: [
    { id: 'p_explorer', viewType: 'explorer', title: 'Explorer' },
    { id: 'p_welcome', viewType: 'welcome', title: 'Welcome' },
    { id: 'p_editor', viewType: 'editor', title: 'scratch', params: { scratch: true } },
    { id: 'p_agent', viewType: 'agent', title: 'Agent' },
    { id: 'p_terminal', viewType: 'terminal', title: 'Terminal' },
    { id: 'p_problems', viewType: 'problems', title: 'Problems' }
  ]
}

// Re-authorize a previously-opened workspace for fs access before the Explorer
// (mounted during dock construction) makes its first read. The IPC message is
// enqueued ahead of any readDir, so the root is registered in time.
const restoredRoot = localStorage.getItem('vidus.workspace')
if (restoredRoot) {
  void fileService.registerRoot(restoredRoot)
  void configureLspServers(restoredRoot)
}

const dock = new DockManager(stage, registry, defaultLayout)

// React to external file changes (git, the agent, another editor): refresh the
// explorer and let each open editor reconcile with disk.
window.vidus?.fs.onChanged((paths) => {
  ExplorerView.refreshTrees()
  const changed = new Set(paths.map(normPath))
  for (const reconcile of fileReconcilers) reconcile(changed)
})

// Status-bar problem count, kept in sync with the diagnostics store.
const problemsEl = document.getElementById('problems')!
function updateProblems(): void {
  const { errors, warnings } = diagnostics.counts()
  problemsEl.textContent = `✕ ${errors}  ⚠ ${warnings}`
  problemsEl.classList.toggle('has-errors', errors > 0)
}
diagnostics.onChange(updateProblems)
updateProblems()
problemsEl.addEventListener('click', () => dock.focusOrOpenView('problems', 'Problems'))

document.getElementById('newfile')!.addEventListener('click', () => newFile())
document.getElementById('run')!.addEventListener('click', () => void runActiveFile())

// ── Activity bar: icon rail that focuses/opens dock panels ───────────────────
const activitybar = document.getElementById('activitybar')!
activitybar.setAttribute('role', 'toolbar')
activitybar.setAttribute('aria-label', 'Primary')
function activityBtn(icon: string, label: string, view: string): HTMLButtonElement {
  const b = document.createElement('button')
  b.className = 'activitybar__btn'
  b.type = 'button'
  b.title = label
  b.setAttribute('aria-label', label) // the glyph isn't a meaningful name for AT
  b.textContent = icon
  b.addEventListener('click', () => dock.focusOrOpenView(view, label))
  return b
}
const activityTop = document.createElement('div')
activityTop.className = 'activitybar__group'
activityTop.append(
  activityBtn('⌂', 'Welcome', 'welcome'),
  activityBtn('☰', 'Explorer', 'explorer'),
  activityBtn('✦', 'Agent', 'agent'),
  activityBtn('⦿', 'Debug', 'debug'),
  activityBtn('❯', 'Terminal', 'terminal'),
  activityBtn('⚠', 'Problems', 'problems')
)
const activityBottom = document.createElement('div')
activityBottom.className = 'activitybar__group'
activityBottom.append(activityBtn('⚙', 'Settings', 'settings'))
activitybar.append(activityTop, activityBottom)

// Stream debugger events into the renderer state; surface engine errors as toasts.
debugService.init((msg) => toasts.error(msg))

// Guard against losing unsaved work on window close / reload. Electron shows a
// native confirm dialog when a beforeunload handler cancels the unload.
window.addEventListener('beforeunload', (e) => {
  if (dock.hasUnsavedChanges()) {
    e.preventDefault()
    e.returnValue = ''
  }
})

// Restore the workspace label if a folder was opened previously.
const savedWorkspace = localStorage.getItem('vidus.workspace')
if (savedWorkspace) setWorkspaceLabel(savedWorkspace)

// ── Commands + palette ──────────────────────────────────────────────────────

const RECENT_KEY = 'vidus.recentFolders'

function recentFolders(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    const arr = raw ? JSON.parse(raw) : []
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

/** Make `dir` the active workspace (authorize fs, persist, refresh, record recent). */
function applyWorkspace(dir: string): void {
  void fileService.registerRoot(dir)
  localStorage.setItem('vidus.workspace', dir)
  setWorkspaceLabel(dir)
  ExplorerView.refreshAll(dir)
  void configureLspServers(dir)
  const recent = [dir, ...recentFolders().filter((d) => d !== dir)].slice(0, 8)
  localStorage.setItem(RECENT_KEY, JSON.stringify(recent))
}

/** Read the workspace's vidus.lsp.json (if any) and push server overrides to main. */
async function configureLspServers(root: string): Promise<void> {
  const lsp = window.vidus?.lsp
  if (!lsp) return
  let overrides: Record<string, { cmd: string; args: string[] }> = {}
  try {
    overrides = parseLspServers(await fileService.readFile(joinPath(root, 'vidus.lsp.json')))
  } catch {
    /* absent — fall back to built-in defaults */
  }
  void lsp.setServers(overrides)
}

async function openWorkspace(): Promise<void> {
  const dir = await fileService.openFolder()
  if (!dir) return
  applyWorkspace(dir)
}

/** Open a new, untitled editor tab. Save (Ctrl+S) prompts for a location. */
function newFile(): void {
  dock.openView('editor', 'untitled', { isNew: true })
}

/** Get the most-recent terminal, opening one if none exist. */
function ensureTerminal(): TerminalPanel {
  let term = TerminalPanel.latest()
  if (!term) {
    dock.openView('terminal', 'Terminal')
    term = TerminalPanel.latest()
  }
  return term!
}

/** Save the active editor (Save As if untitled), then run it in a terminal. */
async function runActiveFile(): Promise<void> {
  const handle = activeHandle
  if (!handle) return
  const saved = await handle.save()
  if (!saved) return
  const cmd = runCommandForPath(saved)
  const term = ensureTerminal()
  void term.runCommand(cmd ?? `echo "Vidus: don't know how to run ${baseName(saved)}"`)
}

// ── Tasks: npm scripts + custom vidus.tasks.json, run in a terminal ──────────

let lastTask: Task | null = ((): Task | null => {
  try {
    return JSON.parse(localStorage.getItem('vidus.lastTask') || 'null') as Task | null
  } catch {
    return null
  }
})()

/** Read the workspace's package.json + vidus.tasks.json and parse runnable tasks. */
async function discoverTasks(): Promise<Task[]> {
  const root = localStorage.getItem('vidus.workspace')
  if (!root) return []
  const read = async (name: string): Promise<string | null> => {
    try {
      return await fileService.readFile(joinPath(root, name))
    } catch {
      return null // file absent or unreadable
    }
  }
  const [pkg, custom] = await Promise.all([read('package.json'), read('vidus.tasks.json')])
  return parseTasks(pkg, custom)
}

/** Run a task in the workspace terminal and remember it for "Rerun Last Task". */
function runTask(task: Task): void {
  lastTask = task
  localStorage.setItem('vidus.lastTask', JSON.stringify(task))
  void ensureTerminal().runCommand(task.command)
}

/** Open the task picker (Run Task…), discovering tasks from the workspace first. */
async function openTaskPicker(): Promise<void> {
  if (!localStorage.getItem('vidus.workspace')) {
    toasts.info('Open a folder to run tasks.')
    return
  }
  const tasks = await discoverTasks()
  if (!tasks.length) {
    toasts.info('No tasks found (add package.json scripts or a vidus.tasks.json).')
    return
  }
  taskPicker.show(tasks)
}

/** F5: start debugging the active file, or continue if already paused (Node, zero-install). */
async function startDebugging(): Promise<void> {
  if (debugService.getState() === 'paused') {
    debugService.continue()
    return
  }
  if (debugService.isActive()) return
  const handle = activeHandle
  if (!handle) {
    toasts.info('Open a file to debug.')
    return
  }
  const saved = await handle.save()
  if (!saved) return
  if (!/\.(c|m)?js$/i.test(saved)) {
    toasts.warn('The debugger runs JavaScript with Node. Open a .js/.mjs/.cjs file.')
    return
  }
  const root = localStorage.getItem('vidus.workspace') || fileDir(saved)
  dock.focusOrOpenView('debug', 'Debug')
  await debugService.start(saved, root)
}

// ── Launch configurations: named Node debug targets from vidus.launch.json ───

let lastLaunch: LaunchConfig | null = ((): LaunchConfig | null => {
  try {
    return JSON.parse(localStorage.getItem('vidus.lastLaunch') || 'null') as LaunchConfig | null
  } catch {
    return null
  }
})()

/** True for an OS-absolute path (POSIX `/…` or Windows `C:\…`). */
function isAbsolutePath(p: string): boolean {
  return /^([A-Za-z]:[\\/]|[\\/])/.test(p)
}

/** Read the workspace's vidus.launch.json and parse its configurations. */
async function discoverLaunchConfigs(): Promise<LaunchConfig[]> {
  const root = localStorage.getItem('vidus.workspace')
  if (!root) return []
  try {
    return parseLaunchConfigs(await fileService.readFile(joinPath(root, 'vidus.launch.json')))
  } catch {
    return [] // file absent or unreadable
  }
}

/** Resolve a config's program/cwd against the workspace root and start the Node debugger. */
async function startLaunchConfig(config: LaunchConfig): Promise<void> {
  if (debugService.isActive()) {
    toasts.info('A debug session is already running.')
    return
  }
  const root = localStorage.getItem('vidus.workspace') || ''
  const program = isAbsolutePath(config.program) ? config.program : joinPath(root, config.program)
  if (!/\.(c|m)?js$/i.test(program)) {
    toasts.warn('The debugger runs JavaScript with Node. Point "program" at a .js/.mjs/.cjs file.')
    return
  }
  const cwd = config.cwd ? (isAbsolutePath(config.cwd) ? config.cwd : joinPath(root, config.cwd)) : root
  lastLaunch = config
  localStorage.setItem('vidus.lastLaunch', JSON.stringify(config))
  dock.focusOrOpenView('debug', 'Debug')
  await debugService.start(program, cwd || fileDir(program), config.args ?? [])
}

/** Open the launch-config picker (Start Configuration…), discovering configs first. */
async function openLaunchPicker(): Promise<void> {
  if (!localStorage.getItem('vidus.workspace')) {
    toasts.info('Open a folder to use launch configurations.')
    return
  }
  const configs = await discoverLaunchConfigs()
  if (!configs.length) {
    toasts.info('No launch configurations (add a vidus.launch.json with a "configurations" array).')
    return
  }
  launchPicker.show(configs)
}

/** F9: toggle a breakpoint on the active editor's current line. */
function toggleBreakpointAtCaret(): void {
  const path = activeHandle?.getPath()
  if (!path || !activeEditor) {
    toasts.info('Open a file to set breakpoints.')
    return
  }
  debugService.toggleBreakpoint(path, activeEditor.caretLine())
}

function stepFontSize(delta: number): void {
  const cur = Number(sizeSel.value)
  const idx = FONT_SIZES.indexOf(cur)
  const next = FONT_SIZES[Math.max(0, Math.min(FONT_SIZES.length - 1, idx + delta))]
  if (next !== cur) {
    sizeSel.value = String(next)
    applyFont()
  }
}

const commands = new CommandRegistry()
commands.register({ id: 'file.new', title: 'New File', key: 'Ctrl+N', run: () => newFile() })
commands.register({ id: 'file.save', title: 'Save', run: () => void activeHandle?.save() })
commands.register({ id: 'file.saveAs', title: 'Save As…', run: () => void activeHandle?.saveAs() })
commands.register({
  id: 'file.run',
  title: 'Run File (without debugging)',
  key: 'Ctrl+F5',
  run: () => void runActiveFile()
})
commands.register({
  id: 'debug.start',
  title: 'Start / Continue Debugging',
  key: 'F5',
  run: () => void startDebugging()
})
commands.register({
  id: 'debug.stop',
  title: 'Stop Debugging',
  key: 'Shift+F5',
  run: () => debugService.stop()
})
commands.register({
  id: 'debug.stepOver',
  title: 'Debug: Step Over',
  key: 'F10',
  run: () => debugService.stepOver()
})
commands.register({
  id: 'debug.stepInto',
  title: 'Debug: Step Into',
  key: 'F11',
  run: () => debugService.stepInto()
})
commands.register({
  id: 'debug.stepOut',
  title: 'Debug: Step Out',
  key: 'Shift+F11',
  run: () => debugService.stepOut()
})
commands.register({
  id: 'debug.toggleBreakpoint',
  title: 'Toggle Breakpoint',
  key: 'F9',
  run: () => toggleBreakpointAtCaret()
})
commands.register({
  id: 'debug.conditionalBreakpoint',
  title: 'Debug: Add Conditional Breakpoint…',
  run: () => {
    const path = activeHandle?.getPath()
    if (!path || !activeEditor) {
      toasts.info('Open a file to set a breakpoint.')
      return
    }
    const line = activeEditor.caretLine()
    const existing = debugService.conditionFor(path, line) ?? ''
    const condition = window.prompt('Breakpoint condition (JavaScript expression):', existing)
    if (condition === null) return // cancelled
    debugService.setBreakpointCondition(path, line, condition)
  }
})
commands.register({
  id: 'view.debug',
  title: 'View: Debug',
  run: () => dock.focusOrOpenView('debug', 'Debug')
})
commands.register({ id: 'workspace.open', title: 'Open Folder…', run: () => void openWorkspace() })
commands.register({ id: 'layout.reset', title: 'Reset Layout', run: () => dock.resetLayout() })
commands.register({
  id: 'layout.lock',
  title: 'Toggle Lock Layout',
  run: () => {
    const locked = dock.toggleLock()
    toasts.info(locked ? 'Layout locked — panels can’t be dragged.' : 'Layout unlocked.')
  }
})
commands.register({
  id: 'view.explorer',
  title: 'View: Explorer',
  run: () => dock.focusOrOpenView('explorer', 'Explorer')
})
commands.register({
  id: 'view.agent',
  title: 'View: Agent',
  run: () => dock.focusOrOpenView('agent', 'Agent')
})
commands.register({
  id: 'view.problems',
  title: 'View: Problems',
  run: () => dock.focusOrOpenView('problems', 'Problems')
})
commands.register({
  id: 'view.symbols',
  title: 'View: Symbols',
  run: () => dock.focusOrOpenView('symbols', 'Symbols')
})
commands.register({
  id: 'view.reopenClosed',
  title: 'Reopen Closed Tab',
  key: 'Ctrl+Shift+T',
  run: () => dock.reopenClosed()
})
commands.register({ id: 'editor.find', title: 'Find', run: () => activeEditor?.openFind(false) })
commands.register({
  id: 'editor.replace',
  title: 'Replace',
  run: () => activeEditor?.openFind(true)
})
commands.register({
  id: 'editor.gotoLine',
  title: 'Go to Line…',
  run: () => activeEditor?.gotoLine()
})
commands.register({
  id: 'editor.goToDefinition',
  title: 'Go to Definition',
  run: () => activeEditor?.goToDefinitionAtCaret()
})
commands.register({
  id: 'editor.rename',
  title: 'Rename Symbol',
  run: () => activeEditor?.renameAtCaret()
})
commands.register({
  id: 'editor.findReferences',
  title: 'Find All References',
  run: () => activeEditor?.findReferencesAtCaret()
})
commands.register({
  id: 'editor.format',
  title: 'Format Document',
  run: () => void activeEditor?.format()
})
commands.register({
  id: 'editor.toggleComment',
  title: 'Toggle Line Comment',
  run: () => activeEditor?.toggleComment()
})
commands.register({
  id: 'editor.indent',
  title: 'Indent Lines',
  run: () => activeEditor?.changeIndent(false)
})
commands.register({
  id: 'editor.outdent',
  title: 'Outdent Lines',
  run: () => activeEditor?.changeIndent(true)
})
commands.register({
  id: 'editor.moveLineUp',
  title: 'Move Line Up',
  run: () => activeEditor?.moveLines(-1)
})
commands.register({
  id: 'editor.moveLineDown',
  title: 'Move Line Down',
  run: () => activeEditor?.moveLines(1)
})
commands.register({
  id: 'editor.duplicateLine',
  title: 'Duplicate Line',
  run: () => activeEditor?.duplicateLines(true)
})
commands.register({
  id: 'editor.deleteLine',
  title: 'Delete Line',
  run: () => activeEditor?.deleteLines()
})
commands.register({ id: 'font.increase', title: 'Increase Font Size', run: () => stepFontSize(1) })
commands.register({ id: 'font.decrease', title: 'Decrease Font Size', run: () => stepFontSize(-1) })
commands.register({
  id: 'terminal.new',
  title: 'New Terminal',
  key: 'Ctrl+`',
  run: () => dock.openView('terminal', 'Terminal')
})
commands.register({
  id: 'theme.select',
  title: 'Preferences: Color Theme…',
  run: () => openThemePicker()
})
commands.register({
  id: 'theme.cycle',
  title: 'Cycle Color Theme',
  run: () => themeService.cycle()
})
commands.register({
  id: 'view.settings',
  title: 'Preferences: Open Settings',
  key: 'Ctrl+,',
  run: () => dock.focusOrOpenView('settings', 'Settings')
})
commands.register({
  id: 'view.welcome',
  title: 'Help: Welcome',
  run: () => dock.focusOrOpenView('welcome', 'Welcome')
})
// Edit actions (also driven by the native menu). The editor owns these keys
// internally; these route through it so the menu and palette can trigger them too.
commands.register({ id: 'edit.undo', title: 'Undo', run: () => sendEditorKey('z') })
commands.register({ id: 'edit.redo', title: 'Redo', run: () => sendEditorKey('y') })
commands.register({ id: 'edit.cut', title: 'Cut', run: () => clip('cut') })
commands.register({ id: 'edit.copy', title: 'Copy', run: () => clip('copy') })
commands.register({ id: 'edit.paste', title: 'Paste', run: () => clip('paste') })
commands.register({ id: 'edit.selectAll', title: 'Select All', run: () => sendEditorKey('a') })
commands.register({ id: 'help.about', title: 'About Vidus', run: () => showAbout() })

const palette = new CommandPalette(commands)
commands.register({
  id: 'view.commandPalette',
  title: 'Command Palette',
  key: 'Ctrl+Shift+P',
  run: () => palette.toggle()
})

const quickOpen = new QuickOpen({
  listFiles: () => {
    const root = localStorage.getItem('vidus.workspace')
    return root ? fileService.listFiles(root) : Promise.resolve([])
  },
  openFile: (rel) => {
    const root = localStorage.getItem('vidus.workspace')
    if (root) dock.openFile(joinPath(root, rel), baseName(rel))
  }
})
commands.register({
  id: 'file.quickOpen',
  title: 'Go to File…',
  key: 'Ctrl+P',
  run: () => void quickOpen.toggle()
})

const taskPicker = new ListPicker<Task>({
  placeholder: 'Run task…',
  match: (t) => t.label,
  primary: (t) => t.label,
  secondary: (t) => `${t.source} · ${t.detail ?? t.command}`,
  emptyNoItems: 'No tasks found',
  emptyNoMatch: 'No matching tasks',
  onPick: runTask
})
commands.register({
  id: 'tasks.run',
  title: 'Tasks: Run Task…',
  key: 'Ctrl+Shift+B',
  run: () => void openTaskPicker()
})
commands.register({
  id: 'tasks.rerun',
  title: 'Tasks: Rerun Last Task',
  run: () => {
    if (lastTask) runTask(lastTask)
    else void openTaskPicker()
  }
})

const launchPicker = new ListPicker<LaunchConfig>({
  placeholder: 'Start configuration…',
  match: (c) => c.name,
  primary: (c) => c.name,
  secondary: (c) => [c.program, ...(c.args ?? [])].join(' '),
  emptyNoItems: 'No configurations',
  emptyNoMatch: 'No matching configurations',
  onPick: (c) => void startLaunchConfig(c)
})
commands.register({
  id: 'debug.selectConfig',
  title: 'Debug: Start Configuration…',
  run: () => void openLaunchPicker()
})
commands.register({
  id: 'debug.rerunConfig',
  title: 'Debug: Restart Last Configuration',
  run: () => {
    if (lastLaunch) void startLaunchConfig(lastLaunch)
    else void openLaunchPicker()
  }
})

// Keybindings: resolve a chord → command from the registry. Ctrl+K is a second
// default chord for the palette (alongside each command's own `key`).
const keybindings = new KeybindingService(
  commands,
  [{ chord: 'Ctrl+K', command: 'view.commandPalette' }],
  settingsStore
)

document.getElementById('omnibox')!.addEventListener('click', () => palette.open())

document.addEventListener('keydown', (e) => {
  const cmd = keybindings.resolve(e)
  if (cmd && commands.has(cmd)) {
    e.preventDefault()
    commands.run(cmd)
  }
})

// Native application menu → run the matching command in the renderer.
window.vidus?.menu.onInvoke((id) => commands.run(id))

// ── Menu bar ─────────────────────────────────────────────────────────────────

/** Drive an editor command by synthesizing the shortcut the editor already handles. */
function sendEditorKey(key: string, mods: { shift?: boolean } = {}): void {
  activeEditor?.focus()
  const target = (document.activeElement as HTMLElement | null) ?? document.body
  target.dispatchEvent(
    new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      metaKey: true,
      shiftKey: !!mods.shift
    })
  )
}

function clip(command: 'cut' | 'copy' | 'paste'): void {
  activeEditor?.focus()
  document.execCommand(command)
}

/** Right-click menu for the editor surface. Mirrors the common Edit actions. */
function showEditorContextMenu(x: number, y: number): void {
  showContextMenu(x, y, [
    { label: 'Cut', run: () => clip('cut') },
    { label: 'Copy', run: () => clip('copy') },
    { label: 'Paste', run: () => clip('paste') },
    'separator',
    { label: 'Go to Definition', run: () => activeEditor?.goToDefinitionAtCaret() },
    { label: 'Find All References', run: () => activeEditor?.findReferencesAtCaret() },
    { label: 'Rename Symbol', run: () => activeEditor?.renameAtCaret() },
    { label: 'Format Document', run: () => void activeEditor?.format() },
    'separator',
    { label: 'Find…', run: () => activeEditor?.openFind(false) },
    { label: 'Replace…', run: () => activeEditor?.openFind(true) },
    { label: 'Toggle Comment', run: () => activeEditor?.toggleComment() },
    { label: 'Go to Line…', run: () => activeEditor?.gotoLine() },
    'separator',
    { label: 'Command Palette…', run: () => palette.open() }
  ])
}

function showAbout(): void {
  const v = window.vidus?.versions
  toasts.info(
    `Vidus — a flexible, agent-native IDE. Built from scratch.\n` +
      (v ? `Electron ${v.electron} · Chromium ${v.chrome} · Node ${v.node}` : ''),
    { timeout: 8000 }
  )
}

// ── Font pickers ─────────────────────────────────────────────────────────────

const fontSel = document.getElementById('font') as HTMLSelectElement
const sizeSel = document.getElementById('size') as HTMLSelectElement

for (const opt of FONT_OPTIONS) {
  const el = document.createElement('option')
  el.value = opt.value
  el.textContent = opt.label
  fontSel.appendChild(el)
}
for (const size of FONT_SIZES) {
  const el = document.createElement('option')
  el.value = String(size)
  el.textContent = `${size}px`
  sizeSel.appendChild(el)
}
fontSel.value = settings.fontFamily
sizeSel.value = String(settings.fontSize)

function applyFont(): void {
  const fontFamily = fontSel.value
  const fontSize = Number(sizeSel.value)
  for (const ed of editors) ed.setFont(fontFamily, fontSize)
  saveSettings(settingsStore, { fontFamily, fontSize })
}
fontSel.addEventListener('change', applyFont)
sizeSel.addEventListener('change', applyFont)

/** Snapshot the live services as the Settings panel's dependencies. */
function buildSettingsDeps(): import('./workbench/settings-panel').SettingsPanelOptions {
  return {
    themes: THEMES,
    getTheme: () => themeService.current(),
    setTheme: (id) => themeService.set(id),
    fontOptions: FONT_OPTIONS,
    fontSizes: FONT_SIZES,
    getFont: () => ({ family: fontSel.value, size: Number(sizeSel.value) }),
    setFont: (family, size) => {
      fontSel.value = family
      sizeSel.value = String(size)
      applyFont()
    },
    // Only commands the keybinding service actually routes (those with a default
    // `key`). Editor-internal keys (typing, move-line, comment) are handled inside
    // the editor, so listing them here would be misleading — they're not reroutable yet.
    commands: commands
      .all()
      .filter((c) => c.key)
      .map((c) => ({ id: c.id, title: c.title })),
    getBindings: () => keybindings.list(),
    rebind: (chord, command) => keybindings.set(chord, command),
    resetBindings: () => keybindings.reset()
  }
}

/** Dependencies for the Welcome dashboard. */
function buildWelcomeDeps(): import('./workbench/welcome-panel').WelcomePanelOptions {
  const v = window.vidus?.versions
  return {
    actions: [
      { icon: '＋', label: 'New File', hint: 'Ctrl+N', run: () => newFile() },
      { icon: '📂', label: 'Open Folder…', run: () => void openWorkspace() },
      {
        icon: '▸',
        label: 'New Terminal',
        hint: 'Ctrl+`',
        run: () => dock.openView('terminal', 'Terminal')
      },
      { icon: '⌘', label: 'Command Palette', hint: 'Ctrl+K', run: () => palette.open() },
      {
        icon: '⚙',
        label: 'Settings',
        hint: 'Ctrl+,',
        run: () => dock.focusOrOpenView('settings', 'Settings')
      },
      { icon: '◑', label: 'Color Theme', run: () => openThemePicker() }
    ],
    recentFolders: () => recentFolders(),
    openRecent: (path) => applyWorkspace(path),
    baseName,
    version: v ? `Electron ${v.electron} · Node ${v.node}` : undefined
  }
}

const api = window.vidus
if (api) {
  envEl.textContent = `Electron ${api.versions.electron} · Node ${api.versions.node}`
}
