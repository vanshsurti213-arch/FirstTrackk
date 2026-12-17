import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Guards against the deployed Edge Function drifting from /shared.
describe('edge function copies', () => {
  for (const f of ['meta.ts', 'ingest.ts', 'queue.ts', 'worker.ts', 'token.ts']) {
    it(`${f} matches shared/${f}`, () => {
      const copy = readFileSync(`supabase/functions/worker-tick/${f}`, 'utf8').split('\n').slice(1).join('\n')
      expect(copy).toBe(readFileSync(`shared/${f}`, 'utf8'))
    })
  }
})
