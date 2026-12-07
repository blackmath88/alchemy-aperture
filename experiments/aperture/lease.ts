import { Effect, Schema } from 'effect'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { LabError, io } from './model.ts'

export const Claim = Schema.Struct({ holder: Schema.String, token: Schema.String })
export type Claim = typeof Claim.Type

const Lease = Schema.Struct({ holder: Schema.String, token: Schema.String, expiresAt: Schema.Number, revoked: Schema.Boolean })
type Lease = typeof Lease.Type

// NOTE: This is an Effect/file-backed local coordinator, not Alchemy Domain or an identity provider.
export const makeLeaseStore = (directory: string, now: () => number = Date.now) => {
  const lockPath = path.join(directory, 'instrument.lock')
  const statePath = path.join(directory, 'lease.json')
  const receipt = (operation: string, holder: string, outcome: string, reason: string) => io(async () => {
    await fs.mkdir(path.join(directory, 'receipts'), { recursive: true })
    const value = { instrument: 'Kestrel-30', operation, holder, outcome, reason, at: now(), evidence: 'actual local Effect lease coordinator' }
    await fs.writeFile(path.join(directory, 'receipts', `${randomUUID()}.json`), JSON.stringify(value), { flag: 'wx' })
    return value
  })
  const lock = async (remaining = 200): Promise<void> => {
    await fs.mkdir(directory, { recursive: true })
    try { await fs.mkdir(lockPath) } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || remaining === 0) { throw error }
      await new Promise(resolve => setTimeout(resolve, 5))
      return lock(remaining - 1)
    }
  }
  const locked = <A, E>(effect: Effect.Effect<A, E>) => Effect.acquireUseRelease(io(() => lock()), () => effect, () => io(() => fs.rmdir(lockPath)).pipe(Effect.orDie))
  const read = io(async () => {
    try { return Schema.decodeUnknownSync(Lease)(JSON.parse(await fs.readFile(statePath, 'utf8'))) }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') { return undefined } throw error }
  })
  const write = (lease: Lease) => io(async () => {
    await fs.writeFile(statePath + '.tmp', JSON.stringify(lease), { mode: 0o600 })
    await fs.rename(statePath + '.tmp', statePath)
  })
  const deny = (operation: string, holder: string, reason: string) => receipt(operation, holder, 'denied', reason).pipe(Effect.andThen(Effect.fail(new LabError({ message: reason }))))
  const reason = (lease: Lease | undefined, claim?: Claim) => !lease ? 'lease-missing'
    : !claim || claim.holder !== lease.holder || claim.token !== lease.token ? 'lease-wrong-holder'
    : lease.revoked ? 'lease-revoked'
    : lease.expiresAt <= now() ? 'lease-expired' : undefined
  const acquire = (holder: string, ttlMs = 30000) => locked(Effect.gen(function* () {
    if (!holder || holder.length > 100 || !Number.isFinite(ttlMs) || ttlMs < 1 || ttlMs > 60000) { return yield* deny('acquire', holder, 'invalid-lease-request') }
    const current = yield* read
    if (current && !current.revoked && current.expiresAt > now()) { return yield* deny('acquire', holder, 'lease-held') }
    const lease = { holder, token: randomUUID(), expiresAt: now() + ttlMs, revoked: false }
    yield* write(lease)
    yield* receipt('acquire', holder, 'accepted', 'lease-granted')
    return lease
  }))
  const revoke = (claim: Claim) => locked(Effect.gen(function* () {
    const current = yield* read
    const rejected = reason(current, claim)
    if (rejected || !current) { return yield* deny('revoke', claim.holder, rejected ?? 'lease-missing') }
    yield* write({ ...current, revoked: true })
    return yield* receipt('revoke', claim.holder, 'accepted', 'lease-revoked')
  }))
  const execute = <A>(institutional: boolean, claim: Claim | undefined, effect: Effect.Effect<A, LabError>, operation = 'expose') => locked(Effect.gen(function* () {
    const current = yield* read
    const rejected = institutional ? reason(current, claim) : current && !current.revoked && current.expiresAt > now() ? 'instrument-reserved-for-institution' : undefined
    if (rejected) { return yield* deny(operation, claim?.holder ?? 'personal', rejected) }
    yield* receipt(operation, claim?.holder ?? 'personal', 'authorized', 'execution-boundary-checked')
    return yield* effect.pipe(
      Effect.tap(() => receipt(operation, claim?.holder ?? 'personal', 'completed', operation === 'expose' ? 'exposure-request-returned' : 'preflight-accepted')),
      Effect.tapError(error => receipt(operation, claim?.holder ?? 'personal', 'failed', error.message)),
    )
  }))
  return { acquire, revoke, execute, deny }
}

export const leases = makeLeaseStore(path.resolve('.aperture-runtime/leases/Kestrel-30'))

