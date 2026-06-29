import { defineConfig } from 'vitest/config'

// Unit tests target the pure, framework-free logic (buffer, selection, layout
// tree ops, tokenizer, fuzzy scoring). These need no DOM or Electron, so the
// default node environment is correct.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globals: false
  }
})
