import * as fs from 'node:fs/promises'
import { Effect, Layer, Schema } from 'effect'
import { isLoopbackEndpoint, simulatorEndpoint } from './config.ts'
import { Binding, Camera, LabError, io, type Event } from './model.ts'

const Envelope = Schema.Struct({
  ErrorNumber: Schema.Number,
  ErrorMessage: Schema.String,
  Value: Schema.optional(Schema.Unknown),
})

export const endpoint = simulatorEndpoint()

export interface InventoryOptions {
  readonly endpoint?: string
  readonly verifyLocalXml?: boolean
  readonly expectedUniqueIds?: {
    readonly camera: string
    readonly telescope: string
    readonly filterwheel: string
  }
}

export const requestAt = (
  baseUrl: string,
  device: string,
  operation: string,
  method: 'GET' | 'PUT' = 'GET',
  values: Record<string, string> = {},
  emit: (e: Event) => void = () => {},
) =>
  Effect.gen(function* () {
    if (!isLoopbackEndpoint(baseUrl)) {
      return yield* new LabError({ message: `Refusing non-loopback Alpaca endpoint: ${baseUrl}` })
    }
    const body = new URLSearchParams({ ClientID: '42', ClientTransactionID: '1', ...values })
    const url = `${baseUrl.replace(/\/$/, '')}/${device}/${operation}${method === 'GET' ? '?' + body : ''}`
    const raw = yield* io(async () => {
      const response = await fetch(url, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        ...(method === 'PUT'
          ? { body, headers: { 'content-type': 'application/x-www-form-urlencoded' } }
          : {}),
      })
      if (!response.ok) {
        throw new Error(`Alpaca HTTP ${response.status}`)
      }
      return response.json()
    })
    const envelope = yield* Schema.decodeUnknownEffect(Envelope)(raw).pipe(
      Effect.mapError(e => new LabError({ message: String(e) })),
    )
    emit({
      kind: 'handwritten-alpaca',
      detail: `${method} ${device}/${operation}: ErrorNumber=${envelope.ErrorNumber}`,
    })
    if (envelope.ErrorNumber !== 0) {
      return yield* Effect.fail(
        new LabError({ message: `Alpaca ${envelope.ErrorNumber}: ${envelope.ErrorMessage}` }),
      )
    }
    return envelope.Value
  })

export const request = (
  device: string,
  operation: string,
  method: 'GET' | 'PUT' = 'GET',
  values: Record<string, string> = {},
  emit: (e: Event) => void = () => {},
) => requestAt(simulatorEndpoint(), device, operation, method, values, emit)

const decode = <A>(schema: Schema.Codec<A, unknown>, value: unknown) =>
  Schema.decodeUnknownEffect(schema)(value).pipe(
    Effect.mapError(e => new LabError({ message: String(e) })),
  )

export const inventoryAt = (options: InventoryOptions = {}) =>
  Effect.gen(function* () {
    const baseUrl = options.endpoint ?? simulatorEndpoint()
    const verifyLocalXml = options.verifyLocalXml ?? true
    const identity = yield* requestAt(baseUrl, 'management/v1', 'description').pipe(
      Effect.flatMap(v =>
        decode(
          Schema.Struct({
            ServerName: Schema.Literal('ASCOM Alpaca Simulators'),
            Manufacturer: Schema.Literal('ASCOM Initiative'),
            ManufacturerVersion: Schema.String,
          }),
          v,
        ),
      ),
    )
    if (!identity.ManufacturerVersion.startsWith('0.4.0+')) {
      return yield* Effect.fail(
        new LabError({ message: 'Unverified simulator version; no device commands allowed.' }),
      )
    }
    const devices = yield* requestAt(baseUrl, 'management/v1', 'configureddevices')
    const entries = yield* decode(
      Schema.Array(
        Schema.Struct({
          DeviceType: Schema.String,
          DeviceNumber: Schema.Number,
          UniqueID: Schema.String,
        }),
      ),
      devices,
    )
    const number = (type: string) =>
      entries.find(d => d.DeviceType.toLowerCase() === type)?.DeviceNumber
    const camera = number('camera')
    const telescope = number('telescope')
    const filterwheel = number('filterwheel')
    if (camera === undefined || telescope === undefined || filterwheel === undefined) {
      return yield* Effect.fail(
        new LabError({
          message: 'Official simulator must expose camera, telescope and filterwheel.',
        }),
      )
    }
    const ids = yield* Effect.forEach(
      ['camera', 'telescope', 'filterwheel'] as const,
      type =>
        io(async () => {
          const reported = entries.find(d => d.DeviceType.toLowerCase() === type)?.UniqueID
          if (options.expectedUniqueIds) {
            const expected = options.expectedUniqueIds[type]
            if (!reported || reported !== expected) {
              throw new Error('Simulator identity does not match expected loopback device ID')
            }
            return expected
          }
          if (!verifyLocalXml) {
            if (!reported) {
              throw new Error(`Missing UniqueID for ${type}`)
            }
            return reported
          }
          const xml = await fs.readFile(
            `.aperture-scratch/omnisim-config/ascom/alpaca/ascom-alpaca-simulator/${type}/v1/instance-0.xml`,
            'utf8',
          )
          const id = xml.match(/<Key>UniqueID<\/Key>\s*<Value>([^<]+)<\/Value>/)?.[1]
          if (!id || reported !== id) {
            throw new Error('Simulator identity does not match the locally launched instance')
          }
          return id
        }),
    )
    const names = yield* requestAt(baseUrl, `api/v1/filterwheel/${filterwheel}`, 'names').pipe(
      Effect.flatMap(v => decode(Schema.Array(Schema.String), v)),
    )
    if (!names.includes('V')) {
      return yield* Effect.fail(
        new LabError({
          message: 'Simulator filter inventory lacks V; configure V explicitly before apply.',
        }),
      )
    }
    return Binding.make({
      owner: 'aperture-v1',
      instrument: 'Kestrel-30',
      endpoint: baseUrl,
      camera,
      telescope,
      filterwheel,
      cameraId: ids[0]!,
      telescopeId: ids[1]!,
      filterwheelId: ids[2]!,
    })
  })

