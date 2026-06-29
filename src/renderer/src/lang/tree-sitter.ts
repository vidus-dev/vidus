import { Language, Parser, Query, type QueryCapture } from 'web-tree-sitter'
import type { Token, TokenType } from './tokenizer'

// WASM assets — Vite turns these into served URLs (dev) / hashed assets (prod).
import coreWasmUrl from 'web-tree-sitter/web-tree-sitter.wasm?url'
import tsUrl from 'tree-sitter-wasms/out/tree-sitter-typescript.wasm?url'
import tsxUrl from 'tree-sitter-wasms/out/tree-sitter-tsx.wasm?url'
import jsUrl from 'tree-sitter-wasms/out/tree-sitter-javascript.wasm?url'
import pyUrl from 'tree-sitter-wasms/out/tree-sitter-python.wasm?url'
import jsonUrl from 'tree-sitter-wasms/out/tree-sitter-json.wasm?url'
import cssUrl from 'tree-sitter-wasms/out/tree-sitter-css.wasm?url'
import goUrl from 'tree-sitter-wasms/out/tree-sitter-go.wasm?url'
import rustUrl from 'tree-sitter-wasms/out/tree-sitter-rust.wasm?url'

/**
 * Tree-sitter highlighting. Parses the whole document and runs highlight
 * queries to produce per-line colored token spans — structure-aware, unlike the
 * regex tokenizer it overlays. Every step degrades safely: a query pattern that
 * doesn't match a grammar is dropped, and any failure makes the editor fall
 * back to the regex tokenizer.
 *
 * Capture names ARE our TokenType values, so no mapping table is needed.
 */

// Reusable query fragments. Each string compiles independently, so one bad
// pattern only loses that fragment — not the whole language.
const JS_QUERIES = [
  '(comment) @comment',
  '(string) @string',
  '(template_string) @string',
  '(regex) @regexp',
  '(number) @number',
  '[(true) (false) (null)] @constant',
  '(call_expression function: (identifier) @function)',
  '(call_expression function: (member_expression property: (property_identifier) @function))',
  '(function_declaration name: (identifier) @function)',
  '(method_definition name: (property_identifier) @function)',
  '["const" "let" "var" "function" "return" "if" "else" "for" "while" "do" "switch" "case" "break" "continue" "new" "delete" "typeof" "instanceof" "class" "extends" "async" "await" "yield" "try" "catch" "finally" "throw" "import" "export" "from" "default" "as" "in" "of" "static"] @keyword'
]

const TS_QUERIES = [
  ...JS_QUERIES,
  '(type_identifier) @type',
  '(predefined_type) @type',
  '["interface" "type" "enum" "namespace" "declare" "abstract" "readonly" "public" "private" "protected" "implements" "keyof" "satisfies" "override"] @keyword'
]

const PY_QUERIES = [
  '(comment) @comment',
  '(string) @string',
  '(integer) @number',
  '(float) @number',
  '[(true) (false) (none)] @constant',
  '(call function: (identifier) @function)',
  '(function_definition name: (identifier) @function)',
  '["def" "class" "return" "if" "elif" "else" "for" "while" "in" "not" "and" "or" "is" "import" "from" "as" "pass" "break" "continue" "with" "try" "except" "finally" "raise" "yield" "lambda" "global" "nonlocal" "del" "assert" "async" "await"] @keyword'
]

const JSON_QUERIES = [
  '(string) @string',
  '(number) @number',
  '[(true) (false) (null)] @constant',
  '(pair key: (string) @property)'
]

const CSS_QUERIES = [
  '(comment) @comment',
  '(string_value) @string',
  '(integer_value) @number',
  '(float_value) @number',
  '(property_name) @property',
  '(tag_name) @keyword',
  '(color_value) @constant'
]

