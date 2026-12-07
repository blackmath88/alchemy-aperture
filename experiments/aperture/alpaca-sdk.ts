import * as API from '@distilled.cloud/core/api'
import { getAnn, getProps } from '@distilled.cloud/core/annotations'
import { httpSymbol, labelSymbol, querySymbol, type HttpTrait } from '@distilled.cloud/core/trait'
import { Context, Effect, Layer, Predicate, Schema } from 'effect'
import {
  getCameraDeviceNumberImagearray,
  getCameraDeviceNumberImageready,
  getCameraDeviceNumberLastexposureduration,
  getCameraDeviceNumberLastexposurestarttime,
  getCameraDeviceNumberMaxadu,
  getFilterwheelDeviceNumberNames,
  getFilterwheelDeviceNumberPosition,
  putCameraDeviceNumberNumx,
  putCameraDeviceNumberNumy,
  putCameraDeviceNumberStartexposure,
  putDeviceTypeDeviceNumberConnected,
  putFilterwheelDeviceNumberPosition,
} from './generated-alpaca-bridge.mjs'
import { isLoopbackEndpoint } from './config.ts'
import { Binding, Camera, LabError, type Event, type Frame } from './model.ts'

export class AlpacaError extends Schema.TaggedError<AlpacaError>()('AlpacaError', {
  number: Schema.Number,
  message: Schema.String,
  operation: Schema.String,
}) {}

export class AlpacaTransportError extends Schema.TaggedError<AlpacaTransportError>()('AlpacaTransportError', {
  message: Schema.String,
  operation: Schema.String,
  status: Schema.optional(Schema.Number),
}) {}

export type AlpacaSdkError = AlpacaError | AlpacaTransportError

export interface AlpacaEndpointConfig {
  readonly baseUrl: string
  readonly clientId: number
  readonly nextTransactionId: () => number
  readonly emit?: (event: Event) => void
}

export class AlpacaEndpoint extends Context.Service<AlpacaEndpoint, AlpacaEndpointConfig>()(
  'aperture/AlpacaEndpoint',
) {}

export class AlpacaHttpTransport extends Context.Service<
  AlpacaHttpTransport,
  {
    readonly send: (
      request: Request,
      operation: string,
    ) => Effect.Effect<Response, AlpacaTransportError>
  }
>()('aperture/AlpacaHttpTransport') {}

// NOTE: Isolated thin Fetch adapter for loopback HTTP calls with redirect refusal and bounded timeout.
export const AlpacaHttpTransportLive = Layer.succeed(AlpacaHttpTransport, {
  send: (request, operation) =>
    Effect.tryPromise({
      try: () =>
        fetch(request, {
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        }),
      catch: error =>
        new AlpacaTransportError({
          operation,
          message: error instanceof Error ? error.message : String(error),
        }),
    }),
})

const AlpacaEnvelope = Schema.Struct({
  ErrorNumber: Schema.Number,
  ErrorMessage: Schema.String,
  ClientTransactionID: Schema.optional(Schema.Number),
  ServerTransactionID: Schema.optional(Schema.Number),
  Value: Schema.optional(Schema.Unknown),
  Type: Schema.optional(Schema.Number),
  Rank: Schema.optional(Schema.Number),
})

const isHttpTrait = (value: unknown): value is HttpTrait =>
  Predicate.isObject(value) &&
  Predicate.isString(value.method) &&
  Predicate.isString(value.uri)

const normalizeInputRecord = (input: unknown): Record<string, unknown> =>
  Predicate.isObject(input) ? { ...input } : {}

// General Effect-native Distilled Protocol Layer for ASCOM Alpaca v1 generated operations.
// Reads Http, Label, and Query trait annotations directly from the unmodified generated operation ASTs.
export const AlpacaLiveProtocol: Layer.Layer<
  API.Protocol,
  never,
  never
