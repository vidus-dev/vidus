/**
 * Find/replace matching — pure, DOM-free, unit-testable. Compiles a query (literal,
 * regex, optionally whole-word, case-sensitive or not) into a matcher that finds
 * spans in a line and resolves a replacement (with capture groups in regex mode).
 */

export interface FindOptions {
  caseSensitive: boolean
  regex: boolean
  wholeWord: boolean
}

export interface LineMatch {
  start: number
  end: number
}

export interface Matcher {
  /** All match spans in `line` (left to right). */
  find(line: string): LineMatch[]
  /** The replacement text for one matched substring (regex mode resolves $1/$&). */
  replace(matched: string, replacement: string): string
}

export type CompileResult = { matcher: Matcher } | { error: string }

const SPECIAL = /[.*+?^${}()|[\]\\]/g

function escapeRegex(s: string): string {
  return s.replace(SPECIAL, '\\$&')
}

/** Compile a query into a matcher, or return an error (invalid regex). Empty query → no matches. */
export function compileQuery(query: string, opts: FindOptions): CompileResult {
  if (!query) return { matcher: { find: () => [], replace: (_m, r) => r } }

  let source = opts.regex ? query : escapeRegex(query)
  if (opts.wholeWord) source = `\\b(?:${source})\\b`
  const flags = opts.caseSensitive ? 'g' : 'gi'

  let globalRe: RegExp
  let singleRe: RegExp
  try {
    globalRe = new RegExp(source, flags)
    singleRe = new RegExp(source, opts.caseSensitive ? '' : 'i') // for group-aware replace
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Invalid pattern' }
  }

  return {
    matcher: {
      find(line) {
        const out: LineMatch[] = []
        globalRe.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = globalRe.exec(line)) !== null) {
          out.push({ start: m.index, end: m.index + m[0].length })
          if (m[0] === '') globalRe.lastIndex++ // avoid an infinite loop on zero-width matches
          if (out.length > 5000) break // per-line safety cap
        }
        return out
      },
      replace(matched, replacement) {
        // Literal mode: replacement is inserted verbatim (no $ substitution).
        // Regex mode: resolve capture groups against the matched text.
        return opts.regex ? matched.replace(singleRe, replacement) : replacement
      }
    }
  }
}
