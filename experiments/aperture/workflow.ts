import { Effect, Layer } from 'effect'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import {
  Archive,
  Camera,
  disclaimer,
  fit,
  io,
  LabError,
  type EngineMode,
  type Event,
  type Profile,
  type SdkAdapter,
} from './model.ts'
import {
  archivePaths,
  loadBinding,
  loadOutputs,
  runtime,
  safePath,
  type RuntimeOptions,
} from './infra.ts'
import { cameraLayer as handwrittenCameraLayer, inventoryAt } from './alpaca.ts'
import { generatedCameraLayer } from './alpaca-sdk.ts'
import { syntheticAnalysis } from './science.ts'
import { leases, makeLeaseStore, type Claim } from './lease.ts'

// Unchanged across personal, personal-backup, institution, Alchemy, manual Effect,
// and both Alpaca adapters (0 workflow changes).
export const scienceWorkflow = Effect.gen(function* () {
  const camera = yield* Camera
  const archive = yield* Archive
  const runId = yield* Effect.sync(randomUUID)
  const frame = yield* camera.capture
  const saved = yield* archive.save(runId, frame)
  return {
    runId,
    exposureStart: frame.exposureStart,
    duration: frame.duration,
    maxadu: frame.maxadu,
    width: frame.width,
    height: frame.height,
    archive: saved,
  }
})

const archiveLayer = (
  profile: Profile,
  directories: ReadonlyArray<string>,
  adapter: SdkAdapter,
  engine: EngineMode,
) =>
  Layer.succeed(Archive, {
    save: (runId, frame) =>
      io(async () => {
        const document = {
          disclaimer,
          syntheticAnalysis: syntheticAnalysis(),
          target: 'SB-0001',
          adapter,
          engine,
          evidence:
            adapter === 'generated-distilled-sdk'
              ? 'official ASCOM Alpaca generated Distilled SDK transport pixels; not calibrated photometry'
              : 'handwritten Alpaca fallback transport pixels; not calibrated photometry',
          timeStandard: 'UTC reported by simulator; no barycentric correction',
          ...frame,
        }
        const body = JSON.stringify(document)
        await Promise.all(
          directories.map(async dir => {
            await fs.access(path.join(dir, '.aperture-owned.json'))
            await fs.writeFile(path.join(dir, `${runId}.json`), body, { flag: 'wx' })
            await fs.writeFile(
              path.join(dir, `${runId}.sha256`),
              createHash('sha256').update(body).digest('hex'),
            )
          }),
        )
        return `${profile}/archive/${runId}.json`
      }),
  })

export interface ObserveOptions extends RuntimeOptions {
  readonly adapter?: SdkAdapter
  readonly leaseStore?: ReturnType<typeof makeLeaseStore>
}

export const observe = (
  profile: Profile,
  emit: (e: Event) => void,
  claim?: Claim,
  options?: ObserveOptions,
) =>
  Effect.gen(function* () {
    const adapter: SdkAdapter = options?.adapter ?? 'generated-distilled-sdk'
    const runtimeDir = path.resolve(options?.runtimeDir ?? runtime)
    const leaseCoordinator = options?.leaseStore ?? leases

    yield* fit(profile)
    yield* leaseCoordinator.execute(profile === 'institution', claim, Effect.void, 'check')

    const outputs = yield* loadOutputs(profile, options).pipe(
      Effect.catch(() => Effect.succeed(undefined)),
    )
    if (outputs?.released) {
      return yield* new LabError({
        message: 'Apparatus was released; plan and apply again before observing.',
      })
    }
    const engine: EngineMode = outputs?.engine ?? 'alchemy'
    const directories =
      outputs && outputs.archives.length > 0 ? outputs.archives : archivePaths(profile, options)

    const binding = yield* loadBinding(profile, options).pipe(
      Effect.mapError(e => new LabError({ message: `Apply a valid binding first: ${String(e)}` })),
    )
    const current = yield* inventoryAt(options?.inventory)
    if (JSON.stringify(current) !== JSON.stringify(binding)) {
      return yield* Effect.fail(
        new LabError({
          message:
            'Live simulator inventory does not match applied InstrumentBinding. Plan/apply again before observation.',
        }),
      )
    }

    const latchFile = path.join(runtimeDir, 'uncertain.json')
    yield* io(async () => {
      try {
        await fs.access(latchFile)
        throw new Error(
          'Uncertain exposure latch is set. Restart the fictional simulator and explicitly reconcile before another run.',
        )
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw e
        }
      }
      await Promise.all(
        directories.map(async dir => {
          await safePath(path.join(dir, '.aperture-owned.json'), runtimeDir)
          const marker = JSON.parse(
            await fs.readFile(path.join(dir, '.aperture-owned.json'), 'utf8'),
          )
          if (marker.owner !== 'aperture-v1') {
            throw new Error('Archive ownership missing; refusing exposure')
          }
          await fs.access(dir, fs.constants.W_OK)
        }),
      )
    })

    emit({
      kind: 'local-fictional-device',
      detail: `Explicit observation started (${engine} / ${adapter}). Same scienceWorkflow for every apparatus profile.`,
    })
    yield* io(() =>
      fs.writeFile(
        latchFile,
        JSON.stringify({
          reason: 'Observation started; completion not yet archived',
          profile,
          adapter,
          engine,
        }),
        { flag: 'wx' },
      ),
    )

    const attempt = { started: false }
    const executeExposure = <A>(effect: Effect.Effect<A, LabError>) =>
      leaseCoordinator.execute(
        profile === 'institution',
        claim,
        Effect.sync(() => {
          attempt.started = true
        }).pipe(Effect.andThen(effect)),
      )

    const selectedCameraLayer =
      adapter === 'generated-distilled-sdk'
        ? generatedCameraLayer(binding, emit, executeExposure)
        : handwrittenCameraLayer(binding, emit, executeExposure)

    const result = yield* scienceWorkflow.pipe(
      Effect.provide(
        Layer.mergeAll(selectedCameraLayer, archiveLayer(profile, directories, adapter, engine)),
      ),
      Effect.ensuring(
        Effect.suspend(() =>
          attempt.started
            ? Effect.void
            : io(() => fs.rm(latchFile, { force: true })).pipe(Effect.orDie),
        ),
      ),
    )
    yield* io(() => fs.rm(latchFile))
    return {
      ...result,
      adapter,
      engine,
      archivesWritten: directories.length,
    }
  })