> = Layer.succeed(API.Protocol, {
  encode: () =>
    Effect.die(new Error('AlpacaLiveProtocol executes through Protocol.call.')),
  decode: () =>
    Effect.die(new Error('AlpacaLiveProtocol executes through Protocol.call.')),
  call: (operation, rawInput) =>
    Effect.gen(function* () {
      const endpointConfig = yield* AlpacaEndpoint
      const transport = yield* AlpacaHttpTransport
      const trait = getAnn(operation.inputAst, httpSymbol)
      if (!isHttpTrait(trait)) {
        return yield* new AlpacaTransportError({
          operation: 'unknown',
          message: 'Generated operation is missing Distilled Http trait annotation.',
        })
      }
      const operationLabel = `${trait.method} ${trait.uri}`
      if (!isLoopbackEndpoint(endpointConfig.baseUrl)) {
        return yield* new AlpacaTransportError({
          operation: operationLabel,
          message: `Refusing non-loopback Alpaca endpoint: ${endpointConfig.baseUrl}`,
        })
      }

      const input = normalizeInputRecord(rawInput)
      const props = getProps(operation.inputAst)
      const queryParams = new URLSearchParams()
      const formParams = new URLSearchParams()
      let resolvedPath = trait.uri

      const clientId = input.ClientID ?? endpointConfig.clientId
      const txId = input.ClientTransactionID ?? endpointConfig.nextTransactionId()

      for (const prop of props) {
        const key = String(prop.name)
        const value = key === 'ClientID' ? clientId : key === 'ClientTransactionID' ? txId : input[key]
        if (value === undefined) {
          continue
        }
        const labelAnn = getAnn(prop.type, labelSymbol)
        const queryAnn = getAnn(prop.type, querySymbol)
        if (labelAnn !== undefined) {
          const placeholder = Predicate.isString(labelAnn) ? labelAnn : key
          resolvedPath = resolvedPath.replace(`{${placeholder}}`, encodeURIComponent(String(value)))
        } else if (queryAnn !== undefined || trait.method === 'GET') {
          const paramName = Predicate.isString(queryAnn) ? queryAnn : key
          queryParams.set(paramName, String(value))
        } else {
          formParams.set(key, String(value))
        }
      }

      if (/\{[^}]+\}/.test(resolvedPath)) {
        return yield* new AlpacaTransportError({
          operation: operationLabel,
          message: `Unresolved URI template label in ${resolvedPath}`,
        })
      }

      const base = endpointConfig.baseUrl.replace(/\/$/, '')
      const url = `${base}/api/v1${resolvedPath}${queryParams.size > 0 ? `?${queryParams.toString()}` : ''}`
      const request =
        trait.method === 'GET' || trait.method === 'HEAD'
          ? new Request(url, { method: trait.method })
          : new Request(url, {
              method: trait.method,
              headers: { 'content-type': 'application/x-www-form-urlencoded' },
              body: formParams.toString(),
            })

      const response = yield* transport.send(request, operationLabel)
      if (!response.ok) {
        return yield* new AlpacaTransportError({
          operation: operationLabel,
          status: response.status,
          message: `Alpaca HTTP ${response.status} for ${trait.method} ${resolvedPath}`,
        })
      }

      const rawJson = yield* Effect.tryPromise({
        try: () => response.json(),
        catch: error =>
          new AlpacaTransportError({
            operation: operationLabel,
            message: `Unreadable Alpaca JSON response: ${error instanceof Error ? error.message : String(error)}`,
          }),
      })

      const envelope = yield* Schema.decodeUnknownEffect(AlpacaEnvelope)(rawJson).pipe(
        Effect.mapError(
          error =>
            new AlpacaTransportError({
              operation: operationLabel,
              message: `Invalid Alpaca envelope: ${String(error)}`,
            }),
        ),
      )

      endpointConfig.emit?.({
        kind: 'distilled-sdk-alpaca',
        detail: `${trait.method} /api/v1${resolvedPath} (tx=${txId}): ErrorNumber=${envelope.ErrorNumber}`,
      })

      if (envelope.ErrorNumber !== 0) {
        return yield* new AlpacaError({
          number: envelope.ErrorNumber,
          message: envelope.ErrorMessage,
          operation: operationLabel,
        })
      }

      return envelope
    }) as Effect.Effect<unknown, never, never>,
})

