import * as fs from 'node:fs/promises'
import { Effect, Layer, Schema } from 'effect'
import { Binding, Camera, LabError, io, type Event } from './model.ts'
const Envelope = Schema.Struct({ ErrorNumber: Schema.Number, ErrorMessage: Schema.String, Value: Schema.optional(Schema.Unknown) })
export const endpoint = 'http://127.0.0.1:32323' as const
export const request = (device: string, operation: string, method: 'GET' | 'PUT' = 'GET', values: Record<string, string> = {}, emit: (e: Event) => void = () => {}) => Effect.gen(function* () {
  const body = new URLSearchParams({ ClientID: '42', ClientTransactionID: '1', ...values })
  const url = `${endpoint}/${device}/${operation}${method === 'GET' ? '?' + body : ''}`
  const raw = yield* io(async () => {
    const response = await fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(10000), ...(method === 'PUT' ? { body, headers: { 'content-type': 'application/x-www-form-urlencoded' } } : {}) })
    if (!response.ok) { throw new Error(`Alpaca HTTP ${response.status}`) }
    return response.json()
  })
  const envelope = yield* Schema.decodeUnknownEffect(Envelope)(raw).pipe(Effect.mapError(e => new LabError({ message: String(e) })))
  emit({ kind: 'alpaca', detail: `${method} ${device}/${operation}: ErrorNumber=${envelope.ErrorNumber}` })
  if (envelope.ErrorNumber !== 0) { return yield* Effect.fail(new LabError({ message: `Alpaca ${envelope.ErrorNumber}: ${envelope.ErrorMessage}` })) }
  return envelope.Value
})
const decode = <A>(schema: Schema.Codec<A, unknown>, value: unknown) => Schema.decodeUnknownEffect(schema)(value).pipe(Effect.mapError(e => new LabError({ message: String(e) })))
export const inventory = Effect.gen(function* () {
  const identity = yield* request('management/v1', 'description').pipe(Effect.flatMap(v => decode(Schema.Struct({ ServerName: Schema.Literal('ASCOM Alpaca Simulators'), Manufacturer: Schema.Literal('ASCOM Initiative'), ManufacturerVersion: Schema.String }), v)))
  if (!identity.ManufacturerVersion.startsWith('0.4.0+')) { return yield* Effect.fail(new LabError({ message: 'Unverified simulator version; no device commands allowed.' })) }
  const devices = yield* request('management/v1', 'configureddevices')
  const entries = yield* decode(Schema.Array(Schema.Struct({ DeviceType: Schema.String, DeviceNumber: Schema.Number, UniqueID: Schema.String })), devices)
  const number = (type: string) => entries.find(d => d.DeviceType.toLowerCase() === type)?.DeviceNumber
  const camera = number('camera'), telescope = number('telescope'), filterwheel = number('filterwheel')
  if (camera === undefined || telescope === undefined || filterwheel === undefined) { return yield* Effect.fail(new LabError({ message: 'Official simulator must expose camera, telescope and filterwheel.' })) }
  const ids = yield* Effect.forEach(['camera', 'telescope', 'filterwheel'], type => io(async () => {
    const xml = await fs.readFile(`.aperture-scratch/omnisim-config/ascom/alpaca/ascom-alpaca-simulator/${type}/v1/instance-0.xml`, 'utf8')
    const id = xml.match(/<Key>UniqueID<\/Key>\s*<Value>([^<]+)<\/Value>/)?.[1]
    if (!id || entries.find(d => d.DeviceType.toLowerCase() === type)?.UniqueID !== id) { throw new Error('Simulator identity does not match the locally launched instance') }
    return id
  }))
  const names = yield* request(`api/v1/filterwheel/${filterwheel}`, 'names').pipe(Effect.flatMap(v => decode(Schema.Array(Schema.String), v)))
  if (!names.includes('V')) { return yield* Effect.fail(new LabError({ message: 'Simulator filter inventory lacks V; configure V explicitly before apply.' })) }
  return Binding.make({ owner: 'aperture-v1', instrument: 'Kestrel-30', endpoint, camera, telescope, filterwheel, cameraId: ids[0]!, telescopeId: ids[1]!, filterwheelId: ids[2]! })
})
export const cameraLayer = (binding: Binding, emit: (e: Event) => void, executeExposure: <A>(effect: Effect.Effect<A, LabError>) => Effect.Effect<A, LabError> = effect => effect) => Layer.succeed(Camera, {
  capture: Effect.gen(function* () {
    const cam = `api/v1/camera/${binding.camera}`
    const wheel = `api/v1/filterwheel/${binding.filterwheel}`
    yield* request(cam, 'connected', 'PUT', { Connected: 'true' }, emit)
    yield* request(wheel, 'connected', 'PUT', { Connected: 'true' }, emit)
    const names = yield* request(wheel, 'names').pipe(Effect.flatMap(v => decode(Schema.Array(Schema.String), v)))
    const v = names.indexOf('V')
    if (v < 0) { return yield* Effect.fail(new LabError({ message: 'V filter disappeared; refusing exposure.' })) }
    yield* request(wheel, 'position', 'PUT', { Position: String(v) }, emit)
    yield* poll(request(wheel, 'position'), value => value === v, 40, 'Filter did not settle; no exposure.')
    yield* request(cam, 'numx', 'PUT', { NumX: '32' }, emit)
    yield* request(cam, 'numy', 'PUT', { NumY: '32' }, emit)
    const maxadu = yield* request(cam, 'maxadu').pipe(Effect.flatMap(v => decode(Schema.Number, v)))
    yield* executeExposure(request(cam, 'startexposure', 'PUT', { Duration: '0.1', Light: 'true' }, emit).pipe(Effect.mapError(e => new LabError({ message: `Exposure outcome uncertain; never retry automatically. ${e.message}` }))))
    yield* poll(request(cam, 'imageready').pipe(Effect.mapError(e => new LabError({ message: 'Exposure outcome uncertain: ' + e.message }))), value => value === true, 100, 'Exposure outcome uncertain: readiness timed out.')
    const exposureStart = yield* request(cam, 'lastexposurestarttime').pipe(Effect.flatMap(v => decode(Schema.String, v)))
    const duration = yield* request(cam, 'lastexposureduration').pipe(Effect.flatMap(v => decode(Schema.Number, v)))
    const pixels = yield* request(cam, 'imagearray', 'GET', {}, emit).pipe(Effect.flatMap(v => decode(Schema.Array(Schema.Array(Schema.Number)), v)))
    if (pixels.length !== 32 || pixels.some(row => row.length !== 32 || row.some(value => !Number.isFinite(value) || value < 0 || value >= maxadu)) || !(duration > 0) || !Number.isFinite(Date.parse(exposureStart))) { return yield* Effect.fail(new LabError({ message: 'Frame refused: shape, saturation, exposure duration or timestamp quality check failed.' })) }
    return { exposureStart, duration, maxadu, width: pixels.length, height: pixels[0]?.length ?? 0, pixels }
  }),
})

const poll = (read: Effect.Effect<unknown, LabError>, ready: (v: unknown) => boolean, remaining: number, message: string): Effect.Effect<void, LabError> => Effect.gen(function* () {
  if (ready(yield* read)) { return }
  if (remaining <= 0) { return yield* Effect.fail(new LabError({ message })) }
  yield* Effect.sleep('100 millis')
  yield* poll(read, ready, remaining - 1, message)
})
