import { Effect, Schema } from 'effect'
import { createServer } from 'node:http'
import { getPorts } from './config.ts'
import {
  Action,
  type EngineMode,
  type Event,
  type SdkAdapter,
  type StackOutputs,
} from './model.ts'
import {
  composeWithOutputs,
  introduceDrift,
  introduceMiswire,
  listRetainedArchives,
  preparePlainEffect,
  snapshot,
  type RuntimeOptions,
} from './infra.ts'
import { startLoopbackAlpacaServer, type LoopbackAlpacaHandle } from './loopback-alpaca-server.ts'
import { observe } from './workflow.ts'
import { syntheticAnalysis } from './science.ts'
import { leases, type LeaseStatusSummary } from './lease.ts'

const { uiPort, apiPort, simPort } = getPorts()
const useLoopbackSim = process.env.APERTURE_LOOPBACK_SIM === '1'
let loopbackSim: LoopbackAlpacaHandle | undefined
const runtimeOptions = (): RuntimeOptions | undefined =>
  loopbackSim
    ? {
        inventory: {
          endpoint: loopbackSim.endpoint,
          expectedUniqueIds: loopbackSim.uniqueIds,
          verifyLocalXml: false,
        },
      }
    : undefined
const simSourceLabel = () =>
  loopbackSim ? 'loopback Alpaca v1 test server (not official OmniSim)' : 'official OmniSim'

const events: Array<Event> = []
const emit = (event: Event) => {
  events.push(event)
  if (events.length > 200) {
    events.shift()
  }
}

interface ComparisonSummary {
  readonly profile: string
  readonly workflowChanges: number
  readonly alchemyPlanActions: ReadonlyArray<{ id: string; action: string }>
  readonly manualEffectFiles: number
  readonly driftDetection: string
  readonly statePersistence: string
}

let state: {
  mode: string
  status: string
  engine: EngineMode
  adapter: SdkAdapter
  resources: Array<{ id: string; action: string }>
  outputs?: StackOutputs
  driftDetected: boolean
  retainedArchives: ReadonlyArray<string>
  observation?: unknown
  analysis?: unknown
  comparison?: ComparisonSummary
} = {
  mode: 'actual local Alchemy + Distilled Alpaca SDK',
  status: 'Ready to plan',
  engine: 'alchemy',
  adapter: 'generated-distilled-sdk',
  resources: [],
  driftDetected: false,
  retainedArchives: [],
}

let preview: { profile: string; snapshot: string } | undefined
let busy = false

