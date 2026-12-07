import { Effect, Option, Schema } from 'effect'
import { Command, type Runtime, type Update } from 'foldkit'
import { modifyFields } from 'foldkit/struct'
import { Message } from './message'
import {
  Action,
  EngineMode,
  type Model,
  Profile,
  RequestPhase,
  SdkAdapter,
  WireResponse,
  initialModel,
  snapshotOf,
} from './model'

const isLocalWorkbenchLocation = (loc: {
  readonly protocol: string
  readonly hostname: string
  readonly pathname: string
}): boolean =>
  loc.protocol === 'http:' &&
  (loc.hostname === '127.0.0.1' || loc.hostname === 'localhost') &&
  (loc.pathname === '/' || loc.pathname === '/index.html')

// COMMAND
export const Request = Command.define('Request', {
  args: {
    requestId: Schema.Number,
    action: Action,
    profile: Profile,
    engine: EngineMode,
    adapter: SdkAdapter,
  },
  messages: [Message.SucceededRequest, Message.FailedRequest],
  execute: args =>
    Effect.gen(function* () {
      if (!isLocalWorkbenchLocation(location)) {
        return yield* Effect.fail(
          new Error(
            'This is the static APERTURE exhibit. Open the local workbench to use the simulator.',
          ),
        )
      }
      const holder = yield* Effect.sync(() => {
        const existing = sessionStorage.getItem('aperture-holder')
        if (existing) {
          return existing
        }
        const created = crypto.randomUUID()
        sessionStorage.setItem('aperture-holder', created)
        return created
      })
      const token = yield* Effect.sync(() => sessionStorage.getItem('aperture-lease') ?? '')
      const response = yield* Effect.tryPromise({
        try: signal =>
          fetch(
            args.action === 'state' ? '/api/aperture/state' : '/api/aperture/action',
            args.action === 'state'
              ? { signal }
              : {
                  signal,
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    action: args.action,
                    profile: args.profile,
                    engine: args.engine,
                    adapter: args.adapter,
                    holder,
                    token,
                  }),
                },
          ),
        catch: () =>
          new Error('Local research service is unavailable. Start the APERTURE backend and refresh.'),
      })
      const body = yield* Effect.tryPromise({
        try: () => response.json(),
        catch: () => new Error('The local service returned an unreadable response.'),
      })
      const wire = yield* Schema.decodeUnknownEffect(WireResponse)(body)
      yield* Effect.sync(() => {
        if (wire.lease) {
          sessionStorage.setItem('aperture-lease', wire.lease.token)
        }
        if (response.ok && args.action === 'revoke') {
          sessionStorage.removeItem('aperture-lease')
        }
      })
      if (!response.ok && wire.error === undefined) {
        return yield* Effect.fail(
          new Error(`The local service refused this request (HTTP ${response.status}).`),
        )
      }
      return Message.SucceededRequest({
        requestId: args.requestId,
        snapshot: snapshotOf(wire),
      })
    }).pipe(
      Effect.timeout('90 seconds'),
      Effect.catch(error =>
        Effect.succeed(
          Message.FailedRequest({
            requestId: args.requestId,
            detail:
              error instanceof Error
                ? error.message
                : 'The request failed. No successful result was recorded.',
          }),
        ),
      ),
    ),
})

// INIT
export const init: Runtime.ApplicationInit<Model, Message> = () => ({ model: initialModel })

// UPDATE
export const update = (model: Model, message: Message) =>
  Message.match<Update.Return<Model, Message>>(message, {
    SelectedViewMode: ({ viewMode }) => ({
      model: modifyFields(model, {
        viewMode: () => viewMode,
      }),
    }),

    SelectedProfile: ({ profile }) =>
      RequestPhase.guards.Working(model.phase)
        ? { model }
        : {
            model: modifyFields(model, {
              profile: () => profile,
              maybeSnapshot: () => Option.none(),
              maybeFailure: () => Option.none(),
              phase: () => RequestPhase.Idle(),
              leaseRemainingSeconds: () => 0,
            }),
          },

    SelectedEngine: ({ engine }) =>
      RequestPhase.guards.Working(model.phase)
        ? { model }
        : {
            model: modifyFields(model, {
              engine: () => engine,
            }),
          },

    SelectedAdapter: ({ adapter }) =>
      RequestPhase.guards.Working(model.phase)
        ? { model }
        : {
            model: modifyFields(model, {
              adapter: () => adapter,
            }),
          },

    SelectedGraphNode: ({ node }) => ({
      model: modifyFields(model, {
        maybeSelectedNode: () => Option.some(node),
      }),
    }),

    ClickedAction: ({ action }) => {
      if (RequestPhase.guards.Working(model.phase)) {
        return { model }
      }
      const requestId = model.requestId + 1
      return {
        model: modifyFields(model, {
          requestId: () => requestId,
          phase: () => RequestPhase.Working({ action }),
          maybeFailure: () => Option.none(),
        }),
        commands: [
          Request({
            requestId,
            action,
            profile: model.profile,
            engine: model.engine,
            adapter: model.adapter,
          }),
        ],
      }
    },

    SucceededRequest: ({ requestId, snapshot }) => {
      if (requestId !== model.requestId) {
        return { model }
      }
      const nextLeaseSeconds = Option.match(snapshot.maybeLeaseStatus, {
        onNone: () => 0,
        onSome: lease =>
          lease.state === 'active' ? Math.max(0, Math.ceil(lease.remainingMs / 1000)) : 0,
      })
      return {
        model: modifyFields(model, {
          phase: () =>
            Option.match(snapshot.maybeError, {
              onNone: () => RequestPhase.Idle(),
              onSome: detail => RequestPhase.Failed({ detail }),
            }),
          maybeSnapshot: () => Option.some(snapshot),
          maybeFailure: () => snapshot.maybeError,
          leaseRemainingSeconds: () => nextLeaseSeconds,
        }),
      }
    },

    FailedRequest: ({ requestId, detail }) =>
      requestId !== model.requestId
        ? { model }
        : {
            model: modifyFields(model, {
              phase: () => RequestPhase.Failed({ detail }),
              maybeFailure: () => Option.some(detail),
            }),
          },

    TickedLeaseClock: () => {
      const nextSeconds = Math.max(0, model.leaseRemainingSeconds - 1)
      return {
        model: modifyFields(model, {
          leaseRemainingSeconds: () => nextSeconds,
          maybeSnapshot: current =>
            nextSeconds > 0
              ? current
              : Option.map(current, snapshot => ({
                  ...snapshot,
                  maybeLeaseStatus: Option.map(snapshot.maybeLeaseStatus, lease =>
                    lease.state === 'active'
                      ? { ...lease, state: 'expired', remainingMs: 0 }
                      : lease,
                  ),
                })),
        }),
      }
    },

    ClickedSimulation: () => ({
      model: modifyFields(model, { simulationReady: ready => !ready }),
    }),

    ClickedSyntheticPreview: () => ({
      model: modifyFields(model, { syntheticPreviewOpen: open => !open }),
    }),
  })
