// Copies the shared worker modules into the Edge Function folder (Edge Functions deploy from their own folder).
import { readFileSync, writeFileSync } from 'node:fs'

const FILES = ['meta.ts', 'ingest.ts', 'queue.ts', 'worker.ts', 'token.ts']
const HEADER = '// GENERATED from /shared by scripts/sync-edge.ts. Do not edit here; edit /shared and run `npm run sync:edge`.\n'
for (const f of FILES) {
  writeFileSync(`supabase/functions/worker-tick/${f}`, HEADER + readFileSync(`shared/${f}`, 'utf8'))
  console.log(`synced ${f}`)
}
