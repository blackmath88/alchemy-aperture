import { Effect, Exit } from 'effect'
import { TestClock } from 'effect/testing'
import * as fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  composeWithOutputs,
  introduceDrift,
  introduceMiswire,
  listRetainedArchives,
  loadOutputs,
  preparePlainEffect,
  snapshot,
} from './infra.ts'
import { makeLeaseStore } from './lease.ts'
import { startLoopbackAlpacaServer } from './loopback-alpaca-server.ts'
import { type Event } from './model.ts'
import { observe } from './workflow.ts'

describe('Native Alchemy V2 lifecycle, negative controls, and TestClock leases', () => {
  it('executes create, no-op, drift injection, repair, explicit observation, miswire refusal, and archive-retaining release', async () => {
    const server = await startLoopbackAlpacaServer()
    const runtimeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aperture-lifecycle-'))
    const leaseStore = makeLeaseStore(path.join(runtimeDir, 'leases/Kestrel-30'))
    const events: Array<Event> = []
    const emit = (e: Event) => events.push(e)
    const runtimeOpts = {
      runtimeDir,
      inventory: {
        endpoint: server.endpoint,
        verifyLocalXml: false,
        expectedUniqueIds: server.uniqueIds,
      },
    }

    try {
      // 1. Plan & apply (create) — apply must NEVER trigger startexposure.
      const plan1 = await Effect.runPromise(
        composeWithOutputs('personal', false, emit, false, undefined, runtimeOpts),
      )
      expect(plan1.resources.map(r => [r.id, r.action])).toEqual([
        ['InstrumentBinding', 'create'],
        ['Archive1', 'create'],
      ])
      expect(plan1.outputs).toBeUndefined()

      const snap1 = await Effect.runPromise(snapshot('personal', undefined, runtimeOpts))
      const apply1 = await Effect.runPromise(
        composeWithOutputs('personal', true, emit, false, snap1, runtimeOpts),
      )
      expect(apply1.outputs?.engine).toBe('alchemy')
      expect(apply1.outputs?.released).toBe(false)
      expect(apply1.outputs?.archives).toHaveLength(1)
      expect(server.getExposureCount()).toBe(0)

      // 2. Second plan & apply is a clean no-op.
      const planNoop = await Effect.runPromise(
        composeWithOutputs('personal', false, emit, false, undefined, runtimeOpts),
      )
      expect(planNoop.resources.every(r => r.action === 'noop')).toBe(true)
      expect(server.getExposureCount()).toBe(0)

      // 3. Introduce test-owned drift -> Alchemy detects update -> apply repairs it.
      await Effect.runPromise(introduceDrift('personal', emit, runtimeOpts))
      const planDrift = await Effect.runPromise(
        composeWithOutputs('personal', false, emit, false, undefined, runtimeOpts),
      )
      expect(planDrift.resources.find(r => r.id === 'InstrumentBinding')?.action).toBe('update')

      // Stale snapshot from before drift must fail apply!
      const staleExit = await Effect.runPromiseExit(
        composeWithOutputs('personal', true, emit, false, snap1, runtimeOpts),
      )
      expect(Exit.isFailure(staleExit)).toBe(true)

      const snapDrift = await Effect.runPromise(snapshot('personal', undefined, runtimeOpts))
      await Effect.runPromise(
        composeWithOutputs('personal', true, emit, false, snapDrift, runtimeOpts),
      )
      expect(server.getExposureCount()).toBe(0)

      // 4. Explicit observation via generated Distilled SDK consumes Alchemy Outputs.
      const obs = await Effect.runPromise(
        observe('personal', emit, undefined, {
          ...runtimeOpts,
          adapter: 'generated-distilled-sdk',
          leaseStore,
        }),
      )
      expect(obs.adapter).toBe('generated-distilled-sdk')
      expect(obs.engine).toBe('alchemy')
      expect(obs.width).toBe(32)
      expect(obs.height).toBe(32)
      expect(server.getExposureCount()).toBe(1)

      // 5. Negative control: wrong binding (miswired cameraId) refuses observation before exposure.
      await Effect.runPromise(introduceMiswire('personal', emit, runtimeOpts))
      const miswireExit = await Effect.runPromiseExit(
        observe('personal', emit, undefined, {
          ...runtimeOpts,
          adapter: 'generated-distilled-sdk',
          leaseStore,
        }),
      )
      expect(Exit.isFailure(miswireExit)).toBe(true)
      expect(String(miswireExit)).toContain('does not match applied InstrumentBinding')
      expect(server.getExposureCount()).toBe(1)

      // Repair via plan + apply, then test release retains captured archives.
      const snapRepair = await Effect.runPromise(snapshot('personal', undefined, runtimeOpts))
      await Effect.runPromise(
        composeWithOutputs('personal', true, emit, false, snapRepair, runtimeOpts),
      )
      const releaseRes = await Effect.runPromise(
        composeWithOutputs('personal', true, emit, true, undefined, runtimeOpts),
      )
      expect(releaseRes.outputs?.released).toBe(true)
      const persistedOutputs = await Effect.runPromise(loadOutputs('personal', runtimeOpts))
      expect(persistedOutputs?.released).toBe(true)

      const retained = await Effect.runPromise(listRetainedArchives('personal', runtimeOpts))
      expect(retained).toContain(`archive/${obs.runId}.json`)

      // Observation after release must be refused before hitting the simulator.
      const postReleaseExit = await Effect.runPromiseExit(
        observe('personal', emit, undefined, {
          ...runtimeOpts,
          adapter: 'generated-distilled-sdk',
          leaseStore,
        }),
      )
      expect(Exit.isFailure(postReleaseExit)).toBe(true)
      expect(server.getExposureCount()).toBe(1)
    } finally {
      await server.close()
      await fs.rm(runtimeDir, { recursive: true, force: true })
    }
  }, 20000)

  it('runs manual Effect baseline on personal-backup mirror topology with 0 workflow changes', async () => {
    const server = await startLoopbackAlpacaServer()
    const runtimeDir = await fs.mkdtemp(path.join(os.tmpdir(), 'aperture-manual-'))
    const leaseStore = makeLeaseStore(path.join(runtimeDir, 'leases/Kestrel-30'))
    const runtimeOpts = {
      runtimeDir,
      inventory: {
        endpoint: server.endpoint,
        verifyLocalXml: false,
        expectedUniqueIds: server.uniqueIds,
      },
    }
    try {
      const prepared = await Effect.runPromise(
        preparePlainEffect('personal-backup', () => {}, runtimeOpts),
      )
      expect(prepared.outputs.engine).toBe('manual-effect')
      expect(prepared.outputs.archives).toHaveLength(2)

      const obs = await Effect.runPromise(
        observe('personal-backup', () => {}, undefined, {
          ...runtimeOpts,
          adapter: 'generated-distilled-sdk',
          leaseStore,
        }),
      )
      expect(obs.engine).toBe('manual-effect')
      expect(obs.archivesWritten).toBe(2)

      const primary = await fs.readFile(
        path.join(runtimeDir, 'personal-backup/archive', `${obs.runId}.json`),
        'utf8',
      )
      const mirror = await fs.readFile(
        path.join(runtimeDir, 'personal-backup/mirror', `${obs.runId}.json`),
        'utf8',
      )
      expect(primary).toBe(mirror)
    } finally {
      await server.close()
      await fs.rm(runtimeDir, { recursive: true, force: true })
    }
  })

  it('expires institutional leases deterministically under Effect TestClock without wall-clock sleeps', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'aperture-testclock-lease-'))
    try {
      const store = makeLeaseStore(directory)
      const result = await Effect.runPromise(
        Effect.gen(function* () {
          const claim = yield* store.acquire('observer-alpha', 30_000)
          const activeStatus = yield* store.status()

          yield* TestClock.adjust('15 seconds')
          const midStatus = yield* store.status()

          yield* TestClock.adjust('15 seconds')
          const expiredStatus = yield* store.status()
          const deniedExit = yield* Effect.exit(
            store.execute(true, claim, Effect.succeed('should-not-run')),
          )

          return { activeStatus, midStatus, expiredStatus, deniedExit }
        }).pipe(Effect.provide(TestClock.layer())),
      )

      expect(result.activeStatus.state).toBe('active')
      expect(result.activeStatus.remainingMs).toBe(30_000)
      expect(result.midStatus.state).toBe('active')
      expect(result.midStatus.remainingMs).toBe(15_000)
      expect(result.expiredStatus.state).toBe('expired')
      expect(result.expiredStatus.remainingMs).toBe(0)
      expect(Exit.isFailure(result.deniedExit)).toBe(true)
      expect(String(result.deniedExit)).toContain('lease-expired')
    } finally {
      await fs.rm(directory, { recursive: true, force: true })
    }
  })
})
