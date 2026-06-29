import type { ITextBuffer } from '../core/text-buffer'
import type { LanguageDef } from './tokenizer'

/**
 * Completion sources. Today: language keywords + identifiers already present in
 * the buffer (prefix-matched). This sits behind a stable shape so a richer
 * source — e.g. an LSP server's semantic completions — can replace it later
 * without changing the editor's popup code.
 */

export type CompletionKind = 'keyword' | 'type' | 'constant' | 'word' | 'function'

export interface CompletionItem {
  label: string
  kind: CompletionKind
  /** Text to insert when accepted (defaults to `label`). LSP items may differ. */
  insertText?: string
}

const IDENT = /[A-Za-z_$][A-Za-z0-9_$]*/g

export function getCompletions(
  buffer: ITextBuffer,
  prefix: string,
  lang: LanguageDef
): CompletionItem[] {
  if (!prefix) return []
  const lower = prefix.toLowerCase()
  const seen = new Set<string>()
  const items: CompletionItem[] = []

  const add = (label: string, kind: CompletionKind): void => {
    if (label === prefix || seen.has(label)) return
    if (!label.toLowerCase().startsWith(lower)) return
    seen.add(label)
    items.push({ label, kind })
  }

  for (const kw of lang.keywords ?? []) add(kw, 'keyword')
  for (const t of lang.types ?? []) add(t, 'type')
  for (const c of lang.constants ?? []) add(c, 'constant')

  // identifiers already in the document
  const text = buffer.getText()
  let match: RegExpExecArray | null
  let guard = 0
  IDENT.lastIndex = 0
  while ((match = IDENT.exec(text)) !== null && guard < 20000) {
    guard++
    add(match[0], 'word')
  }

  items.sort((a, b) => a.label.length - b.label.length || a.label.localeCompare(b.label))
  return items.slice(0, 50)
}
