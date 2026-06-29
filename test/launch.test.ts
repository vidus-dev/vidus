import { describe, it, expect } from 'vitest'
import { parseLaunchConfigs } from '../src/renderer/src/services/launch'

describe('parseLaunchConfigs', () => {
  it('returns nothing for absent or malformed input', () => {
    expect(parseLaunchConfigs(null)).toEqual([])
    expect(parseLaunchConfigs('{ not json')).toEqual([])
    expect(parseLaunchConfigs(JSON.stringify({}))).toEqual([])
  })

  it('reads name + program and optional args/cwd', () => {
    const text = JSON.stringify({
      configurations: [
        { name: 'Run server', program: 'src/server.js', args: ['--port', '3000'], cwd: 'src' },
        { name: 'Bare', program: 'index.js' }
      ]
    })
    expect(parseLaunchConfigs(text)).toEqual([
      { name: 'Run server', program: 'src/server.js', args: ['--port', '3000'], cwd: 'src' },
      { name: 'Bare', program: 'index.js' }
    ])
  })

  it('skips entries missing name or program', () => {
    const text = JSON.stringify({
      configurations: [{ name: 'no program' }, { program: 'no-name.js' }, 'garbage']
    })
    expect(parseLaunchConfigs(text)).toEqual([])
  })

  it('ignores non-string args arrays', () => {
    const text = JSON.stringify({
      configurations: [{ name: 'x', program: 'a.js', args: [1, 2] }]
    })
    expect(parseLaunchConfigs(text)).toEqual([{ name: 'x', program: 'a.js' }])
  })
})
