import { Effect, Option, Schema } from 'effect'
import { Command, given, message, model, story } from 'foldkit/story'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  Message,
  Request,
  RequestPhase,
  ViewMode,
  WireResponse,
  apparatusStateOf,
  initialModel,
  snapshotOf,
  update,
} from './main'

const plannedSnapshot = snapshotOf({
  mode: 'actual local Alchemy + generated-distilled-sdk',
  status: 'Plan ready; no observation taken',
  engine: 'alchemy',
  adapter: 'generated-distilled-sdk',
  events: [{ kind: 'actual-local-alchemy', detail: 'planned' }],
  resources: [
    { id: 'InstrumentBinding', action: 'create' },
    { id: 'Archive1', action: 'create' },
  ],
})

const leasedSnapshot = snapshotOf({
  mode: 'actual local Alchemy + generated-distilled-sdk',
  status: 'Institutional lease acquired for 30 seconds; observe before expiry',
  engine: 'alchemy',
  adapter: 'generated-distilled-sdk',
  events: [{ kind: 'local-lease', detail: 'Granted Kestrel-30' }],
  resources: [],
  leaseStatus: {
    state: 'active',
    holder: 'tab-1',
    expiresAt: 1700000030000,
    remainingMs: 3000,
    revoked: false,
    coordinator: 'local-file-lease',
  },
})

