import { Effect, Schema } from 'effect'
import { createServer } from 'node:http'
import { Action, type Event, io } from './model.ts'
import { compose, snapshot } from './infra.ts'
import { observe } from './workflow.ts'
import { syntheticAnalysis } from './science.ts'
import { leases } from './lease.ts'
const events: Array<Event> = []
const emit = (event: Event) => { events.push(event); if (events.length > 200) { events.shift() } }
let state: Record<string, unknown> = { mode: 'actual local Alchemy + official simulator', status: 'Ready to plan', resources: [] }
let preview: { profile: string; snapshot: string } | undefined
let busy = false
const action = (input: typeof Action.Type) => Effect.gen(function* () {
  const claim = input.holder && input.token ? { holder: input.holder, token: input.token } : undefined
  if (input.action === 'acquire') {
    const lease = yield* leases.acquire(input.holder ?? '')
    emit({ kind: 'local-lease', detail: `Granted Kestrel-30 to ${lease.holder} until ${new Date(lease.expiresAt).toISOString()}` })
    state = { ...state, status: 'Institutional lease acquired for 30 seconds; observe before expiry' }
    return lease
  }
  if (input.action === 'revoke') {
    yield* leases.revoke(claim ?? { holder: input.holder ?? '', token: '' })
    emit({ kind: 'local-lease', detail: 'Holder revoked lease; subsequent exposure is denied' })
    state = { ...state, status: 'Lease revoked; acquire a new lease before observing' }
    return
  }
  if (input.action === 'reset') { events.splice(0); preview = undefined; state = { ...state, status: 'Notebook cleared; archives retained', resources: [] }; return }
  if (input.action === 'plan') {
    const resources = yield* compose(input.profile, false, emit)
    preview = { profile: input.profile, snapshot: yield* snapshot(input.profile) }
    state = { mode: `actual local Alchemy + official simulator / ${input.profile}`, status: 'Plan ready; no observation taken', resources }
  } else if (input.action === 'apply') {
    if (!preview || preview.profile !== input.profile || preview.snapshot !== (yield* snapshot(input.profile))) { throw new Error('Missing or stale plan. Plan again before apply.') }
    const resources = yield* compose(input.profile, true, emit, false, preview.snapshot)
    preview = undefined
    state = { ...state, status: 'Applied; explicit observation is separate', resources }
  } else {
    const observation = yield* observe(input.profile, emit, claim)
    state = { ...state, status: 'Observation archived', observation, analysis: syntheticAnalysis() }
  }
})
const server = createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  const host = req.headers.host ?? ''
  const origin = req.headers.origin
  if (!['127.0.0.1:4319', '127.0.0.1:4320', 'localhost:4320'].includes(host) || (origin && !['http://127.0.0.1:4320', 'http://localhost:4320'].includes(origin))) { res.writeHead(403); res.end('{}'); return }
  if (req.method === 'GET' && req.url === '/api/aperture/state') { res.end(JSON.stringify({ ...state, events })); return }
  if (req.method !== 'POST' || req.url !== '/api/aperture/action' || !req.headers['content-type']?.startsWith('application/json')) { res.writeHead(404); res.end('{}'); return }
  let ownsBusy = false
  try {
    const chunks: Array<Buffer> = []
    let size = 0
    for await (const chunk of req) { size += chunk.length; if (size > 4096) { throw new Error('Request too large') } chunks.push(chunk) }
    const input = Schema.decodeUnknownSync(Action)(JSON.parse(Buffer.concat(chunks).toString()))
    if (input.action !== 'acquire' && input.action !== 'revoke') {
      if (busy) { await Effect.runPromise(leases.deny(input.action, input.holder ?? 'personal', 'instrument-busy')) }
      busy = true
      ownsBusy = true
    }
    const lease = await Effect.runPromise(action(input))
    res.end(JSON.stringify({ ...state, events, ...(lease ? { lease } : {}) }))
  } catch (error) {
    emit({ kind: 'failed', detail: String(error) })
    res.writeHead(400)
    res.end(JSON.stringify({ ...state, events, error: String(error) }))
  } finally { if (ownsBusy) { busy = false } }
})
server.listen(4319, '127.0.0.1', () => console.log('APERTURE API http://127.0.0.1:4319 (loopback only)'))