const action = (input: typeof Action.Type) =>
  Effect.gen(function* () {
    const engine: EngineMode = input.engine ?? state.engine
    const adapter: SdkAdapter = input.adapter ?? state.adapter
    const claim =
      input.holder && input.token ? { holder: input.holder, token: input.token } : undefined

    if (input.action === 'acquire') {
      const lease = yield* leases.acquire(input.holder ?? '')
      emit({
        kind: 'local-lease',
        detail: `Granted Kestrel-30 to ${lease.holder} until ${new Date(lease.expiresAt).toISOString()}`,
      })
      state = {
        ...state,
        engine,
        adapter,
        status: 'Institutional lease acquired for 30 seconds; observe before expiry',
      }
      return lease
    }

    if (input.action === 'revoke') {
      yield* leases.revoke(claim ?? { holder: input.holder ?? '', token: '' })
      emit({
        kind: 'local-lease',
        detail: 'Holder revoked lease; subsequent exposure is denied',
      })
      state = {
        ...state,
        engine,
        adapter,
        status: 'Lease revoked; acquire a new lease before observing',
      }
      return
    }

    if (input.action === 'reset') {
      events.splice(0)
      preview = undefined
      const retained = yield* listRetainedArchives(input.profile)
      state = {
        mode: `actual local ${engine === 'alchemy' ? 'Alchemy' : 'Manual Effect'} + ${adapter}`,
        status: 'Notebook cleared; archives retained',
        engine,
        adapter,
        resources: [],
        driftDetected: false,
        retainedArchives: retained,
      }
      return
    }

    if (input.action === 'drift') {
      yield* introduceDrift(input.profile, emit)
      preview = undefined
      state = {
        ...state,
        engine,
        adapter,
        driftDetected: true,
        status: 'Test-owned drift injected into InstrumentBinding; preview plan to inspect repair',
      }
      return
    }

    if (input.action === 'miswire') {
      yield* introduceMiswire(input.profile, emit)
      preview = undefined
      state = {
        ...state,
        engine,
        adapter,
        driftDetected: true,
        status:
          'Negative control active: InstrumentBinding cameraId miswired; observation must refuse before exposure',
      }
      return
    }

    if (input.action === 'release') {
      const result = yield* composeWithOutputs(input.profile, true, emit, true, undefined, runtimeOptions())
      preview = undefined
      const retained = yield* listRetainedArchives(input.profile)
      state = {
        ...state,
        engine: 'alchemy',
        adapter,
        mode: `actual local Alchemy release (${simSourceLabel()}) / ${input.profile}`,
        status: `Released managed binding and markers; ${retained.length} observation archive(s) retained`,
        resources: result.resources,
        ...(result.outputs ? { outputs: result.outputs } : {}),
        driftDetected: false,
        retainedArchives: retained,
      }
      return
    }

    if (input.action === 'compare') {
      const opts = runtimeOptions()
      const alchemyPlan = yield* composeWithOutputs(input.profile, false, emit, false, undefined, opts)
      const manual = yield* preparePlainEffect(input.profile, emit, opts)
      const retained = yield* listRetainedArchives(input.profile)
      const comparison: ComparisonSummary = {
        profile: input.profile,
        workflowChanges: 0,
        alchemyPlanActions: alchemyPlan.resources,
        manualEffectFiles: 1 + manual.outputs.archives.length,
        driftDetection:
          'Alchemy plans exact diff against localState() before mutating; manual Effect overwrites directly without prior diff.',
        statePersistence:
          'Alchemy records logical resources & Outputs in .aperture-runtime/alchemy; manual Effect writes outputs.json imperatively.',
      }
      state = {
        ...state,
        engine,
        adapter,
        mode: `side-by-side comparison (Alchemy vs Manual Effect; ${simSourceLabel()}) / ${input.profile}`,
        status: 'Comparison ready: 0 scienceWorkflow changes between Alchemy and Manual Effect',
        resources: alchemyPlan.resources,
        outputs: manual.outputs,
        comparison,
        retainedArchives: retained,
      }
      return
    }

    if (input.action === 'plan') {
      const opts = runtimeOptions()
      if (engine === 'manual-effect') {
        const expectedCount = input.profile === 'personal-backup' ? 3 : 2
        const resources = [
          { id: 'InstrumentBinding', action: 'manual-write' },
          { id: 'Archive1', action: 'manual-write' },
          ...(expectedCount === 3 ? [{ id: 'Archive2', action: 'manual-write' }] : []),
        ]
        preview = { profile: input.profile, snapshot: yield* snapshot(input.profile, undefined, opts) }
        emit({
          kind: 'manual-effect',
          detail: `Manual Effect baseline preview (${resources.length} imperative file writes; no persisted plan graph).`,
        })
        state = {
          ...state,
          engine,
          adapter,
          mode: `manual Effect baseline + ${adapter} (${simSourceLabel()}) / ${input.profile}`,
          status: 'Manual Effect preview ready (imperative writes; no persisted Alchemy state)',
          resources,
        }
        return
      }
      const planned = yield* composeWithOutputs(input.profile, false, emit, false, undefined, opts)
      preview = { profile: input.profile, snapshot: yield* snapshot(input.profile, undefined, opts) }
      const hasDrift = planned.resources.some(r => r.action === 'update')
      state = {
        ...state,
        engine,
        adapter,
        mode: `actual local Alchemy + ${adapter} (${simSourceLabel()}) / ${input.profile}`,
        status: hasDrift
          ? 'Plan detected drift (update required); no observation taken'
          : 'Plan ready; no observation taken',
        resources: planned.resources,
        driftDetected: hasDrift,
      }
      return
    }

    if (input.action === 'apply') {
      const opts = runtimeOptions()
      if (
        !preview ||
        preview.profile !== input.profile ||
        preview.snapshot !== (yield* snapshot(input.profile, undefined, opts))
      ) {
        throw new Error('Missing or stale plan. Plan again before apply.')
      }
      if (engine === 'manual-effect') {
        const prepared = yield* preparePlainEffect(input.profile, emit, opts)
        preview = undefined
        const retained = yield* listRetainedArchives(input.profile)
        state = {
          ...state,
          engine,
          adapter,
          status: 'Manual Effect files prepared; explicit observation is separate',
          outputs: prepared.outputs,
          driftDetected: false,
          retainedArchives: retained,
        }
        return
      }
      const applied = yield* composeWithOutputs(
        input.profile,
        true,
        emit,
        false,
        preview.snapshot,
        opts,
      )
      preview = undefined
      const retained = yield* listRetainedArchives(input.profile)
      state = {
        ...state,
        engine,
        adapter,
        status: 'Applied via native Alchemy; explicit observation is separate',
        resources: applied.resources,
        ...(applied.outputs ? { outputs: applied.outputs } : {}),
        driftDetected: false,
        retainedArchives: retained,
      }
      return
    }

    const observation = yield* observe(input.profile, emit, claim, {
      adapter,
      ...runtimeOptions(),
    })
    const retained = yield* listRetainedArchives(input.profile)
    state = {
      ...state,
      engine: observation.engine,
      adapter: observation.adapter,
      status: `Observation archived via ${observation.adapter}`,
      observation,
      analysis: syntheticAnalysis(),
      retainedArchives: retained,
    }
  })

