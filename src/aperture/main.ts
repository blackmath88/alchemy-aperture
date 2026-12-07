import { Array, Effect, Option, Schema } from 'effect'
import { Command, Runtime, type Update } from 'foldkit'
import { type Document, type HtmlBuilder } from 'foldkit/html'
import { defineMessageUnion } from 'foldkit/message'
import { modifyFields } from 'foldkit/struct'
import { planOf, seedWorld } from '../domain/workshop'

// MODEL
export const Profile = Schema.Literals(['personal', 'personal-backup', 'blocked', 'institution'])
export type Profile = typeof Profile.Type
export const Action = Schema.Literals(['state', 'plan', 'apply', 'observe', 'reset', 'acquire', 'revoke'])
export type Action = typeof Action.Type
const Observation = Schema.Struct({
  runId: Schema.String, exposureStart: Schema.String, duration: Schema.Number,
  maxadu: Schema.Number, width: Schema.Number, height: Schema.Number, archive: Schema.String,
})
const Analysis = Schema.Struct({
  times: Schema.Array(Schema.Number), magnitudes: Schema.Array(Schema.Number), errors: Schema.Array(Schema.Number),
  residualHours: Schema.Number, sigmaHours: Schema.Number, timeStandard: Schema.String, method: Schema.String,
})
const Event = Schema.Struct({ kind: Schema.String, detail: Schema.String })
const Resource = Schema.Struct({ id: Schema.String, action: Schema.String })
export const WireResponse = Schema.Struct({
  mode: Schema.String, status: Schema.String, events: Schema.Array(Event), resources: Schema.Array(Resource),
  analysis: Schema.optional(Analysis), observation: Schema.optional(Observation), error: Schema.optional(Schema.String),
  lease: Schema.optional(Schema.Struct({ holder: Schema.String, token: Schema.String, expiresAt: Schema.Number })),
})
export const Snapshot = Schema.Struct({
  mode: Schema.String, status: Schema.String, events: Schema.Array(Event), resources: Schema.Array(Resource),
  maybeAnalysis: Schema.Option(Analysis), maybeObservation: Schema.Option(Observation), maybeError: Schema.Option(Schema.String),
})
export type Snapshot = typeof Snapshot.Type
export const snapshotOf = (wire: typeof WireResponse.Type): Snapshot => ({
  mode: wire.mode, status: wire.status, events: wire.events, resources: wire.resources,
  maybeAnalysis: Option.fromUndefinedOr(wire.analysis), maybeObservation: Option.fromUndefinedOr(wire.observation), maybeError: Option.fromUndefinedOr(wire.error),
})
export const Model = Schema.Struct({
  profile: Profile, phase: Schema.Literals(['idle', 'working', 'failed']), requestId: Schema.Number,
  activeAction: Action, maybeSnapshot: Schema.Option(Snapshot), maybeFailure: Schema.Option(Schema.String),
  simulationReady: Schema.Boolean,
})
export type Model = typeof Model.Type
export const initialModel: Model = {
  profile: 'personal', phase: 'idle', requestId: 0, activeAction: 'state',
  maybeSnapshot: Option.none(), maybeFailure: Option.none(), simulationReady: false,
}

// MESSAGE
export const Message = defineMessageUnion({
  SelectedProfile: { profile: Profile },
  ClickedAction: { action: Action },
  SucceededRequest: { requestId: Schema.Number, snapshot: Snapshot },
  FailedRequest: { requestId: Schema.Number, detail: Schema.String },
  ClickedSimulation: {},
})
export type Message = typeof Message.Type

