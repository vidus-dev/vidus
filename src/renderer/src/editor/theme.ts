import type { TokenType } from '../lang/tokenizer'

/** Resolved editor colors for one paint. */
export interface ThemeColors {
  bg: string
  text: string
  muted: string
  accent: string
  selection: string
  lineHighlight: string
  indentGuide: string
  findMatch: string
  findCurrent: string
  brackets: string[]
  tokens: Record<TokenType, string>
}

/**
 * Reads themed colors from CSS variables and caches them. Single responsibility:
 * supplying the renderer with colors. Caching matters — the editor repaints on
 * every caret blink, and `getComputedStyle` is expensive; we read once and reuse
 * until the theme actually changes (`invalidate()`).
 */
export class EditorTheme {
  private cache: ThemeColors | null = null
  private media = window.matchMedia('(prefers-color-scheme: dark)')

  constructor(private onChange: () => void) {
    // Auto light/dark switch: drop the cache and let the editor repaint.
    this.media.addEventListener('change', this.handleChange)
    // Manual theme switch (ThemeService dispatches this). String literal rather
    // than an import to keep the editor layer free of a services dependency.
    window.addEventListener('vidus:theme', this.handleChange)
  }

  private handleChange = (): void => {
    this.cache = null
    this.onChange()
  }

  /** Colors for the current theme (cached). */
  read(): ThemeColors {
    return (this.cache ??= readColors())
  }

  /** Force a re-read on the next paint (e.g. after a theme switch). */
  invalidate(): void {
    this.cache = null
  }

  dispose(): void {
    this.media.removeEventListener('change', this.handleChange)
    window.removeEventListener('vidus:theme', this.handleChange)
  }
}

function readColors(): ThemeColors {
  const s = getComputedStyle(document.documentElement)
  const text = s.getPropertyValue('--text').trim() || '#e6e8ec'
  const tok = (name: string): string => s.getPropertyValue(`--tok-${name}`).trim() || text
  const brackets = ['1', '2', '3']
    .map((n) => s.getPropertyValue(`--bracket-${n}`).trim())
    .filter(Boolean)
  return {
    bg: s.getPropertyValue('--bg').trim() || '#0e1014',
    text,
    muted: s.getPropertyValue('--text-muted').trim() || '#7b8290',
    accent: s.getPropertyValue('--accent').trim() || '#6aa3ff',
    selection: s.getPropertyValue('--selection').trim() || 'rgba(106,163,255,0.28)',
    lineHighlight: s.getPropertyValue('--line-highlight').trim() || 'rgba(255,255,255,0.045)',
    indentGuide: s.getPropertyValue('--indent-guide').trim() || 'rgba(255,255,255,0.08)',
    findMatch: s.getPropertyValue('--find-match').trim() || 'rgba(240,200,80,0.25)',
    findCurrent: s.getPropertyValue('--find-current').trim() || 'rgba(240,160,60,0.55)',
    brackets: brackets.length ? brackets : ['#e6b450', '#c678dd', '#56b6c2'],
    tokens: {
      keyword: tok('keyword'),
      string: tok('string'),
      comment: tok('comment'),
      number: tok('number'),
      function: tok('function'),
      type: tok('type'),
      property: tok('property'),
      operator: tok('operator'),
      punctuation: tok('punctuation'),
      constant: tok('constant'),
      regexp: tok('regexp'),
      plain: text
    }
  }
}
