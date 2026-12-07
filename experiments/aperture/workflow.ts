import { Effect, Layer } from 'effect'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID, createHash } from 'node:crypto'
import { Archive, Camera, disclaimer, fit, io, LabError, type Event, type Profile } from './model.ts'
import { archivePaths, loadBinding, runtime, safePath } from './infra.ts'
import { cameraLayer, inventory } from './alpaca.ts'
import { syntheticAnalysis } from './science.ts'
import { leases, type Claim } from './lease.ts'
export const scienceWorkflow = Effect.gen(function* () {
  const camera = yield* Camera
  const archive = yield* Archive
  const runId = yield* Effect.sync(randomUUID)
  const frame = yield* camera.capture
  const saved = yield* archive.save(runId, frame)
  return { runId, exposureStart: frame.exposureStart, duration: frame.duration, maxadu: frame.maxadu, width: frame.width, height: frame.height, archive: saved }
})
const archiveLayer = (profile: Profile) => Layer.succeed(Archive, {
  save: (runId, frame) => io(async () => {
    const document = { disclaimer, syntheticAnalysis: syntheticAnalysis(), target: 'SB-0001', evidence: 'official Alpaca simulator pixels; not calibrated photometry', timeStandard: 'UTC reported by simulator; no barycentric correction', ...frame }
    const body = JSON.stringify(document)
    await Promise.all(archivePaths(profile).map(async dir => {
      await fs.access(path.join(dir, '.aperture-owned.json'))
      await fs.writeFile(path.join(dir, `${runId}.json`), body, { flag: 'wx' })
      await fs.writeFile(path.join(dir, `${runId}.sha256`), createHash('sha256').update(body).digest('hex'))
    }))
    return `${profile}/archive/${runId}.json`
  }),
})
export const observe = (profile: Profile, emit: (e: Event) => void, claim?: Claim) => Effect.gen(function* () {
  yield* fit(profile)
  yield* leases.execute(profile === 'institution', claim, Effect.void, 'check')
  const binding = yield* loadBinding(profile).pipe(Effect.mapError(e => new LabError({ message: `Apply a valid binding first: ${String(e)}` })))
  const current = yield* inventory
  if (JSON.stringify(current) !== JSON.stringify(binding)) { return yield* Effect.fail(new LabError({ message: 'Live simulator inventory changed. Plan/apply again before observation.' })) }
  yield* io(async () => {
    try { await fs.access(path.join(runtime, 'uncertain.json')); throw new Error('Uncertain exposure latch is set. Restart the fictional simulator and explicitly reconcile before another run.') } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') { throw e } }
    await Promise.all(archivePaths(profile).map(async dir => {
      await safePath(path.join(dir, '.aperture-owned.json'))
      const marker = JSON.parse(await fs.readFile(path.join(dir, '.aperture-owned.json'), 'utf8'))
      if (marker.owner !== 'aperture-v1') { throw new Error('Archive ownership missing; refusing exposure') }
      await fs.access(dir, fs.constants.W_OK)
    }))
  })
  emit({ kind: 'local-fictional-device', detail: 'Explicit observation started. Same workflow for both archive compositions.' })
  yield* io(() => fs.writeFile(path.join(runtime, 'uncertain.json'), JSON.stringify({ reason: 'Observation started; completion not yet archived', profile }), { flag: 'wx' }))
  const attempt = { started: false }
  const executeExposure = <A>(effect: Effect.Effect<A, LabError>) => leases.execute(profile === 'institution', claim, Effect.sync(() => { attempt.started = true }).pipe(Effect.andThen(effect)))
  const result = yield* scienceWorkflow.pipe(
    Effect.provide(Layer.mergeAll(cameraLayer(binding, emit, executeExposure), archiveLayer(profile))),
    Effect.ensuring(Effect.suspend(() => attempt.started ? Effect.void : io(() => fs.rm(path.join(runtime, 'uncertain.json'), { force: true })).pipe(Effect.orDie))),
  )
  yield* io(() => fs.rm(path.join(runtime, 'uncertain.json')))
  return result
})