const GO_QUERIES = [
  '(comment) @comment',
  '(interpreted_string_literal) @string',
  '(raw_string_literal) @string',
  '(int_literal) @number',
  '(float_literal) @number',
  '[(true) (false) (nil)] @constant',
  '(call_expression function: (identifier) @function)',
  '(function_declaration name: (identifier) @function)',
  '(type_identifier) @type',
  '["func" "return" "if" "else" "for" "range" "switch" "case" "break" "continue" "package" "import" "var" "const" "type" "struct" "interface" "map" "chan" "go" "defer" "select" "default"] @keyword'
]

const RUST_QUERIES = [
  '(line_comment) @comment',
  '(block_comment) @comment',
  '(string_literal) @string',
  '(integer_literal) @number',
  '(float_literal) @number',
  '(boolean_literal) @constant',
  '(call_expression function: (identifier) @function)',
  '(function_item name: (identifier) @function)',
  '(type_identifier) @type',
  '(primitive_type) @type',
  '["fn" "let" "mut" "const" "static" "if" "else" "match" "for" "while" "loop" "return" "struct" "enum" "trait" "impl" "use" "mod" "pub" "as" "ref" "move" "where" "type" "dyn" "async" "await" "break" "continue"] @keyword'
]

interface GrammarDef {
  wasmUrl: string
  queries: string[]
}

const GRAMMARS: Record<string, GrammarDef> = {
  typescript: { wasmUrl: tsUrl, queries: TS_QUERIES },
  tsx: { wasmUrl: tsxUrl, queries: TS_QUERIES },
  javascript: { wasmUrl: jsUrl, queries: JS_QUERIES },
  python: { wasmUrl: pyUrl, queries: PY_QUERIES },
  json: { wasmUrl: jsonUrl, queries: JSON_QUERIES },
  css: { wasmUrl: cssUrl, queries: CSS_QUERIES },
  go: { wasmUrl: goUrl, queries: GO_QUERIES },
  rust: { wasmUrl: rustUrl, queries: RUST_QUERIES }
}

export function isGrammarSupported(key: string | null | undefined): boolean {
  return !!key && key in GRAMMARS
}

let initPromise: Promise<void> | null = null
function ensureInit(): Promise<void> {
  if (!initPromise) initPromise = Parser.init({ locateFile: () => coreWasmUrl })
  return initPromise
}

interface Compiled {
  parser: Parser
  lang: Language
  queries: Query[]
  symbolQueries?: Query[] // compiled lazily on first symbol request
}

const cache = new Map<string, Compiled | null>()

async function getCompiled(key: string): Promise<Compiled | null> {
  if (cache.has(key)) return cache.get(key) ?? null
  const def = GRAMMARS[key]
  if (!def) {
    cache.set(key, null)
    return null
  }
  try {
    await ensureInit()
    const lang = await Language.load(def.wasmUrl)
    const parser = new Parser()
    parser.setLanguage(lang)
    const queries: Query[] = []
    for (const src of def.queries) {
      try {
        queries.push(new Query(lang, src))
      } catch {
        // pattern doesn't match this grammar version — skip it
      }
    }
    const compiled: Compiled = { parser, lang, queries }
    cache.set(key, compiled)
    return compiled
  } catch {
    cache.set(key, null)
    return null
  }
}

