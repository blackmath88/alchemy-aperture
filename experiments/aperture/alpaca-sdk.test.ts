import { Cause, Effect, Exit, Fiber, Layer } from 'effect'
import { TestClock } from 'effect/testing'
import { describe, expect, it } from 'vitest'
import {
  AlpacaHttpTransport,
  AlpacaHttpTransportLive,
  AlpacaTransportError,
  generatedCameraLayer,
  generatedCameraOperations,
  makeEndpointLayer,
  pollBounded,
} from './alpaca-sdk.ts'
import { startLoopbackAlpacaServer } from './loopback-alpaca-server.ts'
import { Binding, Camera, type Event, LabError } from './model.ts'

const makeBinding = (endpoint: string, uniqueIds: { camera: string; telescope: string; filterwheel: string }) =>
  Binding.make({
    owner: 'aperture-v1',
    instrument: 'Kestrel-30',
    endpoint,
    camera: 0,
    telescope: 0,
    filterwheel: 0,
    cameraId: uniqueIds.camera,
    telescopeId: uniqueIds.telescope,
    filterwheelId: uniqueIds.filterwheel,
  })

describe('Generated Distilled Alpaca SDK over real loopback HTTP', () => {
  it('executes the full generated camera & filterwheel capture sequence with form encoding and query params', async () => {
    const server = await startLoopbackAlpacaServer({ readyAfterPolls: 1, filterSettlePolls: 1 })
    const events: Array<Event> = []
    try {
      const binding = makeBinding(server.endpoint, server.uniqueIds)
      const frame = await Effect.runPromise(
        Effect.gen(function* () {
          const camera = yield* Camera
          return yield* camera.capture
        }).pipe(Effect.provide(generatedCameraLayer(binding, event => events.push(event)))),
      )

      expect(frame.width).toBe(32)
      expect(frame.height).toBe(32)
      expect(frame.maxadu).toBe(65535)
      expect(frame.duration).toBe(0.1)
      expect(server.getExposureCount()).toBe(1)

      const startReq = server.requests.find(r => r.pathname === '/api/v1/camera/0/startexposure')
      expect(startReq?.method).toBe('PUT')
      expect(startReq?.contentType).toMatch(/^application\/x-www-form-urlencoded\b/)
      expect(startReq?.form.Duration).toBe('0.1')
      expect(startReq?.form.Light).toBe('true')
      expect(startReq?.form.ClientID).toBe('42')
      expect(Number(startReq?.form.ClientTransactionID)).toBeGreaterThan(0)

      const connectedCamera = server.requests.find(r => r.pathname === '/api/v1/camera/0/connected')
      const connectedWheel = server.requests.find(r => r.pathname === '/api/v1/filterwheel/0/connected')
      expect(connectedCamera?.form.Connected).toBe('true')
      expect(connectedWheel?.form.Connected).toBe('true')

      const namesReq = server.requests.find(r => r.pathname === '/api/v1/filterwheel/0/names')
      expect(namesReq?.method).toBe('GET')
      expect(namesReq?.query.ClientID).toBe('42')
      expect(Number(namesReq?.query.ClientTransactionID)).toBeGreaterThan(0)

      expect(events.some(e => e.kind === 'distilled-sdk-alpaca' && e.detail.includes('startexposure'))).toBe(true)
    } finally {
      await server.close()
    }
  })

  it('decodes HTTP-200 semantic Alpaca errors into typed AlpacaError and never blind-retries startexposure', async () => {
    const server = await startLoopbackAlpacaServer({
      failOperation: {
        matchPath: '/api/v1/camera/0/startexposure',
        method: 'PUT',
        errorNumber: 1025,
        errorMessage: 'Shutter closed by interlock',
      },
    })
    try {
      const env = Layer.mergeAll(makeEndpointLayer(server.endpoint), AlpacaHttpTransportLive)
      const directExit = await Effect.runPromiseExit(
        generatedCameraOperations
          .putStartExposure({ device_number: 0, Duration: 0.1, Light: true })
          .pipe(Effect.provide(env)),
      )
      expect(Exit.isFailure(directExit)).toBe(true)
      if (Exit.isFailure(directExit)) {
        const failure = Cause.squash(directExit.cause) as {
          _tag?: string
          number?: number
          message?: string
        }
        expect(failure._tag).toBe('AlpacaError')
        expect(failure.number).toBe(1025)
        expect(failure.message).toBe('Shutter closed by interlock')
      }
      // Exactly one HTTP request dispatched — zero blind retries.
      expect(server.getExposureCount()).toBe(1)

      const binding = makeBinding(server.endpoint, server.uniqueIds)
      const captureExit = await Effect.runPromiseExit(
        Effect.gen(function* () {
          return yield* (yield* Camera).capture
        }).pipe(Effect.provide(generatedCameraLayer(binding, () => {}))),
      )
      expect(Exit.isFailure(captureExit)).toBe(true)
      expect(String(captureExit)).toContain('Exposure outcome uncertain; never retry automatically.')
      expect(server.getExposureCount()).toBe(2)
    } finally {
      await server.close()
    }
  })

  it('refuses exposure when V filter is absent before startexposure', async () => {
    const server = await startLoopbackAlpacaServer({ filterNames: ['Red', 'Green', 'Blue'] })
    try {
      const binding = makeBinding(server.endpoint, server.uniqueIds)
      const exit = await Effect.runPromiseExit(
        Effect.gen(function* () {
          return yield* (yield* Camera).capture
        }).pipe(Effect.provide(generatedCameraLayer(binding, () => {}))),
      )
      expect(Exit.isFailure(exit)).toBe(true)
      expect(String(exit)).toContain('V filter disappeared')
      expect(server.getExposureCount()).toBe(0)
    } finally {
      await server.close()
    }
  })

  it('refuses non-loopback Alpaca endpoints before issuing any HTTP transport request', async () => {
    let called = false
    const spyTransport = Layer.succeed(AlpacaHttpTransport, {
      send: (_req, operation) => {
        called = true
        return Effect.fail(new AlpacaTransportError({ operation, message: 'should not be called' }))
      },
    })
    const env = Layer.mergeAll(makeEndpointLayer('https://remote.example'), spyTransport)
    const exit = await Effect.runPromiseExit(
      generatedCameraOperations.getMaxAdu({ device_number: 0 }).pipe(Effect.provide(env)),
    )
    expect(Exit.isFailure(exit)).toBe(true)
    expect(String(exit)).toContain('Refusing non-loopback Alpaca endpoint')
    expect(called).toBe(false)
  })

  it('bounds polling deterministically under Effect TestClock (both readiness and timeout)', async () => {
    const successProgram = Effect.gen(function* () {
      let reads = 0
      const fiber = yield* Effect.forkChild(
        pollBounded(
          Effect.sync(() => {
            reads += 1
            return reads >= 4
          }),
          ready => ready,
          5,
          'timed out',
        ),
      )
      yield* TestClock.adjust('100 millis')
      yield* TestClock.adjust('100 millis')
      yield* TestClock.adjust('100 millis')
      yield* Fiber.join(fiber)
      return reads
    }).pipe(Effect.provide(TestClock.layer()))

    expect(await Effect.runPromise(successProgram)).toBe(4)

    const timeoutProgram = Effect.gen(function* () {
      let reads = 0
      const fiber = yield* Effect.forkChild(
        pollBounded(
          Effect.sync(() => {
            reads += 1
            return false
          }),
          ready => ready,
          3,
          'Exposure outcome uncertain: readiness timed out.',
        ),
      )
      yield* TestClock.adjust('100 millis')
      yield* TestClock.adjust('100 millis')
      yield* TestClock.adjust('100 millis')
      const exit = yield* Fiber.await(fiber)
      return { reads, exit }
    }).pipe(Effect.provide(TestClock.layer()))

    const timeoutResult = await Effect.runPromise(timeoutProgram)
    expect(timeoutResult.reads).toBe(4)
    expect(Exit.isFailure(timeoutResult.exit)).toBe(true)
    if (Exit.isFailure(timeoutResult.exit)) {
      expect(String(timeoutResult.exit.cause)).toContain('readiness timed out.')
    }
  })

  it('never retries startexposure on transport failure', async () => {
    let attempts = 0
    const failingTransport = Layer.succeed(AlpacaHttpTransport, {
      send: (_req, operation) => {
        attempts += 1
        return Effect.fail(new AlpacaTransportError({ operation, message: 'connection reset after send' }))
      },
    })
    const env = Layer.mergeAll(makeEndpointLayer('http://127.0.0.1:32323'), failingTransport)
    const exit = await Effect.runPromiseExit(
      generatedCameraOperations
        .putStartExposure({ device_number: 0, Duration: 0.1, Light: true })
        .pipe(Effect.provide(env)),
    )
    expect(Exit.isFailure(exit)).toBe(true)
    expect(attempts).toBe(1)
  })
})
