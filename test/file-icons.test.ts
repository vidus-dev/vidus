import { describe, expect, it } from 'vitest'
import { fileIcon } from '../src/renderer/src/workbench/file-icons'

describe('fileIcon', () => {
  it('maps known extensions to a badge + color', () => {
    expect(fileIcon('app.ts')).toEqual({ text: 'TS', color: '#3178c6' })
    expect(fileIcon('main.PY').text).toBe('PY') // case-insensitive
    expect(fileIcon('styles.css').text).toBe('#')
  })

  it('prefers exact filename matches over extension', () => {
    expect(fileIcon('package.json')).toEqual({ text: '{}', color: '#cb3837' })
    // a different .json still uses the generic json icon
    expect(fileIcon('data.json').color).toBe('#cbcb41')
  })

  it('falls back to the default for unknown / extensionless names', () => {
    expect(fileIcon('LICENSE-unknown')).toEqual({ text: '·', color: null })
    expect(fileIcon('noext')).toEqual({ text: '·', color: null })
    expect(fileIcon('.hiddenfile')).toEqual({ text: '·', color: null })
  })
})
