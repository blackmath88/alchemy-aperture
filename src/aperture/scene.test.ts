import {
  Command,
  Subscription,
  click,
  given,
  role,
  scene,
  expect as sceneExpect,
  selector,
} from 'foldkit/scene'
import { describe, test } from 'vitest'
import { Message, Request, initialModel, snapshotOf, update, view } from './main'

describe('APERTURE V2 Foldkit scene flows', () => {
  test('walks offline user through profile switching, graph inspection, simulation, and synthetic SB-0001 curve', () => {
    scene(
      { update, view },
      given(initialModel),
      sceneExpect(role('button', { name: /Kestrel-30.*Personal/ })).toHaveAttr('aria-pressed', 'true'),
      click(role('button', { name: /Kestrel-30 \/ alternate/ })),
      sceneExpect(role('button', { name: /Kestrel-30 \/ alternate/ })).toHaveAttr(
        'aria-pressed',
        'true',
      ),
      click(role('button', { name: 'Archive2 (Mirror)' })),
      sceneExpect(selector('.graph-inspector')).toContainText('Archive2 (Mirror)'),
      click(role('button', { name: 'Simulate a resource plan' })),
      sceneExpect(selector('.simulation .trace')).toContainText('create storage'),
      click(role('button', { name: 'Inspect synthetic SB-0001 curve' })),
      sceneExpect(selector('.synthetic-analysis')).toContainText('Timing residual:'),
      sceneExpect(selector('.synthetic-analysis')).toContainText('OFFLINE SYNTHETIC PREVIEW'),
    )
  })

  test('drives plan -> apply -> observe through Request commands and renders generated SDK receipt', () => {
    const planSnapshot = snapshotOf({
      mode: 'actual local Alchemy + generated-distilled-sdk',
      status: 'Plan ready; no observation taken',
      engine: 'alchemy',
      adapter: 'generated-distilled-sdk',
      events: [{ kind: 'actual-local-alchemy', detail: 'plan.resource.completed' }],
      resources: [
        { id: 'InstrumentBinding', action: 'create' },
        { id: 'Archive1', action: 'create' },
      ],
    })

    const obsSnapshot = snapshotOf({
      mode: 'actual local Alchemy + generated-distilled-sdk',
      status: 'Observation archived via generated-distilled-sdk',
      engine: 'alchemy',
      adapter: 'generated-distilled-sdk',
      events: [{ kind: 'distilled-sdk-alpaca', detail: 'PUT /api/v1/camera/0/startexposure' }],
      resources: [
        { id: 'InstrumentBinding', action: 'noop' },
        { id: 'Archive1', action: 'noop' },
      ],
      outputs: {
        binding: 'personal/binding.json',
        archives: ['personal/archive'],
        profile: 'personal',
        engine: 'alchemy',
        released: false,
      },
      observation: {
        runId: 'run-v2-sdk-001',
        exposureStart: '2026-12-07T16:20:00.000Z',
        duration: 0.1,
        maxadu: 65535,
        width: 32,
        height: 32,
        archive: 'personal/archive/run-v2-sdk-001.json',
        adapter: 'generated-distilled-sdk',
        engine: 'alchemy',
        archivesWritten: 1,
      },
    })

    scene(
      { update, view },
      given(initialModel),
      click(role('button', { name: /Preview plan/ })),
      Command.resolveAll([
        Request,
        Message.SucceededRequest({ requestId: 1, snapshot: planSnapshot }),
      ]),
      sceneExpect(selector('.resource-plan')).toContainText('InstrumentBinding'),
      sceneExpect(selector('.empty-receipt')).toContainText('An exposure has its own clock.'),
      click(role('button', { name: /Start observation/ })),
      Command.resolveAll([
        Request,
        Message.SucceededRequest({ requestId: 2, snapshot: obsSnapshot }),
      ]),
      sceneExpect(selector('.receipt')).toContainText('run-v2-sdk-001'),
      sceneExpect(selector('.receipt')).toContainText('GENERATED DISTILLED SDK'),
      sceneExpect(selector('.outputs-summary')).toContainText('Outputs (alchemy): 1 archive path(s) bound'),
    )
  })

  test('renders institutional lease controls and live countdown ticks through Subscription.emit', () => {
    const activeLeaseSnapshot = snapshotOf({
      mode: 'actual local Alchemy + generated-distilled-sdk',
      status: 'Institutional lease acquired for 30 seconds; observe before expiry',
      engine: 'alchemy',
      adapter: 'generated-distilled-sdk',
      events: [{ kind: 'local-lease', detail: 'Granted Kestrel-30' }],
      resources: [],
      leaseStatus: {
        state: 'active',
        holder: 'tab-alpha',
        expiresAt: 1700000002000,
        remainingMs: 2000,
        revoked: false,
        coordinator: 'local-file-lease',
      },
    })

    scene(
      { update, view },
      given(initialModel),
      click(role('button', { name: /Institutional bench/ })),
      sceneExpect(role('button', { name: 'Acquire lease (30s)' })).toExist(),
      click(role('button', { name: 'Acquire lease (30s)' })),
      Command.resolveAll([
        Request,
        Message.SucceededRequest({ requestId: 1, snapshot: activeLeaseSnapshot }),
      ]),
      sceneExpect(selector('.lease-countdown')).toContainText('2s remaining'),
      Subscription.emit(Message.TickedLeaseClock()),
      sceneExpect(selector('.lease-countdown')).toContainText('1s remaining'),
      Subscription.emit(Message.TickedLeaseClock()),
      sceneExpect(selector('.lease-countdown')).toContainText('Lease expired'),
    )
  })
})
