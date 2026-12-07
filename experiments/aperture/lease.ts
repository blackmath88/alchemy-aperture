import { Clock, Effect, Schema } from 'effect'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { LabError, io } from './model.ts'

export const Claim = Schema.Struct({ holder: Schema.String, token: Schema.String })
export type Claim = typeof Claim.Type

const Lease = Schema.Struct({
  holder: Schema.String,
  token: Schema.String,
  expiresAt: Schema.Number,
  revoked: Schema.Boolean,
})
type Lease = typeof Lease.Type

export interface LeaseStatusSummary {
  readonly state: 'vacant' | 'active' | 'expired' | 'revoked'
  readonly holder: string | null
  readonly expiresAt: number | null
  readonly remainingMs: number
  readonly revoked: boolean
  readonly coordinator: 'local-file-lease'
}

// NOTE: This is an Effect/file-backed local coordinator, not Alchemy Domain or an identity provider.
export const makeLeaseStore = (
  directory: string,
  nowEffect: Effect.Effect<number> | (() => number) = Clock.currentTimeMillis,
) => {
  const currentTime = Effect.isEffect(nowEffect) ? nowEffect : Effect.sync(nowEffect)
  const lockPath = path.join(directory, 'instrument.lock')
  const statePath = path.join(directory, 'lease.json')

  const receipt = (operation: string, holder: string, outcome: string, reason: string) =>
    Effect.gen(function* () {
      const at = yield* currentTime
      return yield* io(async () => {
        await fs.mkdir(path.join(directory, 'receipts'), { recursive: true })
        const value = {
          instrument: 'Kestrel-30',
          operation,
          holder,
          outcome,
          reason,
          at,
          evidence: 'actual local Effect lease coordinator',
        }
        await fs.writeFile(
          path.join(directory, 'receipts', `${randomUUID()}.json`),
          JSON.stringify(value),
          { flag: 'wx' },
        )
        return value
      })
    })

  const lock = async (remaining = 200): Promise<void> => {
    await fs.mkdir(directory, { recursive: true })
    try {
      await fs.mkdir(lockPath)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || remaining === 0) {
        throw error
      }
      await new Promise(resolve => setTimeout(resolve, 5))
      return lock(remaining - 1)
    }
  }

  const locked = <A, E>(effect: Effect.Effect<A, E>) =>
    Effect.acquireUseRelease(
      io(() => lock()),
      () => effect,
      () => io(() => fs.rmdir(lockPath)).pipe(Effect.orDie),
    )

  const read = io(async () => {
    try {
      return Schema.decodeUnknownSync(Lease)(JSON.parse(await fs.readFile(statePath, 'utf8')))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return undefined
      }
      throw error
    }
  })

  const write = (lease: Lease) =>
    io(async () => {
      await fs.writeFile(statePath + '.tmp', JSON.stringify(lease), { mode: 0o600 })
      await fs.rename(statePath + '.tmp', statePath)
    })

  const deny = (operation: string, holder: string, reason: string) =>
    receipt(operation, holder, 'denied', reason).pipe(
      Effect.andThen(Effect.fail(new LabError({ message: reason }))),
    )

  const rejectionReason = (lease: Lease | undefined, nowMs: number, claim?: Claim) =>
    !lease
      ? 'lease-missing'
      : !claim || claim.holder !== lease.holder || claim.token !== lease.token
        ? 'lease-wrong-holder'
        : lease.revoked
          ? 'lease-revoked'
          : lease.expiresAt <= nowMs
            ? 'lease-expired'
            : undefined

  const acquire = (holder: string, ttlMs = 30000) =>
    locked(
      Effect.gen(function* () {
        const nowMs = yield* currentTime
        if (
          !holder ||
          holder.length > 100 ||
          !Number.isFinite(ttlMs) ||
          ttlMs < 1 ||
          ttlMs > 60000
        ) {
          return yield* deny('acquire', holder, 'invalid-lease-request')
        }
        const current = yield* read
        if (current && !current.revoked && current.expiresAt > nowMs) {
          return yield* deny('acquire', holder, 'lease-held')
        }
        const lease: Lease = {
          holder,
          token: randomUUID(),
          expiresAt: nowMs + ttlMs,
          revoked: false,
        }
        yield* write(lease)
        yield* receipt('acquire', holder, 'accepted', 'lease-granted')
        return lease
      }),
    )

  const revoke = (claim: Claim) =>
    locked(
      Effect.gen(function* () {
        const nowMs = yield* currentTime
        const current = yield* read
        const rejected = rejectionReason(current, nowMs, claim)
        if (rejected || !current) {
          return yield* deny('revoke', claim.holder, rejected ?? 'lease-missing')
        }
        yield* write({ ...current, revoked: true })
        return yield* receipt('revoke', claim.holder, 'accepted', 'lease-revoked')
      }),
    )

  const execute = <A>(
    institutional: boolean,
    claim: Claim | undefined,
    effect: Effect.Effect<A, LabError>,
    operation = 'expose',
  ) =>
    locked(
      Effect.gen(function* () {
        const nowMs = yield* currentTime
        const current = yield* read
        const rejected = institutional
          ? rejectionReason(current, nowMs, claim)
          : current && !current.revoked && current.expiresAt > nowMs
            ? 'instrument-reserved-for-institution'
            : undefined
        if (rejected) {
          return yield* deny(operation, claim?.holder ?? 'personal', rejected)
        }
        yield* receipt(operation, claim?.holder ?? 'personal', 'authorized', 'execution-boundary-checked')
        return yield* effect.pipe(
          Effect.tap(() =>
            receipt(
              operation,
              claim?.holder ?? 'personal',
              'completed',
              operation === 'expose' ? 'exposure-request-returned' : 'preflight-accepted',
            ),
          ),
          Effect.tapError(error =>
            receipt(operation, claim?.holder ?? 'personal', 'failed', error.message),
          ),
        )
      }),
    )

  // Non-sensitive status readout (never exposes the capability token).
  const status = (): Effect.Effect<LeaseStatusSummary, LabError> =>
    Effect.gen(function* () {
      const nowMs = yield* currentTime
      const current = yield* read
      if (!current) {
        return {
          state: 'vacant',
          holder: null,
          expiresAt: null,
          remainingMs: 0,
          revoked: false,
          coordinator: 'local-file-lease',
        }
      }
      const remainingMs = Math.max(0, current.expiresAt - nowMs)
      const state = current.revoked ? 'revoked' : remainingMs > 0 ? 'active' : 'expired'
      return {
        state,
        holder: current.holder,
        expiresAt: current.expiresAt,
        remainingMs,
        revoked: current.revoked,
        coordinator: 'local-file-lease',
      }
    })

  return { acquire, revoke, execute, deny, status }
}

export const leases = makeLeaseStore(path.resolve('.aperture-runtime/leases/Kestrel-30'))