export async function highlight(text: string, key: string): Promise<Map<number, Token[]> | null> {
  const compiled = await getCompiled(key)
  if (!compiled) return null

  let tree
  try {
    tree = compiled.parser.parse(text)
  } catch {
    return null
  }
  if (!tree) return null

  const lines = text.split('\n')
  const rowTypes = new Map<number, (TokenType | undefined)[]>()
  const rowArray = (r: number): (TokenType | undefined)[] => {
    let arr = rowTypes.get(r)
    if (!arr) {
      arr = new Array(lines[r]?.length ?? 0)
      rowTypes.set(r, arr)
    }
    return arr
  }

  for (const q of compiled.queries) {
    let captures: QueryCapture[]
    try {
      captures = q.captures(tree.rootNode)
    } catch {
      continue
    }
    for (const cap of captures) {
      const type = cap.name as TokenType
      const start = cap.node.startPosition
      const end = cap.node.endPosition
      for (let r = start.row; r <= end.row; r++) {
        const len = lines[r]?.length ?? 0
        const arr = rowArray(r)
        const cStart = r === start.row ? start.column : 0
        const cEnd = r === end.row ? end.column : len
        for (let col = cStart; col < cEnd && col < len; col++) arr[col] = type
      }
    }
  }

  tree.delete()

  // coalesce per-char types into runs
  const result = new Map<number, Token[]>()
  for (const [row, arr] of rowTypes) {
    const tokens: Token[] = []
    let i = 0
    while (i < arr.length) {
      const t = arr[i]
      if (t === undefined) {
        i++
        continue
      }
      let j = i + 1
      while (j < arr.length && arr[j] === t) j++
      tokens.push({ start: i, end: j, type: t })
      i = j
    }
    if (tokens.length) result.set(row, tokens)
  }
  return result
}

// ── Symbols (document outline) ────────────────────────────────────────────────

export interface CodeSymbol {
  name: string
  kind: string // function | class | method | variable
  line: number
  column: number
}

const TS_SYMBOLS = [
  '(function_declaration name: (identifier) @function)',
  '(class_declaration name: (type_identifier) @class)',
  '(interface_declaration name: (type_identifier) @class)',
  '(enum_declaration name: (identifier) @class)',
  '(method_definition name: (property_identifier) @method)',
  '(variable_declarator name: (identifier) @function value: (arrow_function))',
  '(variable_declarator name: (identifier) @function value: (function_expression))'
]

const SYMBOL_QUERIES: Record<string, string[]> = {
  typescript: TS_SYMBOLS,
  tsx: TS_SYMBOLS,
  javascript: [
    '(function_declaration name: (identifier) @function)',
    '(class_declaration name: (identifier) @class)',
    '(method_definition name: (property_identifier) @method)',
    '(variable_declarator name: (identifier) @function value: (arrow_function))'
  ],
  python: [
    '(function_definition name: (identifier) @function)',
    '(class_definition name: (identifier) @class)'
  ],
  go: [
    '(function_declaration name: (identifier) @function)',
    '(method_declaration name: (field_identifier) @method)',
    '(type_declaration (type_spec name: (type_identifier) @class))'
  ],
  rust: [
    '(function_item name: (identifier) @function)',
    '(struct_item name: (type_identifier) @class)',
    '(enum_item name: (type_identifier) @class)',
    '(trait_item name: (type_identifier) @class)'
  ]
}

/** Top-level symbols (functions/classes/methods) for the document outline, or null. */
export async function extractSymbols(text: string, key: string): Promise<CodeSymbol[] | null> {
  const compiled = await getCompiled(key)
  if (!compiled) return null
  if (!compiled.symbolQueries) {
    compiled.symbolQueries = []
    for (const src of SYMBOL_QUERIES[key] ?? []) {
      try {
        compiled.symbolQueries.push(new Query(compiled.lang, src))
      } catch {
        // pattern doesn't match this grammar version — skip it
      }
    }
  }
  if (!compiled.symbolQueries.length) return []

  let tree
  try {
    tree = compiled.parser.parse(text)
  } catch {
    return null
  }
  if (!tree) return null

  const symbols: CodeSymbol[] = []
  const seen = new Set<string>()
  for (const q of compiled.symbolQueries) {
    let captures: QueryCapture[]
    try {
      captures = q.captures(tree.rootNode)
    } catch {
      continue
    }
    for (const cap of captures) {
      const p = cap.node.startPosition
      const dedup = `${p.row}:${p.column}`
      if (seen.has(dedup)) continue
      seen.add(dedup)
      symbols.push({ name: cap.node.text, kind: cap.name, line: p.row, column: p.column })
    }
  }
  tree.delete()
  symbols.sort((a, b) => a.line - b.line || a.column - b.column)
  return symbols
}
