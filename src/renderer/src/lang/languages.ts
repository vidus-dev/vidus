import type { LanguageDef } from './tokenizer'

function set(...words: string[]): Set<string> {
  return new Set(words)
}

const TS_JS: LanguageDef = {
  id: 'typescript',
  lineComment: '//',
  blockComment: ['/*', '*/'],
  quotes: ['"', "'"],
  template: '`',
  keywords: set(
    'const',
    'let',
    'var',
    'function',
    'return',
    'if',
    'else',
    'for',
    'while',
    'do',
    'switch',
    'case',
    'break',
    'continue',
    'new',
    'delete',
    'typeof',
    'instanceof',
    'in',
    'of',
    'void',
    'class',
    'extends',
    'implements',
    'interface',
    'type',
    'enum',
    'import',
    'export',
    'from',
    'as',
    'default',
    'async',
    'await',
    'yield',
    'try',
    'catch',
    'finally',
    'throw',
    'debugger',
    'get',
    'set',
    'static',
    'public',
    'private',
    'protected',
    'readonly',
    'abstract',
    'namespace',
    'declare',
    'module',
    'satisfies',
    'keyof',
    'infer',
    'is',
    'asserts',
    'override'
  ),
  types: set(
    'string',
    'number',
    'boolean',
    'any',
    'unknown',
    'never',
    'object',
    'symbol',
    'bigint'
  ),
  constants: set('true', 'false', 'null', 'undefined', 'NaN', 'Infinity', 'this', 'super')
}

const JSON_LANG: LanguageDef = {
  id: 'json',
  quotes: ['"'],
  constants: set('true', 'false', 'null'),
  detectProperty: true
}

const CSS_LANG: LanguageDef = {
  id: 'css',
  blockComment: ['/*', '*/'],
  quotes: ['"', "'"],
  detectProperty: true
}

const PYTHON: LanguageDef = {
  id: 'python',
  lineComment: '#',
  quotes: ['"', "'"],
  keywords: set(
    'def',
    'class',
    'return',
    'if',
    'elif',
    'else',
    'for',
    'while',
    'in',
    'not',
    'and',
    'or',
    'is',
    'import',
    'from',
    'as',
    'pass',
    'break',
    'continue',
    'with',
    'try',
    'except',
    'finally',
    'raise',
    'yield',
    'lambda',
    'global',
    'nonlocal',
    'del',
    'assert',
    'async',
    'await'
  ),
  types: set('int', 'str', 'float', 'bool', 'list', 'dict', 'set', 'tuple', 'bytes'),
  constants: set('True', 'False', 'None', 'self', 'cls')
}

const CLIKE: LanguageDef = {
  id: 'clike',
  lineComment: '//',
  blockComment: ['/*', '*/'],
  quotes: ['"', "'"],
  keywords: set(
    'if',
    'else',
    'for',
    'while',
    'do',
    'switch',
    'case',
    'break',
    'continue',
    'return',
    'struct',
    'class',
    'enum',
    'interface',
    'public',
    'private',
    'protected',
    'static',
    'final',
    'const',
    'void',
    'new',
    'delete',
    'this',
    'super',
    'namespace',
    'using',
    'import',
    'package',
    'func',
    'fn',
    'let',
    'var',
    'mut',
    'pub',
    'impl',
    'trait',
    'match',
    'defer',
    'go',
    'range',
    'type',
    'int',
    'long',
    'short',
    'char',
    'float',
    'double',
    'bool',
    'boolean',
    'string',
    'unsigned'
  ),
  constants: set('true', 'false', 'null', 'nil', 'NULL')
}

const PLAINTEXT: LanguageDef = { id: 'plaintext' }

const BY_ID: Record<string, LanguageDef> = {
  typescript: TS_JS,
  javascript: TS_JS,
  json: JSON_LANG,
  css: CSS_LANG,
  python: PYTHON,
  clike: CLIKE,
  plaintext: PLAINTEXT
}

const EXT_TO_ID: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  jsonc: 'json',
  css: 'css',
  scss: 'css',
  less: 'css',
  py: 'python',
  pyw: 'python',
  c: 'clike',
  h: 'clike',
  cpp: 'clike',
  cc: 'clike',
  cxx: 'clike',
  hpp: 'clike',
  cs: 'clike',
  java: 'clike',
  go: 'clike',
  rs: 'clike',
  kt: 'clike',
  swift: 'clike',
  php: 'clike'
}

function extensionOf(path: string): string {
  const name = path.split(/[\\/]/).pop() ?? ''
  return name.includes('.') ? name.split('.').pop()!.toLowerCase() : ''
}

export function getLanguageId(path: string): string {
  return EXT_TO_ID[extensionOf(path)] ?? 'plaintext'
}

export function getLanguageDef(id: string): LanguageDef {
  return BY_ID[id] ?? PLAINTEXT
}

/** Maps a file to a specific Tree-sitter grammar key (or null for the regex fallback). */
const EXT_TO_GRAMMAR: Record<string, string> = {
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'javascript',
  py: 'python',
  pyw: 'python',
  json: 'json',
  jsonc: 'json',
  css: 'css',
  scss: 'css',
  less: 'css',
  go: 'go',
  rs: 'rust'
}

export function getTreeSitterGrammar(path: string): string | null {
  return EXT_TO_GRAMMAR[extensionOf(path)] ?? null
}
