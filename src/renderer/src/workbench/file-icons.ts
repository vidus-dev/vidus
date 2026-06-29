/**
 * File-type icons for the explorer. Single responsibility: map a filename to a
 * short glyph + brand color. Pure (easy to test); zero dependencies — no icon
 * font, just text glyphs so it renders identically everywhere.
 */

export interface FileIcon {
  /** Short label/glyph shown in the icon column (1–2 chars). */
  text: string
  /** Brand color, or null to inherit the muted default. */
  color: string | null
}

const DEFAULT: FileIcon = { text: '·', color: null }

// Exact filename matches (checked before extension).
const BY_NAME: Record<string, FileIcon> = {
  'package.json': { text: '{}', color: '#cb3837' },
  'package-lock.json': { text: '{}', color: '#cb3837' },
  'tsconfig.json': { text: 'TS', color: '#3178c6' },
  '.gitignore': { text: '⑂', color: '#f05133' },
  '.gitattributes': { text: '⑂', color: '#f05133' },
  '.npmrc': { text: '≡', color: '#cb3837' },
  '.env': { text: '≡', color: '#6d8a88' },
  dockerfile: { text: 'DK', color: '#2496ed' },
  'readme.md': { text: 'MD', color: '#6aa3ff' },
  license: { text: '§', color: '#b0b6c0' }
}

// By lowercase extension.
const BY_EXT: Record<string, FileIcon> = {
  ts: { text: 'TS', color: '#3178c6' },
  tsx: { text: 'TS', color: '#3178c6' },
  mts: { text: 'TS', color: '#3178c6' },
  cts: { text: 'TS', color: '#3178c6' },
  js: { text: 'JS', color: '#e8d44d' },
  jsx: { text: 'JS', color: '#e8d44d' },
  mjs: { text: 'JS', color: '#e8d44d' },
  cjs: { text: 'JS', color: '#e8d44d' },
  py: { text: 'PY', color: '#4b8bbe' },
  pyw: { text: 'PY', color: '#4b8bbe' },
  go: { text: 'GO', color: '#00add8' },
  rs: { text: 'RS', color: '#e09a63' },
  java: { text: 'JV', color: '#e76f00' },
  c: { text: 'C', color: '#599eff' },
  h: { text: 'C', color: '#599eff' },
  cpp: { text: 'C+', color: '#9c7bd6' },
  cc: { text: 'C+', color: '#9c7bd6' },
  cxx: { text: 'C+', color: '#9c7bd6' },
  hpp: { text: 'C+', color: '#9c7bd6' },
  cs: { text: 'C#', color: '#b179d6' },
  rb: { text: 'RB', color: '#cc342d' },
  php: { text: 'PH', color: '#8892bf' },
  swift: { text: 'SW', color: '#f05138' },
  kt: { text: 'KT', color: '#a97bff' },
  kts: { text: 'KT', color: '#a97bff' },
  html: { text: '<>', color: '#e34c26' },
  htm: { text: '<>', color: '#e34c26' },
  xml: { text: '<>', color: '#8bc34a' },
  css: { text: '#', color: '#56a3ff' },
  scss: { text: '#', color: '#cf649a' },
  sass: { text: '#', color: '#cf649a' },
  less: { text: '#', color: '#2a4d80' },
  json: { text: '{}', color: '#cbcb41' },
  jsonc: { text: '{}', color: '#cbcb41' },
  yaml: { text: '≡', color: '#cb6d51' },
  yml: { text: '≡', color: '#cb6d51' },
  toml: { text: '≡', color: '#6d8a88' },
  ini: { text: '≡', color: '#6d8a88' },
  conf: { text: '≡', color: '#6d8a88' },
  md: { text: 'MD', color: '#6aa3ff' },
  markdown: { text: 'MD', color: '#6aa3ff' },
  txt: { text: '¶', color: null },
  svg: { text: '▨', color: '#ffb13b' },
  png: { text: '▦', color: '#a074c4' },
  jpg: { text: '▦', color: '#a074c4' },
  jpeg: { text: '▦', color: '#a074c4' },
  gif: { text: '▦', color: '#a074c4' },
  webp: { text: '▦', color: '#a074c4' },
  ico: { text: '▦', color: '#a074c4' },
  bmp: { text: '▦', color: '#a074c4' },
  pdf: { text: 'PD', color: '#e0534e' },
  sh: { text: '$', color: '#4caf50' },
  bash: { text: '$', color: '#4caf50' },
  zsh: { text: '$', color: '#4caf50' },
  sql: { text: 'DB', color: '#dad8d8' },
  lock: { text: '⊘', color: null }
}

/** Pick an icon for a file (not a folder). */
export function fileIcon(name: string): FileIcon {
  const lower = name.toLowerCase()
  if (BY_NAME[lower]) return BY_NAME[lower]
  const dot = lower.lastIndexOf('.')
  const ext = dot > 0 ? lower.slice(dot + 1) : ''
  return BY_EXT[ext] ?? DEFAULT
}
