import { Protocol } from '@distilled.cloud/core/api'
import { getAnn } from '@distilled.cloud/core/annotations'
import { httpSymbol } from '@distilled.cloud/core/trait'
import * as Context from 'effect/Context'
import * as Effect from 'effect/Effect'
import * as Layer from 'effect/Layer'

export type AlpacaOpError = { _tag: 'AlpacaError', number: number, message: string }
export const Fixture = Context.Service<(request: Request) => Promise<Response>>('AlpacaFixture')
export type AlpacaOpContext = typeof Fixture.Identifier

// This handwritten fixture protocol supports only the probed operation.
export const AlpacaProtocol = Layer.succeed(Protocol, {
  call: (operation, input) => Effect.gen(function* () {
    const transport = yield* Fixture
    const { method, uri } = getAnn(operation.inputAst, httpSymbol)
    const { device_number, ...fields } = input
    const path = uri.replace('{device_number}', encodeURIComponent(device_number))
    const request = new Request('https://fixture.invalid/api/v1' + path, {
      method, body: new URLSearchParams(Object.entries(fields).map(([k, v]) => [k, String(v)]))
    })
    const response = yield* Effect.promise(() => transport(request))
    const body = yield* Effect.promise(() => response.json())
    if (body.ErrorNumber !== 0) {
      return yield* Effect.fail({ _tag: 'AlpacaError', number: body.ErrorNumber, message: body.ErrorMessage })
    }
    return body
  })
})