export const inventory = inventoryAt()

// Explicitly labelled handwritten fallback Alpaca adapter (retained alongside the generated Distilled SDK).
export const cameraLayer = (
  binding: Binding,
  emit: (e: Event) => void,
  executeExposure: <A>(effect: Effect.Effect<A, LabError>) => Effect.Effect<A, LabError> = effect =>
    effect,
) =>
  Layer.succeed(Camera, {
    capture: Effect.gen(function* () {
      const cam = `api/v1/camera/${binding.camera}`
      const wheel = `api/v1/filterwheel/${binding.filterwheel}`
      yield* requestAt(binding.endpoint, cam, 'connected', 'PUT', { Connected: 'true' }, emit)
      yield* requestAt(binding.endpoint, wheel, 'connected', 'PUT', { Connected: 'true' }, emit)
      const names = yield* requestAt(binding.endpoint, wheel, 'names').pipe(
        Effect.flatMap(v => decode(Schema.Array(Schema.String), v)),
      )
      const v = names.indexOf('V')
      if (v < 0) {
        return yield* Effect.fail(new LabError({ message: 'V filter disappeared; refusing exposure.' }))
      }
      yield* requestAt(binding.endpoint, wheel, 'position', 'PUT', { Position: String(v) }, emit)
      yield* poll(
        requestAt(binding.endpoint, wheel, 'position'),
        value => value === v,
        40,
        'Filter did not settle; no exposure.',
      )
      yield* requestAt(binding.endpoint, cam, 'numx', 'PUT', { NumX: '32' }, emit)
      yield* requestAt(binding.endpoint, cam, 'numy', 'PUT', { NumY: '32' }, emit)
      const maxadu = yield* requestAt(binding.endpoint, cam, 'maxadu').pipe(
        Effect.flatMap(v => decode(Schema.Number, v)),
      )
      yield* executeExposure(
        requestAt(
          binding.endpoint,
          cam,
          'startexposure',
          'PUT',
          { Duration: '0.1', Light: 'true' },
          emit,
        ).pipe(
          Effect.mapError(
            e =>
              new LabError({
                message: `Exposure outcome uncertain; never retry automatically. ${e.message}`,
              }),
          ),
        ),
      )
      yield* poll(
        requestAt(binding.endpoint, cam, 'imageready').pipe(
          Effect.mapError(e => new LabError({ message: 'Exposure outcome uncertain: ' + e.message })),
        ),
        value => value === true,
        100,
        'Exposure outcome uncertain: readiness timed out.',
      )
      const exposureStart = yield* requestAt(binding.endpoint, cam, 'lastexposurestarttime').pipe(
        Effect.flatMap(v => decode(Schema.String, v)),
      )
      const duration = yield* requestAt(binding.endpoint, cam, 'lastexposureduration').pipe(
        Effect.flatMap(v => decode(Schema.Number, v)),
      )
      const pixels = yield* requestAt(binding.endpoint, cam, 'imagearray', 'GET', {}, emit).pipe(
        Effect.flatMap(v => decode(Schema.Array(Schema.Array(Schema.Number)), v)),
      )
      if (
        pixels.length !== 32 ||
        pixels.some(
          row =>
            row.length !== 32 ||
            row.some(value => !Number.isFinite(value) || value < 0 || value >= maxadu),
        ) ||
        !(duration > 0) ||
        !Number.isFinite(Date.parse(exposureStart))
      ) {
        return yield* Effect.fail(
          new LabError({
            message:
              'Frame refused: shape, saturation, exposure duration or timestamp quality check failed.',
          }),
        )
      }
      return {
        exposureStart,
        duration,
        maxadu,
        width: pixels.length,
        height: pixels[0]?.length ?? 0,
        pixels,
      }
    }),
  })

const poll = (
  read: Effect.Effect<unknown, LabError>,
  ready: (v: unknown) => boolean,
  remaining: number,
  message: string,
): Effect.Effect<void, LabError> =>
  Effect.gen(function* () {
    if (ready(yield* read)) {
      return
    }
    if (remaining <= 0) {
      return yield* Effect.fail(new LabError({ message }))
    }
    yield* Effect.sleep('100 millis')
    yield* poll(read, ready, remaining - 1, message)
  })