// COMMAND
export const Request = Command.define('Request', {
  args: { requestId: Schema.Number, action: Action, profile: Profile },
  messages: [Message.SucceededRequest, Message.FailedRequest],
  execute: args => Effect.gen(function* () {
    const { origin, pathname } = location
    const localWorkbench = (origin === 'http://127.0.0.1:4320' || origin === 'http://localhost:4320')
      && (pathname === '/' || pathname === '/index.html')
    if (!localWorkbench) {
      return yield* Effect.fail(new Error('This is the static APERTURE exhibit. Open the local workbench to use the simulator.'))
    }
    const holder = yield* Effect.sync(() => {
      const existing = sessionStorage.getItem('aperture-holder')
      if (existing) { return existing }
      const created = crypto.randomUUID()
      sessionStorage.setItem('aperture-holder', created)
      return created
    })
    const token = yield* Effect.sync(() => sessionStorage.getItem('aperture-lease') ?? '')
    const response = yield* Effect.tryPromise({
      try: signal => fetch(args.action === 'state' ? '/api/aperture/state' : '/api/aperture/action',
        args.action === 'state' ? { signal } : {
          signal, method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: args.action, profile: args.profile, holder, token }),
        }),
      catch: () => new Error('Local research service is unavailable. Start the APERTURE backend and refresh.'),
    })
    const body = yield* Effect.tryPromise({ try: () => response.json(), catch: () => new Error('The local service returned an unreadable response.') })
    const wire = yield* Schema.decodeUnknownEffect(WireResponse)(body)
    yield* Effect.sync(() => {
      if (wire.lease) { sessionStorage.setItem('aperture-lease', wire.lease.token) }
      if (response.ok && args.action === 'revoke') { sessionStorage.removeItem('aperture-lease') }
    })
    if (!response.ok && wire.error === undefined) {
      return yield* Effect.fail(new Error(`The local service refused this request (HTTP ${response.status}).`))
    }
    return Message.SucceededRequest({ requestId: args.requestId, snapshot: snapshotOf(wire) })
  }).pipe(
    Effect.timeout('90 seconds'),
    Effect.catch(error => Effect.succeed(Message.FailedRequest({
      requestId: args.requestId,
      detail: error instanceof Error ? error.message : 'The request failed. No successful result was recorded.',
    }))),
  ),
})

// UPDATE
export const update = (model: Model, message: Message) => Message.match<Update.Return<Model, Message>>(message, {
  SelectedProfile: ({ profile }) => model.phase === 'working' ? { model } : { model: modifyFields(model, {
    profile: () => profile, maybeSnapshot: () => Option.none(), maybeFailure: () => Option.none(), phase: () => 'idle',
  }) },
  ClickedAction: ({ action }) => {
    if (model.phase === 'working') { return { model } }
    const requestId = model.requestId + 1
    return {
      model: modifyFields(model, { requestId: () => requestId, phase: () => 'working', activeAction: () => action, maybeFailure: () => Option.none() }),
      commands: [Request({ requestId, action, profile: model.profile })],
    }
  },
  SucceededRequest: ({ requestId, snapshot }) => requestId !== model.requestId ? { model } : { model: modifyFields(model, {
    phase: () => Option.isSome(snapshot.maybeError) ? 'failed' : 'idle', maybeSnapshot: () => Option.some(snapshot), maybeFailure: () => snapshot.maybeError,
  }) },
  FailedRequest: ({ requestId, detail }) => requestId !== model.requestId ? { model } : { model: modifyFields(model, {
    phase: () => 'failed', maybeFailure: () => Option.some(detail),
  }) },
  ClickedSimulation: () => ({ model: modifyFields(model, { simulationReady: ready => !ready }) }),
})
export const init: Runtime.ApplicationInit<Model, Message> = () => ({ model: initialModel })

