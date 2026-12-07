import { Effect, Option, Schema } from 'effect'
import { Command, given, message, model, story } from 'foldkit/story'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { Message, Request, WireResponse, initialModel, snapshotOf, update } from './main'

const snapshot = snapshotOf({ mode: 'actual local Alchemy', status: 'planned', events: [], resources: [{ id: 'archive', action: 'create' }] })

describe('APERTURE request lifecycle', () => {
  test('institutional profile exposes lease actions and preserves denial as failure', () => {
    const selected = update(initialModel, Message.SelectedProfile({ profile: 'institution' }))
    expect(selected.model.profile).toBe('institution')
    const acquire = update(selected.model, Message.ClickedAction({ action: 'acquire' }))
    expect(acquire.commands).toHaveLength(1)
    const rejected = update(acquire.model, Message.FailedRequest({ requestId: 1, detail: 'lease-held' }))
    expect(rejected.model.phase).toBe('failed')
    expect(update(rejected.model, Message.ClickedAction({ action: 'revoke' })).commands).toHaveLength(1)
  })
  test('profile edits discard the previous apparatus receipt', () => {
    story(update, given({ ...initialModel, maybeSnapshot: Option.some(snapshot) }),
      message(Message.SelectedProfile({ profile: 'personal-backup' })),
      Command.expectNone(),
      model(current => {
        expect(current.profile).toBe('personal-backup')
        expect(Option.isNone(current.maybeSnapshot)).toBe(true)
      }),
    )
  })

  test('an outstanding request prevents duplicate exposure commands and profile changes', () => {
    const started = update(initialModel, Message.ClickedAction({ action: 'observe' }))
    expect(started.commands).toHaveLength(1)
    const repeated = update(started.model, Message.ClickedAction({ action: 'observe' }))
    expect(repeated.commands).toBeUndefined()
    expect(update(started.model, Message.SelectedProfile({ profile: 'blocked' })).model.profile).toBe('personal')
  })

  test('stale responses cannot replace a newer request, and failures remain visible', () => {
    const started = update(initialModel, Message.ClickedAction({ action: 'plan' }))
    const stale = update(started.model, Message.SucceededRequest({ requestId: 0, snapshot }))
    expect(stale.model.phase).toBe('working')
    const failed = update(stale.model, Message.FailedRequest({ requestId: 1, detail: 'V filter required.' }))
    expect(failed.model.phase).toBe('failed')
    expect(Option.getOrUndefined(failed.model.maybeFailure)).toBe('V filter required.')
  })

  test('server refusal is not presented as successful execution', () => {
    const refusal = snapshotOf({ mode: 'actual local Alchemy', status: 'blocked', resources: [], events: [], error: 'No V filter.' })
    const result = update(initialModel, Message.SucceededRequest({ requestId: 0, snapshot: refusal }))
    expect(result.model.phase).toBe('failed')
    expect(Option.getOrUndefined(result.model.maybeFailure)).toBe('No V filter.')
  })

  test('malformed service data cannot become a receipt', async () => {
    const result = await Effect.runPromise(Effect.exit(Schema.decodeUnknownEffect(WireResponse)({
      mode: 'local', status: 'captured', events: [], resources: [], observation: { runId: 'invalid' },
    })))
    expect(result._tag).toBe('Failure')
  })
})

describe('APERTURE backend boundary', () => {
  afterEach(() => vi.unstubAllGlobals())

  test.each([
    'https://lab.example/playgrounds/aperture/',
    'http://127.0.0.1:4320/playgrounds/aperture/',
  ])('keeps the static exhibit offline at %s', async url => {
    const fetch = vi.fn()
    const getItem = vi.fn()
    vi.stubGlobal('location', new URL(url))
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('sessionStorage', { getItem })

    const result = await Effect.runPromise(Request({ requestId: 1, action: 'observe', profile: 'institution' }).effect)

    expect(result).toEqual(Message.FailedRequest({
      requestId: 1,
      detail: 'This is the static APERTURE exhibit. Open the local workbench to use the simulator.',
    }))
    expect(getItem).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  test('uses the same-origin API from the standalone workbench', async () => {
    const fetch = vi.fn(async () => Response.json({ mode: 'local', status: 'Ready', events: [], resources: [] }))
    vi.stubGlobal('location', new URL('http://127.0.0.1:4320/'))
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('sessionStorage', { getItem: () => 'fixture-holder' })

    const result = await Effect.runPromise(Request({ requestId: 1, action: 'state', profile: 'personal' }).effect)

    expect(result._tag).toBe('SucceededRequest')
    expect(fetch).toHaveBeenCalledWith('/api/aperture/state', { signal: expect.any(AbortSignal) })
  })
})
