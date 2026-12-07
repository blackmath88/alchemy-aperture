import { describe, it, expect } from 'vitest'
import { Effect } from 'effect'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import * as fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { makeLeaseStore, type Claim } from './lease.ts'
import { cameraLayer } from './alpaca.ts'
import { Binding, Camera } from './model.ts'

const exec = promisify(execFile)
const client = async (directory: string, action: string, holder: string, claim?: Claim, ttl?: number) => {
  const result = await exec(process.execPath, ['experiments/aperture/lease-client.ts', JSON.stringify({ directory, action, holder, claim, ttl })])
  return JSON.parse(result.stdout)
}
describe('institutional local execution lease', () => {
  it('fences two independent processes, wrong holders, revocation, expiry and personal bypass with durable receipts', async () => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'aperture-lease-'))
    try {
      const contenders = await Promise.all(['client-a', 'client-b'].map(holder => client(directory, 'acquire', holder)))
      expect(contenders.filter(result => result.ok)).toHaveLength(1)
      expect(contenders.find(result => !result.ok).error).toContain('lease-held')
      const claim = contenders.find(result => result.ok).value as Claim
      expect((await client(directory, 'expose', 'intruder', { ...claim, holder: 'intruder' })).error).toContain('lease-wrong-holder')
      expect((await client(directory, 'personal', 'personal')).error).toContain('instrument-reserved-for-institution')
      expect((await client(directory, 'expose', claim.holder, claim)).ok).toBe(true)
      expect((await client(directory, 'revoke', claim.holder, claim)).ok).toBe(true)
      expect((await client(directory, 'expose', claim.holder, claim)).error).toContain('lease-revoked')
      const short = (await client(directory, 'acquire', 'client-c', undefined, 1)).value as Claim
      expect((await client(directory, 'expose', short.holder, short)).error).toContain('lease-expired')
      const replacement = (await client(directory, 'acquire', 'client-d')).value as Claim
      expect((await client(directory, 'expose', claim.holder, claim)).error).toContain('lease-wrong-holder')
      expect(replacement.token).not.toBe(claim.token)
      expect(await fs.readFile(path.join(directory, 'exposures'), 'utf8')).toBe('exposed\n')
      const receipts = await Promise.all((await fs.readdir(path.join(directory, 'receipts'))).map(file => fs.readFile(path.join(directory, 'receipts', file), 'utf8')))
      for (const reason of ['lease-held', 'lease-wrong-holder', 'lease-revoked', 'lease-expired', 'instrument-reserved-for-institution']) {
        expect(receipts.some(text => JSON.parse(text).outcome === 'denied' && JSON.parse(text).reason === reason)).toBe(true)
      }
      expect(receipts.join('')).not.toContain(claim.token)
    } finally { await fs.rm(directory, { recursive: true, force: true }) }
  }, 15000)

  it.each(['revoke', 'expire'])('rechecks at the actual Alpaca dispatch after %s during camera setup', async mutation => {
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'aperture-boundary-'))
    let now = 1000
    const store = makeLeaseStore(directory, () => now)
    const claim = await Effect.runPromise(store.acquire('client-a', 100))
    const original = globalThis.fetch
    const operations: Array<string> = []
    globalThis.fetch = async url => {
      const operation = new URL(String(url)).pathname.split('/').at(-1)!
      operations.push(operation)
      if (operation === 'maxadu') {
        if (mutation === 'revoke') { await Effect.runPromise(store.revoke(claim)) } else { now = 1100 }
      }
      return new Response(JSON.stringify({ ErrorNumber: 0, ErrorMessage: '', Value: operation === 'names' ? ['V'] : operation === 'maxadu' ? 65535 : 0 }))
    }
    try {
      const binding = Binding.make({ owner: 'aperture-v1', instrument: 'Kestrel-30', endpoint: 'http://127.0.0.1:32323', camera: 0, telescope: 0, filterwheel: 0, cameraId: 'fixture', telescopeId: 'fixture', filterwheelId: 'fixture' })
      await expect(Effect.runPromise(Effect.gen(function* () { return yield* (yield* Camera).capture }).pipe(
        Effect.provide(cameraLayer(binding, () => {}, effect => store.execute(true, claim, effect))),
      ))).rejects.toThrow(mutation === 'revoke' ? 'lease-revoked' : 'lease-expired')
      expect(operations).not.toContain('startexposure')
    } finally { globalThis.fetch = original; await fs.rm(directory, { recursive: true, force: true }) }
  })
})