// VIEW
type H = HtmlBuilder<Message>
const control = (label: string, action: Action, model: Model, h: H, className = '') => h.button([
  h.Type('button'), h.Class(`control ${className}`), h.OnClick(Message.ClickedAction({ action })), h.Disabled(model.phase === 'working'),
], [label])
const profileChoice = (profile: Profile, title: string, subtitle: string, model: Model, h: H) => h.button([
  h.Type('button'), h.Class(`profile ${model.profile === profile ? 'selected' : ''}`),
  h.AriaPressed(model.profile === profile ? 'true' : 'false'), h.OnClick(Message.SelectedProfile({ profile })), h.Disabled(model.phase === 'working'),
], [h.strong([], [title]), h.span([], [subtitle])])
const receipt = (snapshot: Snapshot, h: H) => Option.match(snapshot.maybeObservation, {
  onNone: () => h.div([h.Class('empty-receipt')], [h.span([h.Class('receipt-glyph'), h.AriaHidden(true)], ['◎']), h.p([], ['An exposure has its own clock.']), h.p([h.Class('muted')], ['Prepare the apparatus, then explicitly start an observation. Applying infrastructure never asks the camera to expose.'])]),
  onSome: observation => h.div([h.Class('receipt')], [
    h.p([h.Class('badge device')], ['● LOCAL SIMULATOR / CAPTURE RECEIPT']),
    h.h3([], ['Exposure received']),
    h.dl([], [
      h.dt([], ['Run']), h.dd([], [observation.runId]),
      h.dt([], ['Exposure start (UTC)']), h.dd([], [observation.exposureStart]),
      h.dt([], ['Duration']), h.dd([], [`${observation.duration} s`]),
      h.dt([], ['Image']), h.dd([], [`${observation.width} × ${observation.height} pixels`]),
      h.dt([], ['Maximum ADU']), h.dd([], [String(observation.maxadu)]),
      h.dt([], ['Archive']), h.dd([], [observation.archive]),
    ]),
    h.p([h.Class('science-note')], ['Simulator pixels test acquisition. They are not calibrated stellar photometry and cannot establish an eclipse timing residual or a period change.']),
  ]),
})
const analysisFigure = (analysis: typeof Analysis.Type, h: H) => {
  const samples = analysis.times.flatMap((time, index) => {
    const magnitude = analysis.magnitudes[index]
    const error = analysis.errors[index]
    return magnitude === undefined || error === undefined ? [] : [{ time, magnitude, error }]
  })
  if (Array.isArrayEmpty(samples)) { return h.p([h.Class('muted')], ['No synthetic samples reported.']) }
  const minTime = Math.min(...analysis.times)
  const maxTime = Math.max(...analysis.times)
  const minMagnitude = Math.min(...samples.map(sample => sample.magnitude - sample.error))
  const maxMagnitude = Math.max(...samples.map(sample => sample.magnitude + sample.error))
  const x = (time: number) => String(55 + (time - minTime) / Math.max(maxTime - minTime, 0.001) * 490)
  const y = (magnitude: number) => String(20 + (magnitude - minMagnitude) / Math.max(maxMagnitude - minMagnitude, 0.001) * 150)
  return h.figure([h.Class('science-figure')], [
    h.svg([h.ViewBox('0 0 600 230'), h.Role('img'), h.AriaLabel('Synthetic eclipse light curve. Magnitude increases downward; vertical bars show one-sigma sample uncertainty. This is not derived from simulator pixels.')], [
      h.line([h.X1('55'), h.X2('545'), h.Y1('170'), h.Y2('170'), h.Stroke('#61737b')]),
      h.line([h.X1('55'), h.X2('55'), h.Y1('20'), h.Y2('170'), h.Stroke('#61737b')]),
      h.text([h.X('50'), h.Y('24'), h.TextAnchor('end'), h.Fill('#a2b0b5'), h.FontSize('11')], [minMagnitude.toFixed(2)]),
      h.text([h.X('50'), h.Y('170'), h.TextAnchor('end'), h.Fill('#a2b0b5'), h.FontSize('11')], [maxMagnitude.toFixed(2)]),
      h.text([h.X('55'), h.Y('192'), h.TextAnchor('middle'), h.Fill('#a2b0b5'), h.FontSize('11')], [minTime.toFixed(1)]),
      h.text([h.X('545'), h.Y('192'), h.TextAnchor('middle'), h.Fill('#a2b0b5'), h.FontSize('11')], [maxTime.toFixed(1)]),
      h.text([h.X('300'), h.Y('219'), h.TextAnchor('middle'), h.Fill('#a2b0b5'), h.FontSize('12')], ['t - T0 [h], synthetic']),
      ...samples.map(sample => h.keyed('g')(String(sample.time), [], [
        h.line([h.X1(x(sample.time)), h.X2(x(sample.time)), h.Y1(y(sample.magnitude - sample.error)), h.Y2(y(sample.magnitude + sample.error)), h.Stroke('#8bd4c3'), h.StrokeWidth('1.2')]),
        h.circle([h.Cx(x(sample.time)), h.Cy(y(sample.magnitude)), h.R('2.4'), h.Fill('#e4b66c')]),
      ])),
    ]),
    h.figcaption([], ['● Synthetic magnitude samples · │ 1σ bars · magnitude axis inverted (brighter at top). T0 is the synthetic reference eclipse time.']),
    h.p([h.Class('analysis-result')], [`Timing residual: ${analysis.residualHours.toFixed(4)} ± ${analysis.sigmaHours.toFixed(4)} h (1σ). One eclipse gives a residual, not a period change.`]),
    h.p([h.Class('muted')], [`Time convention: ${analysis.timeStandard}. Method: ${analysis.method}.`]),
    h.details([], [h.summary([], ['Read the synthetic samples']), h.pre([h.Class('trace')], ['t - T0 [h]     magnitude     1σ\n' + samples.map(sample => `${sample.time.toFixed(4)}     ${sample.magnitude.toFixed(4)}     ${sample.error.toFixed(4)}`).join('\n')])]),
  ])
}
export const view = (model: Model, h: H): Document => ({
  title: 'APERTURE — Infrastructure for discovery',
  body: h.main([h.Class('aperture')], [
    h.div([h.Class('page')], [
      h.header([h.Class('masthead')], [
        h.div([h.Class('wordmark')], [h.img([h.Class('mark'), h.Src('./aperture.svg'), h.Alt('')]), ' APERTURE']),
        h.p([h.Class('edition')], ['Infrastructure for discovery']),
      ]),
      h.section([h.Class('intro')], [
        h.p([h.Class('eyebrow')], ['FROM THESIS TO TELESCOPE']),
        h.h1([], ['One question.', h.br([]), h.span([], ['A different apparatus.'])]),
        h.p([h.Class('lede')], ['Keep the observation workflow. Change the composition that prepares its instrument binding and archive. Then inspect what actually happened.']),
        h.div([h.Class('boundary')], [h.span([h.Class('badge concept')], ['◇ SYNTHETIC STUDY']), h.span([], ['SB-0001 · fictional instruments · loopback simulator only'])]),
      ]),
      h.section([h.Class('protocol'), h.AriaLabel('Research protocol')], [
        h.p([h.Class('section-number')], ['01 / THE QUESTION']),
        h.h2([], ['What must exist before an observation can run?']),
        h.div([h.Class('requirements')], [
          h.div([], [h.small([], ['INSTRUMENT']), h.strong([], ['Camera + mount']), h.span([], ['Existing simulator; never provisioned hardware'])]),
          h.div([], [h.small([], ['CAPABILITY']), h.strong([], ['V filter']), h.span([], ['A mismatch blocks the workflow'])]),
          h.div([], [h.small([], ['EVIDENCE']), h.strong([], ['Local archive']), h.span([], ['Capture metadata and a separate run receipt'])]),
        ]),
      ]),
      h.section([h.Class('workspace'), h.AriaLabel('Personal research workbench')], [
        h.div([h.Class('workbench')], [
          h.p([h.Class('section-number')], ['02 / COMPOSE THE APPARATUS']),
          h.h2([], ['Same workflow. Different resources.']),
          h.p([h.Class('muted')], ['Try the alternate archive profile. Notice which resources change without editing the observation workflow.']),
          h.div([h.Class('profiles'), h.AriaLabel('Composition profiles')], [
            profileChoice('personal', 'Kestrel-30', 'Personal · local archive', model, h),
            profileChoice('personal-backup', 'Kestrel-30 / alternate', 'Same protocol · different archive', model, h),
            profileChoice('blocked', 'Pip-8', 'Missing V filter · must block', model, h),
            profileChoice('institution', 'Institutional bench', 'Two independent clients · one leased simulator', model, h),
          ]),
          model.profile === 'institution' ? h.div([h.Class('lease-controls')], [
            h.p([h.Class('badge device')], ['● WORKING LOCAL INSTITUTIONAL LEASE / EFFECT']),
            h.p([], ['Plan and apply, then acquire a 30-second lease and observe. Open a separate browser window for a second client; its acquisition is denied while this lease is held. Revocation or expiry blocks the next exposure.']),
            control('Acquire lease (30s)', 'acquire', model, h), control('Revoke my lease', 'revoke', model, h),
            h.p([h.Class('muted')], ['Each tab keeps a local holder/token. This is a fictional local capability, not institutional sign-in. Three-instrument scheduling and production identity remain previews.']),
          ]) : h.empty,
          h.div([h.Class('actions')], [control('1  Preview plan', 'plan', model, h), control('2  Apply apparatus', 'apply', model, h), control('3  Start observation', 'observe', model, h, 'primary')]),
          h.p([h.Class('clock-note')], ['PLAN / APPLY prepares resources. OBSERVE starts one simulator exposure.']),
          h.div([h.Class('status'), h.AriaLive('polite'), h.Role('status')], [
            h.span([h.Class('status-glyph'), h.AriaHidden(true)], [model.phase === 'working' ? '◌' : model.phase === 'failed' ? '!' : '○']),
            model.phase === 'working' ? `Running ${model.activeAction}…` : Option.match(model.maybeSnapshot, { onNone: () => 'Ready to inspect a composition.', onSome: snapshot => snapshot.status }),
          ]),
          Option.match(model.maybeFailure, { onNone: () => h.empty, onSome: failure => h.p([h.Class('failure'), h.Role('alert')], [failure]) }),
          h.div([h.Class('resource-plan')], [h.h3([], ['Resource plan']), Option.match(model.maybeSnapshot, {
            onNone: () => h.p([h.Class('muted')], ['No plan has been requested.']),
            onSome: snapshot => Array.match(snapshot.resources, {
              onEmpty: () => h.p([h.Class('muted')], ['No resource changes reported.']),
              onNonEmpty: resources => h.ul([], resources.map(resource => h.keyed('li')(resource.id, [], [h.code([], [resource.id]), h.span([h.Class('resource-action')], [resource.action])]))) }),
          })]),
          h.div([h.Class('secondary-actions')], [control('Refresh receipt', 'state', model, h), control('Clear notebook', 'reset', model, h)]),
        ]),
        h.aside([h.Class('observation'), h.AriaLabel('Observation receipt')], [
          h.p([h.Class('section-number')], ['03 / RUN, THEN OBSERVE']),
          Option.match(model.maybeSnapshot, { onNone: () => receipt({ mode: '', status: '', events: [], resources: [], maybeAnalysis: Option.none(), maybeObservation: Option.none(), maybeError: Option.none() }, h), onSome: snapshot => receipt(snapshot, h) }),
        ]),
      ]),
      h.section([h.Class('evidence-grid')], [
        h.div([h.Class('evidence-panel')], [
          h.p([h.Class('badge engine')], ['▰ ACTUAL LOCAL ALCHEMY / SERVICE RECEIPTS']),
          h.h2([], ['The execution notebook']),
          h.p([h.Class('muted')], ['Events reported by the local service. A browser refresh reads evidence; it does not replay an exposure.']),
          Option.match(model.maybeSnapshot, {
            onNone: () => h.pre([h.Class('trace')], ['Waiting for the first request.']),
            onSome: snapshot => h.pre([h.Class('trace')], [snapshot.events.map(event => `[${event.kind}] ${event.detail}`).join('\n') || 'No events reported.']),
          }),
        ]),
        h.div([h.Class('evidence-panel simulation')], [
          h.p([h.Class('badge fixture')], ['□ BROWSER SIMULATION / COMPARISON']),
          h.h2([], ['What a simulation can show']),
          h.p([h.Class('muted')], ['The original workshop models dependency order. It does not call Alchemy or create resources.']),
          h.button([h.Type('button'), h.Class('control'), h.OnClick(Message.ClickedSimulation())], [model.simulationReady ? 'Reset simulated plan' : 'Simulate a resource plan']),
          h.pre([h.Class('trace')], [model.simulationReady ? planOf(seedWorld, { storage: true, binding: true }).changes.join('\n') : 'No simulated changes.']),
        ]),
      ]),
      Option.match(model.maybeSnapshot, {
        onNone: () => h.empty,
        onSome: snapshot => Option.match(snapshot.maybeAnalysis, {
          onNone: () => h.empty,
          onSome: analysis => h.section([h.Class('synthetic-analysis'), h.AriaLabel('Separate synthetic analysis')], [
            h.p([h.Class('badge fixture')], ['□ SYNTHETIC ANALYSIS / SEPARATE FROM CAMERA PIXELS']),
            h.h2([], ['A timing residual, with its uncertainty']),
            h.p([h.Class('muted')], ['This generated light curve tests an analysis method. The simulator capture above tests acquisition. These are different evidence sources.']),
            analysisFigure(analysis, h),
          ]),
        }),
      }),
      h.section([h.Class('horizon'), h.AriaLabel('Future scales')], [
        h.p([h.Class('section-number')], ['BEYOND THE PERSONAL RIG']),
        h.div([], [h.article([], [h.p([h.Class('badge device')], ['● INSTITUTIONAL / LOCAL LEASE']), h.h3([], ['Two clients. One execution boundary.']), h.p([], ['The institutional bench enforces holder, revocation and expiry before exposure, with durable local receipts. The three-unit pool, native Domain hosting and production authorization remain previews.'])]),
          h.article([], [h.p([h.Class('badge concept')], ['◇ GLOBAL / CONCEPT']), h.h3([], ['A request for observing time.']), h.p([], ['A remote network allocates observations through proposals and scheduling. This is a different adapter and authority model, not a telescope URL swap. No external requests are submitted.'])])]),
      ]),
      h.footer([], [h.p([h.Class('export-warning')], ['SYNTHETIC - not for AAVSO/O-C submission']), h.p([], ['A composition experiment using Effect + Foldkit + Alchemy. No claim of scientific novelty, real sky measurement or automatic physical safety.'])]),
    ]),
  ]),
})
