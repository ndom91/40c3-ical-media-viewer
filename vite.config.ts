import { readFileSync } from 'node:fs'
import { defineConfig } from 'vitest/config'

// Preview with the same headers as production, so policy problems show up locally.
const { headers } = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8'))

export default defineConfig({
  test: { include: ['tests/**'] },
  preview: {
    headers: Object.fromEntries(headers[0].headers.map((h: { key: string; value: string }) => [h.key, h.value])),
  },
})
