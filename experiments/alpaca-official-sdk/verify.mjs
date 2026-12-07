import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as Effect from 'effect/Effect'
import { generate, sha } from './generate.mjs'
import { Fixture } from './protocol.ts'
import { putCameraDeviceNumberStartexposure } from './generated/alpaca.ts'

const upstream = process.argv[2]
assert.ok(upstream, 'Pass the pinned local Distilled checkout path')
const first = await generate(upstream)
const second = await generate(upstream)
assert.equal(first.code, second.code)
assert.equal(first.code, readFileSync(new URL('./generated/alpaca.ts', import.meta.url), 'utf8'))
assert.equal(first.operations, 264)
assert.equal(sha(first.code), '67b50aec75b8e28c34a8bcd2ce68b07a1d5569ddd38a20294508f98c5347ef06')
const calls = []
for (const number of [0, 1025]) {
  const reply = { ClientTransactionID: 7, ServerTransactionID: 21, ErrorNumber: number,
    ErrorMessage: number ? 'Fixture rejected exposure' : '' }
  const transport = async request => {
    const form = Object.fromEntries(new URLSearchParams(await request.text()))
    assert.equal(request.url, 'https://fixture.invalid/api/v1/camera/2/startexposure')
    assert.equal(request.method, 'PUT')
    assert.match(request.headers.get('content-type'), /^application\/x-www-form-urlencoded\b/)
    assert.deepEqual(form, { ClientID: '3', ClientTransactionID: '7', Duration: '0.125', Light: 'false' })
    calls.push({ path: new URL(request.url).pathname, method: request.method, form, status: 200, number })
    return Response.json(reply, { status: 200 })
  }
  const call = putCameraDeviceNumberStartexposure({
    device_number: 2, ClientID: 3, ClientTransactionID: 7, Duration: 0.125, Light: false
  }).pipe(Effect.provideService(Fixture, transport))
  if (number === 0) assert.deepEqual(await Effect.runPromise(call), reply)
  else assert.deepEqual(await Effect.runPromise(Effect.flip(call)),
    { _tag: 'AlpacaError', number, message: reply.ErrorMessage })
}
assert.equal(calls.length, 2)
console.log(JSON.stringify({ operations: first.operations, generations: 2, sha256: sha(first.code),
  operation: 'putCameraDeviceNumberStartexposure', calls }, null, 2))
