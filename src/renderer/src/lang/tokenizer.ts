/**
 * A small, stateful, line-based tokenizer.
 *
 * Each line is tokenized given the state it starts in (so block comments and
 * template strings can span lines). It's driven by a declarative `LanguageDef`,
 * so adding a language is just data. This sits behind a stable interface — a
 * Tree-sitter backend could replace it later without touching the editor.
 */

export type TokenType =
  | 'keyword'
  | 'string'
  | 'comment'
  | 'number'
  | 'function'
  | 'type'
  | 'property'
  | 'operator'
  | 'punctuation'
  | 'constant'
  | 'regexp'
  | 'plain'

export interface Token {
  start: number
  end: number
  type: TokenType
}

export enum LineState {
  Default = 0,
  BlockComment = 1,
  Template = 2
}

export interface LanguageDef {
  id: string
  lineComment?: string
  blockComment?: [string, string]
  keywords?: Set<string>
  types?: Set<string>
  constants?: Set<string>
  /** Single-line string delimiters, e.g. `"` and `'`. */
  quotes?: string[]
  /** Multi-line template delimiter, e.g. a backtick. */
  template?: string
  /** Mark an identifier/string immediately followed by `:` as a property. */
  detectProperty?: boolean
}

const OPERATOR = /[+\-*/%=<>!&|^~?:]/
const PUNCT = /[(){}[\];,.]/
const ID_START = /[A-Za-z_$]/
const ID_PART = /[A-Za-z0-9_$]/
const DIGIT = /[0-9]/
const NUM_BODY = /[0-9a-fA-FxXbBoO._]/

export function tokenizeLine(
  line: string,
  startState: LineState,
  lang: LanguageDef
): { tokens: Token[]; endState: LineState } {
  const tokens: Token[] = []
  const n = line.length
  let i = 0
  let state = startState

  // Resume a block comment or template string carried over from a prior line.
  if (state === LineState.BlockComment && lang.blockComment) {
    const close = line.indexOf(lang.blockComment[1])
    if (close === -1) {
      if (n > 0) tokens.push({ start: 0, end: n, type: 'comment' })
      return { tokens, endState: LineState.BlockComment }
    }
    tokens.push({ start: 0, end: close + lang.blockComment[1].length, type: 'comment' })
    i = close + lang.blockComment[1].length
    state = LineState.Default
  } else if (state === LineState.Template && lang.template) {
    const close = findUnescaped(line, 0, lang.template)
    if (close === -1) {
      if (n > 0) tokens.push({ start: 0, end: n, type: 'string' })
      return { tokens, endState: LineState.Template }
    }
    tokens.push({ start: 0, end: close + 1, type: 'string' })
    i = close + 1
    state = LineState.Default
  }

  while (i < n) {
    const ch = line[i]

    if (ch === ' ' || ch === '\t') {
      i++
      continue
    }

    // line comment
    if (lang.lineComment && line.startsWith(lang.lineComment, i)) {
      tokens.push({ start: i, end: n, type: 'comment' })
      break
    }

    // block comment
    if (lang.blockComment && line.startsWith(lang.blockComment[0], i)) {
      const close = line.indexOf(lang.blockComment[1], i + lang.blockComment[0].length)
      if (close === -1) {
        tokens.push({ start: i, end: n, type: 'comment' })
        state = LineState.BlockComment
        break
      }
      tokens.push({ start: i, end: close + lang.blockComment[1].length, type: 'comment' })
      i = close + lang.blockComment[1].length
      continue
    }

    // template string
    if (lang.template && ch === lang.template) {
      const close = findUnescaped(line, i + 1, lang.template)
      if (close === -1) {
        tokens.push({ start: i, end: n, type: 'string' })
        state = LineState.Template
        break
      }
      tokens.push({ start: i, end: close + 1, type: 'string' })
      i = close + 1
      continue
    }

    // single-line string
    if (lang.quotes && lang.quotes.includes(ch)) {
      const close = findUnescaped(line, i + 1, ch)
      const stop = close === -1 ? n : close + 1
      let type: TokenType = 'string'
      if (lang.detectProperty) {
        let k = stop
        while (k < n && line[k] === ' ') k++
        if (line[k] === ':') type = 'property'
      }
      tokens.push({ start: i, end: stop, type })
      i = stop
      continue
    }

    // number
    if (DIGIT.test(ch) || (ch === '.' && i + 1 < n && DIGIT.test(line[i + 1]))) {
      let j = i + 1
      while (j < n && NUM_BODY.test(line[j])) j++
      tokens.push({ start: i, end: j, type: 'number' })
      i = j
      continue
    }

    // identifier / keyword / function call
    if (ID_START.test(ch)) {
      let j = i + 1
      while (j < n && ID_PART.test(line[j])) j++
      const word = line.slice(i, j)
      let type: TokenType = 'plain'
      if (lang.keywords?.has(word)) type = 'keyword'
      else if (lang.constants?.has(word)) type = 'constant'
      else if (lang.types?.has(word)) type = 'type'
      else {
        let k = j
        while (k < n && line[k] === ' ') k++
        if (line[k] === '(') type = 'function'
        else if (lang.detectProperty && line[k] === ':') type = 'property'
      }
      if (type !== 'plain') tokens.push({ start: i, end: j, type })
      i = j
      continue
    }

    // operator run
    if (OPERATOR.test(ch)) {
      let j = i + 1
      while (j < n && OPERATOR.test(line[j])) j++
      tokens.push({ start: i, end: j, type: 'operator' })
      i = j
      continue
    }

    // punctuation
    if (PUNCT.test(ch)) {
      tokens.push({ start: i, end: i + 1, type: 'punctuation' })
      i++
      continue
    }

    i++
  }

  return { tokens, endState: state }
}

function findUnescaped(line: string, from: number, quote: string): number {
  for (let i = from; i < line.length; i++) {
    if (line[i] === '\\') {
      i++
      continue
    }
    if (line[i] === quote) return i
  }
  return -1
}