// Re-bind an unmodified generated operation from experiments/alpaca-official-sdk/generated/alpaca.ts
// onto AlpacaLiveProtocol using its exact generated input/output schemas and zero automatic retry.
export const bindLiveOperation = <I, O>(
  generatedOp: API.OperationMethod<I, O, unknown, unknown>,
): ((
  input: I,
) => Effect.Effect<O, AlpacaSdkError, AlpacaEndpoint | AlpacaHttpTransport>) => {
  const liveOp = API.make(() => ({
    input: generatedOp.input,
    output: generatedOp.output,
    errors: [],
    protocol: AlpacaLiveProtocol,
  }))
  return (input: I) =>
    liveOp(input) as unknown as Effect.Effect<
      O,
      AlpacaSdkError,
      AlpacaEndpoint | AlpacaHttpTransport
    >
}

export const generatedCameraOperations = {
  putConnected: bindLiveOperation(putDeviceTypeDeviceNumberConnected),
  getFilterNames: bindLiveOperation(getFilterwheelDeviceNumberNames),
  putFilterPosition: bindLiveOperation(putFilterwheelDeviceNumberPosition),
  getFilterPosition: bindLiveOperation(getFilterwheelDeviceNumberPosition),
  putNumX: bindLiveOperation(putCameraDeviceNumberNumx),
  putNumY: bindLiveOperation(putCameraDeviceNumberNumy),
  getMaxAdu: bindLiveOperation(getCameraDeviceNumberMaxadu),
  putStartExposure: bindLiveOperation(putCameraDeviceNumberStartexposure),
  getImageReady: bindLiveOperation(getCameraDeviceNumberImageready),
  getLastExposureStartTime: bindLiveOperation(getCameraDeviceNumberLastexposurestarttime),
  getLastExposureDuration: bindLiveOperation(getCameraDeviceNumberLastexposureduration),
  getImageArray: bindLiveOperation(getCameraDeviceNumberImagearray),
}

export const pollBounded = <A, E, R>(
  read: Effect.Effect<A, E, R>,
  isReady: (value: A) => boolean,
  maxAttempts: number,
  timeoutMessage: string,
): Effect.Effect<void, E | LabError, R> =>
  Effect.gen(function* () {
    const first = yield* read
    if (isReady(first)) {
      return
    }
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      yield* Effect.sleep('100 millis')
      const next = yield* read
      if (isReady(next)) {
        return
      }
    }
    return yield* new LabError({ message: timeoutMessage })
  })

const toLabError = (error: AlpacaSdkError, prefix = ''): LabError =>
  error._tag === 'AlpacaError'
    ? new LabError({ message: `${prefix}Alpaca ${error.number}: ${error.message}` })
    : new LabError({ message: `${prefix}${error.message}` })

const decodeField = <A>(schema: Schema.Codec<A, unknown>, value: unknown, label: string) =>
  Schema.decodeUnknownEffect(schema)(value).pipe(
    Effect.mapError(error => new LabError({ message: `Invalid ${label}: ${String(error)}` })),
  )

export const makeEndpointLayer = (
  baseUrl: string,
  emit?: (event: Event) => void,
  clientId = 42,
): Layer.Layer<AlpacaEndpoint> => {
  let tx = 0
  return Layer.succeed(AlpacaEndpoint, {
    baseUrl,
    clientId,
    nextTransactionId: () => {
      tx += 1
      return tx
    },
    ...(emit ? { emit } : {}),
  })
}

