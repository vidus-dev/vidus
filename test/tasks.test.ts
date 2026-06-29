import { describe, it, expect } from 'vitest'
import { parseTasks } from '../src/renderer/src/services/tasks'

describe('parseTasks', () => {
  it('returns nothing when both sources are absent', () => {
    expect(parseTasks(null, null)).toEqual([])
  })

  it('maps package.json scripts to `npm run <name>`, sorted by name', () => {
    const pkg = JSON.stringify({ scripts: { test: 'vitest', build: 'tsc', dev: 'vite' } })
    const tasks = parseTasks(pkg, null)
    expect(tasks.map((t) => t.label)).toEqual(['build', 'dev', 'test'])
    expect(tasks[0]).toEqual({
      label: 'build',
      command: 'npm run build',
      detail: 'tsc',
      source: 'npm'
    })
  })

  it('ignores a package.json with no scripts', () => {
    expect(parseTasks(JSON.stringify({ name: 'x' }), null)).toEqual([])
  })

  it('tolerates malformed JSON without throwing', () => {
    expect(parseTasks('{ not json', '{ also not')).toEqual([])
  })

  it('reads custom tasks from vidus.tasks.json and skips invalid entries', () => {
    const custom = JSON.stringify({
      tasks: [
        { label: 'Deploy', command: './deploy.sh', detail: 'ship it' },
        { label: 'no command' },
        { command: 'no label' },
        'garbage'
      ]
    })
    const tasks = parseTasks(null, custom)
    expect(tasks).toEqual([
      { label: 'Deploy', command: './deploy.sh', detail: 'ship it', source: 'vidus' }
    ])
  })

  it('combines npm and custom tasks (npm first)', () => {
    const pkg = JSON.stringify({ scripts: { build: 'tsc' } })
    const custom = JSON.stringify({ tasks: [{ label: 'Deploy', command: 'd' }] })
    const tasks = parseTasks(pkg, custom)
    expect(tasks.map((t) => t.source)).toEqual(['npm', 'vidus'])
  })
})