describe('APERTURE request lifecycle', () => {
  test('institutional profile exposes lease actions, counts down ticks, and preserves denial as failure', () => {
    const selected = update(initialModel, Message.SelectedProfile({ profile: 'institution' }))
    expect(selected.model.profile).toBe('institution')
    const acquire = update(selected.model, Message.ClickedAction({ action: 'acquire' }))
    expect(acquire.commands).toHaveLength(1)

    const granted = update(
      acquire.model,
      Message.SucceededRequest({ requestId: 1, snapshot: leasedSnapshot }),
    )
    expect(granted.model.leaseRemainingSeconds).toBe(3)
    expect(apparatusStateOf(granted.model).nodes.lease.tone).toBe('active')

    const tick1 = update(granted.model, Message.TickedLeaseClock())
    expect(tick1.model.leaseRemainingSeconds).toBe(2)
    const tick2 = update(tick1.model, Message.TickedLeaseClock())
    const tick3 = update(tick2.model, Message.TickedLeaseClock())
    expect(tick3.model.leaseRemainingSeconds).toBe(0)
    expect(apparatusStateOf(tick3.model).nodes.lease.statusLabel).toBe('EXPIRED')

    const rejected = update(
      acquire.model,
      Message.FailedRequest({ requestId: 1, detail: 'lease-held' }),
    )
    expect(RequestPhase.guards.Failed(rejected.model.phase)).toBe(true)
    expect(update(rejected.model, Message.ClickedAction({ action: 'revoke' })).commands).toHaveLength(1)
  })

  test('view mode defaults to ObservingWorkspace and toggles cleanly without discarding state', () => {
    expect(ViewMode.guards.ObservingWorkspace(initialModel.viewMode)).toBe(true)
    story(
      update,
      given({
        ...initialModel,
        profile: 'institution',
        maybeSnapshot: Option.some(leasedSnapshot),
        leaseRemainingSeconds: 12,
      }),
      message(Message.SelectedViewMode({ viewMode: ViewMode.InfrastructureResearch() })),
      Command.expectNone(),
      model(current => {
        expect(ViewMode.guards.InfrastructureResearch(current.viewMode)).toBe(true)
        expect(current.profile).toBe('institution')
        expect(current.leaseRemainingSeconds).toBe(12)
        expect(Option.isSome(current.maybeSnapshot)).toBe(true)
      }),
      message(Message.SelectedViewMode({ viewMode: ViewMode.ObservingWorkspace() })),
      Command.expectNone(),
      model(current => {
        expect(ViewMode.guards.ObservingWorkspace(current.viewMode)).toBe(true)
        expect(current.leaseRemainingSeconds).toBe(12)
      }),
    )
  })

  test('profile edits discard the previous apparatus receipt and update graph projection', () => {
    story(
      update,
      given({ ...initialModel, maybeSnapshot: Option.some(plannedSnapshot) }),
      message(Message.SelectedProfile({ profile: 'personal-backup' })),
      Command.expectNone(),
      model(current => {
        expect(current.profile).toBe('personal-backup')
        expect(Option.isNone(current.maybeSnapshot)).toBe(true)
        expect(apparatusStateOf(current).hasMirror).toBe(true)
      }),
    )
  })

  test('engine and adapter selections update pure model and apparatus state without commands', () => {
    story(
      update,
      given(initialModel),
      message(Message.SelectedEngine({ engine: 'manual-effect' })),
      Command.expectNone(),
      message(Message.SelectedAdapter({ adapter: 'handwritten-alpaca' })),
      Command.expectNone(),
      model(current => {
        expect(current.engine).toBe('manual-effect')
        expect(current.adapter).toBe('handwritten-alpaca')
        const projected = apparatusStateOf(current)
        expect(projected.engine).toBe('manual-effect')
        expect(projected.nodes.camera.subtitle).toBe('Handwritten Alpaca Fallback')
      }),
    )
  })

  test('an outstanding request prevents duplicate exposure commands and profile/engine changes', () => {
    const started = update(initialModel, Message.ClickedAction({ action: 'observe' }))
    expect(started.commands).toHaveLength(1)
    expect(RequestPhase.guards.Working(started.model.phase)).toBe(true)
    const repeated = update(started.model, Message.ClickedAction({ action: 'observe' }))
    expect(repeated.commands).toBeUndefined()
    expect(update(started.model, Message.SelectedProfile({ profile: 'blocked' })).model.profile).toBe(
      'personal',
    )
    expect(
      update(started.model, Message.SelectedEngine({ engine: 'manual-effect' })).model.engine,
    ).toBe('alchemy')
  })

  test('stale responses cannot replace a newer request, and failures remain visible', () => {
    const started = update(initialModel, Message.ClickedAction({ action: 'plan' }))
    const stale = update(
      started.model,
      Message.SucceededRequest({ requestId: 0, snapshot: plannedSnapshot }),
    )
    expect(RequestPhase.guards.Working(stale.model.phase)).toBe(true)
    const failed = update(
      stale.model,
      Message.FailedRequest({ requestId: 1, detail: 'V filter required.' }),
    )
    expect(RequestPhase.guards.Failed(failed.model.phase)).toBe(true)
    expect(Option.getOrUndefined(failed.model.maybeFailure)).toBe('V filter required.')
  })

  test('server refusal is not presented as successful execution', () => {
    const refusal = snapshotOf({
      mode: 'actual local Alchemy',
      status: 'blocked',
      resources: [],
      events: [],
      error: 'No V filter.',
    })
    const result = update(initialModel, Message.SucceededRequest({ requestId: 0, snapshot: refusal }))
    expect(RequestPhase.guards.Failed(result.model.phase)).toBe(true)
    expect(Option.getOrUndefined(result.model.maybeFailure)).toBe('No V filter.')
  })

  test('drift and release states project accurately to the SVG apparatus graph', () => {
    const drifted = snapshotOf({
      mode: 'actual local Alchemy',
      status: 'Drift detected',
      events: [],
      resources: [{ id: 'InstrumentBinding', action: 'update' }],
      driftDetected: true,
    })
    const driftedModel = update(
      initialModel,
      Message.SucceededRequest({ requestId: 0, snapshot: drifted }),
    ).model
    expect(apparatusStateOf(driftedModel).nodes.binding.tone).toBe('drifted')

    const released = snapshotOf({
      mode: 'actual local Alchemy',
      status: 'Released',
      events: [],
      resources: [{ id: 'InstrumentBinding', action: 'delete' }],
      outputs: {
        binding: '',
        archives: ['personal/archive'],
        profile: 'personal',
        engine: 'alchemy',
        released: true,
      },
      retainedArchives: ['archive/run-1.json'],
    })
    const releasedModel = update(
      initialModel,
      Message.SucceededRequest({ requestId: 0, snapshot: released }),
    ).model
    const releasedGraph = apparatusStateOf(releasedModel)
    expect(releasedGraph.nodes.binding.tone).toBe('released')
    expect(releasedGraph.nodes.archive1.statusLabel).toBe('RETAINED (1)')
  })

  test('malformed service data cannot become a receipt', async () => {
    const result = await Effect.runPromise(
      Effect.exit(
        Schema.decodeUnknownEffect(WireResponse)({
          mode: 'local',
          status: 'captured',
          events: [],
          resources: [],
          observation: { runId: 'invalid' },
        }),
      ),
    )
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

    const result = await Effect.runPromise(
      Request({
        requestId: 1,
        action: 'observe',
        profile: 'institution',
        engine: 'alchemy',
        adapter: 'generated-distilled-sdk',
      }).effect,
    )

    expect(result).toEqual(
      Message.FailedRequest({
        requestId: 1,
        detail: 'This is the static APERTURE exhibit. Open the local workbench to use the simulator.',
      }),
    )
    expect(getItem).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
  })

  test.each(['http://127.0.0.1:4320/', 'http://127.0.0.1:4420/'])(
    'uses the same-origin API from the standalone workbench at %s',
    async url => {
      const fetch = vi.fn(async () =>
        Response.json({ mode: 'local', status: 'Ready', events: [], resources: [] }),
      )
      vi.stubGlobal('location', new URL(url))
      vi.stubGlobal('fetch', fetch)
      vi.stubGlobal('sessionStorage', { getItem: () => 'fixture-holder' })

      const result = await Effect.runPromise(
        Request({
          requestId: 1,
          action: 'state',
          profile: 'personal',
          engine: 'alchemy',
          adapter: 'generated-distilled-sdk',
        }).effect,
      )

      expect(result._tag).toBe('SucceededRequest')
      expect(fetch).toHaveBeenCalledWith('/api/aperture/state', { signal: expect.any(AbortSignal) })
    },
  )
})
