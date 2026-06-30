import { describe, it, expect } from 'vitest'
import { splitLabel } from '../src/renderer/src/editor/controllers/signature-controller'

describe('splitLabel', () => {
  it('splits a label around the active parameter', () => {
    expect(splitLabel('add(a: number, b: number): number', 'b: number')).toEqual([
      'add(a: number, ',
      'b: number',
      '): number'
    ])
  })

  it('highlights the first parameter', () => {
    expect(splitLabel('fn(x: string)', 'x: string')).toEqual(['fn(', 'x: string', ')'])
  })

  it('returns the whole label when the parameter is empty', () => {
    expect(splitLabel('fn()', '')).toEqual(['fn()', '', ''])
  })

  it('returns the whole label when the parameter is not found', () => {
    expect(splitLabel('fn(a, b)', 'c')).toEqual(['fn(a, b)', '', ''])
  })
})