const readLeaseStatus = (): Promise<LeaseStatusSummary> =>
  Effect.runPromise(
    leases.status().pipe(
      Effect.catch(() =>
        Effect.succeed<LeaseStatusSummary>({
          state: 'vacant',
          holder: null,
          expiresAt: null,
          remainingMs: 0,
          revoked: false,
          coordinator: 'local-file-lease',
        }),
      ),
    ),
  )

const allowedHosts = new Set([
  `127.0.0.1:${apiPort}`,
  `localhost:${apiPort}`,
  `127.0.0.1:${uiPort}`,
  `localhost:${uiPort}`,
])
const allowedOrigins = new Set([`http://127.0.0.1:${uiPort}`, `http://localhost:${uiPort}`])

const server = createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json')
  res.setHeader('cache-control', 'no-store')
  const host = req.headers.host ?? ''
  const origin = req.headers.origin
  if (!allowedHosts.has(host) || (origin && !allowedOrigins.has(origin))) {
    res.writeHead(403)
    res.end('{}')
    return
  }
  if (req.method === 'GET' && req.url === '/api/aperture/state') {
    const leaseStatus = await readLeaseStatus()
    res.end(JSON.stringify({ ...state, events, leaseStatus }))
    return
  }
  if (
    req.method !== 'POST' ||
    req.url !== '/api/aperture/action' ||
    !req.headers['content-type']?.startsWith('application/json')
  ) {
    res.writeHead(404)
    res.end('{}')
    return
  }
  let ownsBusy = false
  try {
    const chunks: Array<Buffer> = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 8192) {
        throw new Error('Request too large')
      }
      chunks.push(chunk)
    }
    const input = Schema.decodeUnknownSync(Action)(JSON.parse(Buffer.concat(chunks).toString()))
    if (input.action !== 'acquire' && input.action !== 'revoke') {
      if (busy) {
        await Effect.runPromise(
          leases.deny(input.action, input.holder ?? 'personal', 'instrument-busy'),
        )
      }
      busy = true
      ownsBusy = true
    }
    const lease = await Effect.runPromise(action(input))
    const leaseStatus = await readLeaseStatus()
    res.end(JSON.stringify({ ...state, events, leaseStatus, ...(lease ? { lease } : {}) }))
  } catch (error) {
    emit({ kind: 'failed', detail: String(error) })
    const leaseStatus = await readLeaseStatus()
    res.writeHead(400)
    res.end(JSON.stringify({ ...state, events, leaseStatus, error: String(error) }))
  } finally {
    if (ownsBusy) {
      busy = false
    }
  }
})

if (useLoopbackSim) {
  loopbackSim = await startLoopbackAlpacaServer({ port: simPort })
  state = {
    ...state,
    mode: `actual local Alchemy + Distilled Alpaca SDK (${simSourceLabel()})`,
  }
  const stopLoopback = () => {
    void loopbackSim?.close()
    server.close()
  }
  process.once('SIGINT', stopLoopback)
  process.once('SIGTERM', stopLoopback)
}

server.listen(apiPort, '127.0.0.1', () =>
  console.log(
    `APERTURE API http://127.0.0.1:${apiPort} (loopback only; UI port ${uiPort}, simulator ${simSourceLabel()} on ${simPort})`,
  ),
)
