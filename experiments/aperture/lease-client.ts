// Independent process client used by lease.test.ts. No network or simulator access.
import { Effect } from 'effect'
import * as fs from 'node:fs/promises'
import { makeLeaseStore, type Claim } from './lease.ts'
import { io } from './model.ts'

const input = JSON.parse(process.argv[2]!) as { directory: string; action: string; holder: string; claim?: Claim; ttl?: number }
const store = makeLeaseStore(input.directory)
const operation = input.action === 'acquire' ? store.acquire(input.holder, input.ttl)
  : input.action === 'revoke' ? store.revoke(input.claim!)
  : store.execute(input.action !== 'personal', input.claim, io(() => fs.appendFile(input.directory + '/exposures', 'exposed\n')))
try { console.log(JSON.stringify({ ok: true, value: await Effect.runPromise(operation) })) }
catch (error) { console.log(JSON.stringify({ ok: false, error: String(error) })) }