export const generatedCameraLayer = (
  binding: Binding,
  emit: (event: Event) => void,
  executeExposure: <A>(effect: Effect.Effect<A, LabError>) => Effect.Effect<A, LabError> = effect =>
    effect,
  transportLayer: Layer.Layer<AlpacaHttpTransport> = AlpacaHttpTransportLive,
): Layer.Layer<Camera> => {
  const sdkEnv = Layer.mergeAll(makeEndpointLayer(binding.endpoint, emit), transportLayer)

  return Layer.succeed(Camera, {
    capture: Effect.gen(function* () {
      yield* generatedCameraOperations
        .putConnected({ device_type: 'camera', device_number: binding.camera, Connected: true })
        .pipe(Effect.mapError(e => toLabError(e)))
      yield* generatedCameraOperations
        .putConnected({
          device_type: 'filterwheel',
          device_number: binding.filterwheel,
          Connected: true,
        })
        .pipe(Effect.mapError(e => toLabError(e)))

      const namesResp = yield* generatedCameraOperations
        .getFilterNames({ device_number: binding.filterwheel })
        .pipe(Effect.mapError(e => toLabError(e)))
      const names = yield* decodeField(Schema.Array(Schema.String), namesResp.Value, 'filter names')
      const vIndex = names.indexOf('V')
      if (vIndex < 0) {
        return yield* new LabError({ message: 'V filter disappeared; refusing exposure.' })
      }

      yield* generatedCameraOperations
        .putFilterPosition({ device_number: binding.filterwheel, Position: vIndex })
        .pipe(Effect.mapError(e => toLabError(e)))
      yield* pollBounded(
        generatedCameraOperations
          .getFilterPosition({ device_number: binding.filterwheel })
          .pipe(Effect.mapError(e => toLabError(e))),
        resp => resp.Value === vIndex,
        40,
        'Filter did not settle; no exposure.',
      )

      yield* generatedCameraOperations
        .putNumX({ device_number: binding.camera, NumX: 32 })
        .pipe(Effect.mapError(e => toLabError(e)))
      yield* generatedCameraOperations
        .putNumY({ device_number: binding.camera, NumY: 32 })
        .pipe(Effect.mapError(e => toLabError(e)))

      const maxAduResp = yield* generatedCameraOperations
        .getMaxAdu({ device_number: binding.camera })
        .pipe(Effect.mapError(e => toLabError(e)))
      const maxadu = yield* decodeField(Schema.Number, maxAduResp.Value, 'maxadu')

      // NOTE: Zero automatic retry on StartExposure. Any failure after dispatch leaves outcome uncertain.
      yield* executeExposure(
        generatedCameraOperations
          .putStartExposure({
            device_number: binding.camera,
            Duration: 0.1,
            Light: true,
          })
          .pipe(
            Effect.provide(sdkEnv),
            Effect.mapError(e =>
              toLabError(e, 'Exposure outcome uncertain; never retry automatically. '),
            ),
            Effect.asVoid,
          ),
      )

      yield* pollBounded(
        generatedCameraOperations
          .getImageReady({ device_number: binding.camera })
          .pipe(Effect.mapError(e => toLabError(e, 'Exposure outcome uncertain: '))),
        resp => resp.Value === true,
        100,
        'Exposure outcome uncertain: readiness timed out.',
      )

      const startResp = yield* generatedCameraOperations
        .getLastExposureStartTime({ device_number: binding.camera })
        .pipe(Effect.mapError(e => toLabError(e)))
      const exposureStart = yield* decodeField(
        Schema.String,
        startResp.Value,
        'lastexposurestarttime',
      )

      const durationResp = yield* generatedCameraOperations
        .getLastExposureDuration({ device_number: binding.camera })
        .pipe(Effect.mapError(e => toLabError(e)))
      const duration = yield* decodeField(Schema.Number, durationResp.Value, 'lastexposureduration')

      const arrayResp = yield* generatedCameraOperations
        .getImageArray({ device_number: binding.camera })
        .pipe(Effect.mapError(e => toLabError(e)))
      const pixels = yield* decodeField(
        Schema.Array(Schema.Array(Schema.Number)),
        arrayResp.Value,
        'imagearray',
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
        return yield* new LabError({
          message:
            'Frame refused: shape, saturation, exposure duration or timestamp quality check failed.',
        })
      }

      const frame: Frame = {
        exposureStart,
        duration,
        maxadu,
        width: pixels.length,
        height: pixels[0]?.length ?? 0,
        pixels,
      }
      return frame
    }).pipe(Effect.provide(sdkEnv)),
  })
}
