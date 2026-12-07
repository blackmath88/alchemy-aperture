import { Array, Option } from 'effect'
import { type Document, type HtmlBuilder } from 'foldkit/html'
import { planOf, seedWorld } from '../domain/workshop'
import { apparatusGraphView } from './graph'
import { Message } from './message'
import {
  type Action,
  type Analysis,
  type EngineMode,
  type Model,
  type Profile,
  RequestPhase,
  type SdkAdapter,
  type Snapshot,
  computeSyntheticPreview,
} from './model'

// VIEW
type H = HtmlBuilder<Message>

const isWorking = (model: Model): boolean => RequestPhase.guards.Working(model.phase)

const control = (label: string, action: Action, model: Model, h: H, className = '') =>
  h.button(
    [
      h.Type('button'),
      h.Class(`control ${className}`),
      h.OnClick(Message.ClickedAction({ action })),
      h.Disabled(isWorking(model)),
    ],
    [label],
  )

const profileChoice = (
  profile: Profile,
  title: string,
  subtitle: string,
  model: Model,
  h: H,
) =>
  h.button(
    [
      h.Type('button'),
      h.Class(`profile ${model.profile === profile ? 'selected' : ''}`),
      h.AriaPressed(model.profile === profile ? 'true' : 'false'),
      h.OnClick(Message.SelectedProfile({ profile })),
      h.Disabled(isWorking(model)),
    ],
    [h.strong([], [title]), h.span([], [subtitle])],
  )

const engineChoice = (
  engine: EngineMode,
  label: string,
  detail: string,
  model: Model,
  h: H,
) =>
  h.button(
    [
      h.Type('button'),
      h.Class(`toggle-card ${model.engine === engine ? 'selected' : ''}`),
      h.AriaPressed(model.engine === engine ? 'true' : 'false'),
      h.OnClick(Message.SelectedEngine({ engine })),
      h.Disabled(isWorking(model)),
    ],
    [h.strong([], [label]), h.span([], [detail])],
  )

const adapterChoice = (
  adapter: SdkAdapter,
  label: string,
  detail: string,
  model: Model,
  h: H,
) =>
  h.button(
    [
      h.Type('button'),
      h.Class(`toggle-card ${model.adapter === adapter ? 'selected' : ''}`),
      h.AriaPressed(model.adapter === adapter ? 'true' : 'false'),
      h.OnClick(Message.SelectedAdapter({ adapter })),
      h.Disabled(isWorking(model)),
    ],
    [h.strong([], [label]), h.span([], [detail])],
  )

const receipt = (maybeSnapshot: Option.Option<Snapshot>, h: H) => {
  const maybeObservation = Option.flatMap(maybeSnapshot, snapshot => snapshot.maybeObservation)
  const retainedArchives = Option.match(maybeSnapshot, {
    onNone: () => [],
    onSome: snapshot => snapshot.retainedArchives,
  })
  return Option.match(maybeObservation, {
    onNone: () =>
      h.div([h.Class('empty-receipt')], [
        h.span([h.Class('receipt-glyph'), h.AriaHidden(true)], ['◎']),
        h.p([], ['An exposure has its own clock.']),
        h.p([h.Class('muted')], [
          'Prepare the apparatus, then explicitly start an observation. Applying infrastructure never asks the camera to expose.',
        ]),
        Array.match(retainedArchives, {
          onEmpty: () => h.empty,
          onNonEmpty: archives =>
            h.p([h.Class('retained-note')], [
              `Retained on disk: ${archives.length} archived observation file(s) preserved across release/reset.`,
            ]),
        }),
      ]),
    onSome: observation =>
      h.div([h.Class('receipt')], [
        h.div([h.Class('receipt-badges')], [
          h.span([h.Class('badge device')], ['● LOCAL SIMULATOR / CAPTURE RECEIPT']),
          h.span([h.Class('badge engine')], [
            observation.adapter === 'handwritten-alpaca'
              ? 'HANDWRITTEN FALLBACK'
              : 'GENERATED DISTILLED SDK',
          ]),
        ]),
        h.h3([], ['Exposure received']),
        h.dl([], [
          h.dt([], ['Run']),
          h.dd([], [observation.runId]),
          h.dt([], ['Composition engine']),
          h.dd([], [observation.engine === 'manual-effect' ? 'Manual Effect baseline' : 'Native Alchemy']),
          h.dt([], ['Alpaca transport']),
          h.dd([], [
            observation.adapter === 'handwritten-alpaca'
              ? 'handwritten-alpaca (fallback)'
              : 'generated-distilled-sdk (official spec)',
          ]),
          h.dt([], ['Exposure start (UTC)']),
          h.dd([], [observation.exposureStart]),
          h.dt([], ['Duration']),
          h.dd([], [`${observation.duration} s`]),
          h.dt([], ['Image']),
          h.dd([], [`${observation.width} × ${observation.height} pixels`]),
          h.dt([], ['Maximum ADU']),
          h.dd([], [String(observation.maxadu)]),
          h.dt([], ['Archive']),
          h.dd([], [observation.archive]),
        ]),
        h.p([h.Class('science-note')], [
          'Simulator pixels test acquisition and archiving. They are not calibrated stellar photometry and cannot establish an eclipse timing residual or a period change.',
        ]),
      ]),
  })
}

const analysisFigure = (analysis: Analysis, h: H) => {
  const samples = Array.flatMap(analysis.times, (time, index) => {
    const magnitude = analysis.magnitudes[index]
    const error = analysis.errors[index]
    return magnitude === undefined || error === undefined ? [] : [{ time, magnitude, error }]
  })
  return Array.match(samples, {
    onEmpty: () => h.p([h.Class('muted')], ['No synthetic samples reported.']),
    onNonEmpty: nonEmptySamples => {
      const minTime = Math.min(...analysis.times)
      const maxTime = Math.max(...analysis.times)
      const minMagnitude = Math.min(
        ...Array.map(nonEmptySamples, sample => sample.magnitude - sample.error),
      )
      const maxMagnitude = Math.max(
        ...Array.map(nonEmptySamples, sample => sample.magnitude + sample.error),
      )
      const x = (time: number) =>
        String(55 + ((time - minTime) / Math.max(maxTime - minTime, 0.001)) * 490)
      const y = (magnitude: number) =>
        String(20 + ((magnitude - minMagnitude) / Math.max(maxMagnitude - minMagnitude, 0.001)) * 150)

      return h.figure([h.Class('science-figure')], [
        h.svg(
          [
            h.ViewBox('0 0 600 230'),
            h.Role('img'),
            h.AriaLabel(
              'Synthetic eclipse light curve. Magnitude increases downward; vertical bars show one-sigma sample uncertainty. This is not derived from simulator pixels.',
            ),
          ],
          [
            h.line([h.X1('55'), h.X2('545'), h.Y1('170'), h.Y2('170'), h.Stroke('#61737b')]),
            h.line([h.X1('55'), h.X2('55'), h.Y1('20'), h.Y2('170'), h.Stroke('#61737b')]),
            h.text(
              [h.X('50'), h.Y('24'), h.TextAnchor('end'), h.Fill('#a2b0b5'), h.FontSize('11')],
              [minMagnitude.toFixed(2)],
            ),
            h.text(
              [h.X('50'), h.Y('170'), h.TextAnchor('end'), h.Fill('#a2b0b5'), h.FontSize('11')],
              [maxMagnitude.toFixed(2)],
            ),
            h.text(
              [h.X('55'), h.Y('192'), h.TextAnchor('middle'), h.Fill('#a2b0b5'), h.FontSize('11')],
              [minTime.toFixed(1)],
            ),
            h.text(
              [h.X('545'), h.Y('192'), h.TextAnchor('middle'), h.Fill('#a2b0b5'), h.FontSize('11')],
              [maxTime.toFixed(1)],
            ),
            h.text(
              [h.X('300'), h.Y('219'), h.TextAnchor('middle'), h.Fill('#a2b0b5'), h.FontSize('12')],
              ['t - T0 [h], synthetic'],
            ),
            ...Array.map(nonEmptySamples, sample =>
              h.keyed('g')(String(sample.time), [], [
                h.line([
                  h.X1(x(sample.time)),
                  h.X2(x(sample.time)),
                  h.Y1(y(sample.magnitude - sample.error)),
                  h.Y2(y(sample.magnitude + sample.error)),
                  h.Stroke('#8bd4c3'),
                  h.StrokeWidth('1.2'),
                ]),
                h.circle([
                  h.Cx(x(sample.time)),
                  h.Cy(y(sample.magnitude)),
                  h.R('2.4'),
                  h.Fill('#e4b66c'),
                ]),
              ]),
            ),
          ],
        ),
        h.figcaption([], [
          '● Synthetic magnitude samples · │ 1σ bars · magnitude axis inverted (brighter at top). T0 is the synthetic reference eclipse time.',
        ]),
        h.p([h.Class('analysis-result')], [
          `Timing residual: ${analysis.residualHours.toFixed(4)} ± ${analysis.sigmaHours.toFixed(4)} h (1σ). One eclipse gives a residual, not a period change.`,
        ]),
        h.p([h.Class('muted')], [
          `Time convention: ${analysis.timeStandard}. Method: ${analysis.method}.`,
        ]),
        h.details([], [
          h.summary([], ['Read the synthetic samples']),
          h.pre([h.Class('trace')], [
            't - T0 [h]     magnitude     1σ\n' +
              Array.map(
                nonEmptySamples,
                sample =>
                  `${sample.time.toFixed(4)}     ${sample.magnitude.toFixed(4)}     ${sample.error.toFixed(4)}`,
              ).join('\n'),
          ]),
        ]),
      ])
    },
  })
}

const leasePanel = (model: Model, h: H) => {
  const maybeLeaseStatus = Option.flatMap(
    model.maybeSnapshot,
    snapshot => snapshot.maybeLeaseStatus,
  )
  const leaseStatusText =
    model.leaseRemainingSeconds > 0
      ? `Active lease · ${model.leaseRemainingSeconds}s remaining`
      : Option.match(maybeLeaseStatus, {
          onNone: () => 'No active institutional lease reported yet',
          onSome: lease =>
            lease.state === 'active'
              ? `Held by ${lease.holder ?? 'client'}`
              : lease.state === 'revoked'
                ? 'Lease revoked · subsequent exposure denied'
                : lease.state === 'expired'
                  ? 'Lease expired · acquire again before observing'
                  : 'Vacant · ready to acquire',
        })

  return h.div([h.Class('lease-controls')], [
    h.div([h.Class('lease-header')], [
      h.p([h.Class('badge device')], ['● WORKING LOCAL INSTITUTIONAL LEASE / EFFECT']),
      h.span([h.Class('lease-countdown')], [leaseStatusText]),
    ]),
    h.p([], [
      'Plan and apply, then acquire a 30-second lease and observe. Open a separate browser window for a second client; its acquisition is denied while this lease is held. Revocation or expiry blocks the next exposure at the dispatch boundary.',
    ]),
    h.div([h.Class('actions')], [
      control('Acquire lease (30s)', 'acquire', model, h),
      control('Revoke my lease', 'revoke', model, h),
    ]),
    h.p([h.Class('muted')], [
      'Each tab holds a local holder/token in sessionStorage; tokens never appear in receipts. This is a local file-lock coordinator, not native Alchemy Domain hosting or institutional IAM.',
    ]),
  ])
}

const comparisonRows: ReadonlyArray<{
  readonly axis: string
  readonly alchemy: string
  readonly manual: string
  readonly workflowEdits: string
}> = [
  {
    axis: 'Volume (1 → 2 archives)',
    alchemy: 'Plan.make adds Archive2 + updates Outputs.archives',
    manual: 'Imperative write of 3 files without prior plan graph',
    workflowEdits: '0',
  },
  {
    axis: 'Substitution (SDK swap)',
    alchemy: 'Same InstrumentBinding Outputs drive Distilled SDK or handwritten fallback',
    manual: 'Same file binding consumed; no persisted resource lineage',
    workflowEdits: '0',
  },
  {
    axis: 'Capability refusal (Pip-8)',
    alchemy: 'Refused before Plan.make or any state/device side effect',
    manual: 'Refused before file writes or simulator dispatch',
    workflowEdits: '0',
  },
  {
    axis: 'Lifecycle (drift & release)',
    alchemy: 'Detects create/noop/update drift, repairs, releases markers & retains archives',
    manual: 'Overwrites blindly; no persisted diff, drift report, or managed release',
    workflowEdits: '0',
  },
  {
    axis: 'Authority (local lease)',
    alchemy: 'Local file-lock lease gates StartExposure + records token-free receipts',
    manual: 'Same local file-lock boundary; not native Alchemy Domain',
    workflowEdits: '0',
  },
]

const comparisonSection = (model: Model, h: H) => {
  const maybeLiveComparison = Option.flatMap(
    model.maybeSnapshot,
    snapshot => snapshot.maybeComparison,
  )
  return h.section([h.Class('comparison-section'), h.AriaLabel('Native Alchemy vs Manual Effect comparison')], [
    h.div([h.Class('comparison-header')], [
      h.div([], [
        h.p([h.Class('section-number')], ['04 / PAIRED COMPARISON · 5 AXES']),
        h.h2([], ['Native Alchemy vs Manual Effect on the same study']),
      ]),
      h.span([h.Class('badge engine')], ['0 SCIENCEWORKFLOW CHANGES']),
    ]),
    h.p([h.Class('muted')], [
      'Both engines execute the exact same Effect scienceWorkflow against the same SB-0001 protocol and loopback Alpaca transport. Compare persisted lifecycle diffs and Outputs against imperative file preparation.',
    ]),
    Option.match(maybeLiveComparison, {
      onNone: () => h.empty,
      onSome: live =>
        h.div([h.Class('live-comparison-banner')], [
          h.strong([], [`Live comparison (${live.profile}): ${live.workflowChanges} workflow changes`]),
          h.span([], [live.driftDetection]),
          h.span([h.Class('muted')], [live.statePersistence]),
        ]),
    }),
    h.div([h.Class('table-wrap')], [
      h.table([h.Class('comparison-table')], [
        h.thead([], [
          h.tr([], [
            h.th([], ['Paired axis']),
            h.th([], ['Native Alchemy (beta.87)']),
            h.th([], ['Manual Effect baseline']),
            h.th([], ['Workflow edits']),
          ]),
        ]),
        h.tbody([], [
          ...Array.map(comparisonRows, row =>
            h.keyed('tr')(row.axis, [], [
              h.td([], [h.strong([], [row.axis])]),
              h.td([], [row.alchemy]),
              h.td([], [row.manual]),
              h.td([h.Class('num-cell')], [row.workflowEdits]),
            ]),
          ),
        ]),
      ]),
    ]),
  ])
}

export const view = (model: Model, h: H): Document => {
  const maybeLiveAnalysis = Option.flatMap(model.maybeSnapshot, snapshot => snapshot.maybeAnalysis)
  const maybeShownAnalysis: Option.Option<{
    readonly analysis: Analysis
    readonly isLive: boolean
  }> = Option.match(maybeLiveAnalysis, {
    onSome: analysis => Option.some({ analysis, isLive: true }),
    onNone: () =>
      model.syntheticPreviewOpen
        ? Option.some({ analysis: computeSyntheticPreview(), isLive: false })
        : Option.none(),
  })

  return {
    title: 'APERTURE — Infrastructure for discovery',
    body: h.main([h.Class('aperture')], [
      h.div([h.Class('page')], [
        h.header([h.Class('masthead')], [
          h.div([h.Class('wordmark')], [
            h.img([h.Class('mark'), h.Src('./aperture.svg'), h.Alt('')]),
            ' APERTURE',
          ]),
          h.p([h.Class('edition')], ['Infrastructure for discovery · V2']),
        ]),
        h.section([h.Class('intro')], [
          h.p([h.Class('eyebrow')], ['FROM THESIS TO TELESCOPE']),
          h.h1([], ['One question.', h.br([]), h.span([], ['A different apparatus.'])]),
          h.p([h.Class('lede')], [
            'Keep the observation workflow. Change the composition engine, archive mirror, institutional lease, or generated Alpaca SDK adapter. Then inspect what actually ran.',
          ]),
          h.div([h.Class('boundary')], [
            h.span([h.Class('badge concept')], ['◇ SYNTHETIC STUDY']),
            h.span([], ['SB-0001 · fictional instruments · loopback simulator & offline exhibit']),
          ]),
        ]),
        h.section([h.Class('protocol'), h.AriaLabel('Research protocol')], [
          h.p([h.Class('section-number')], ['01 / THE QUESTION & PROTOCOL']),
          h.h2([], ['What must exist before an observation can run?']),
          h.div([h.Class('requirements')], [
            h.div([], [
              h.small([], ['INSTRUMENT']),
              h.strong([], ['Camera + mount']),
              h.span([], ['Existing loopback simulator; Apply never provisions hardware or exposes']),
            ]),
            h.div([], [
              h.small([], ['CAPABILITY']),
              h.strong([], ['V filter']),
              h.span([], ['Resolved before plan/apply; a missing filter blocks Pip-8']),
            ]),
            h.div([], [
              h.small([], ['EVIDENCE']),
              h.strong([], ['Owned archive + Outputs']),
              h.span([], ['Resolved bindings, SHA-256 receipts, and retained archives on release']),
            ]),
          ]),
        ]),
        h.section([h.Class('workspace'), h.AriaLabel('Personal research workbench')], [
          h.div([h.Class('workbench')], [
            h.p([h.Class('section-number')], ['02 / COMPOSE THE APPARATUS']),
            h.h2([], ['Same workflow. Different resources.']),
            h.p([h.Class('muted')], [
              'Switch profiles, composition engines, or Alpaca transports. Notice how the dependency graph updates without touching scienceWorkflow.',
            ]),
            h.div([h.Class('profiles'), h.AriaLabel('Composition profiles')], [
              profileChoice('personal', 'Kestrel-30', 'Personal · local archive', model, h),
              profileChoice(
                'personal-backup',
                'Kestrel-30 / alternate',
                'Same protocol · mirrored archive',
                model,
                h,
              ),
              profileChoice('blocked', 'Pip-8', 'Missing V filter · must block', model, h),
              profileChoice(
                'institution',
                'Institutional bench',
                'Two independent clients · local file lease',
                model,
                h,
              ),
            ]),
            h.div([h.Class('selectors-grid')], [
              h.div([h.Class('selector-group'), h.Role('group'), h.AriaLabel('Composition engine')], [
                h.p([h.Class('selector-label')], ['COMPOSITION ENGINE']),
                h.div([h.Class('toggle-row')], [
                  engineChoice('alchemy', 'Native Alchemy', 'Plan, diff, Outputs & drift repair', model, h),
                  engineChoice('manual-effect', 'Manual Effect', 'Direct file writes baseline', model, h),
                ]),
              ]),
              h.div([h.Class('selector-group'), h.Role('group'), h.AriaLabel('Alpaca SDK adapter')], [
                h.p([h.Class('selector-label')], ['ALPACA TRANSPORT ADAPTER']),
                h.div([h.Class('toggle-row')], [
                  adapterChoice(
                    'generated-distilled-sdk',
                    'Generated Distilled SDK',
                    'Official spec + Effect HTTP Protocol',
                    model,
                    h,
                  ),
                  adapterChoice(
                    'handwritten-alpaca',
                    'Handwritten fallback',
                    'Explicitly labelled direct fetch client',
                    model,
                    h,
                  ),
                ]),
              ]),
            ]),
            apparatusGraphView(model, h),
            model.profile === 'institution' ? leasePanel(model, h) : h.empty,
            h.div([h.Class('actions')], [
              control('1  Preview plan', 'plan', model, h),
              control('2  Apply apparatus', 'apply', model, h),
              control('3  Start observation', 'observe', model, h, 'primary'),
            ]),
            h.div([h.Class('lifecycle-actions')], [
              control('Inject drift', 'drift', model, h),
              control('Miswire binding', 'miswire', model, h),
              control('Release stack', 'release', model, h),
              control('Compare engines', 'compare', model, h),
            ]),
            h.p([h.Class('clock-note')], [
              'PLAN / APPLY prepares resources and Outputs. OBSERVE starts one explicit exposure (never auto-retried).',
            ]),
            h.div([h.Class('status'), h.AriaLive('polite'), h.Role('status')], [
              h.span([h.Class('status-glyph'), h.AriaHidden(true)], [
                RequestPhase.match(model.phase, {
                  Working: () => '◌',
                  Failed: () => '!',
                  Idle: () => '○',
                }),
              ]),
              RequestPhase.match(model.phase, {
                Working: ({ action }) => `Running ${action}…`,
                Failed: () =>
                  Option.match(model.maybeSnapshot, {
                    onNone: () => 'Request refused or backend unavailable.',
                    onSome: snapshot => snapshot.status,
                  }),
                Idle: () =>
                  Option.match(model.maybeSnapshot, {
                    onNone: () => 'Ready to inspect a composition.',
                    onSome: snapshot => snapshot.status,
                  }),
              }),
            ]),
            Option.match(model.maybeFailure, {
              onNone: () => h.empty,
              onSome: failure => h.p([h.Class('failure'), h.Role('alert')], [failure]),
            }),
            h.div([h.Class('resource-plan')], [
              h.h3([], ['Resource plan & resolved Outputs']),
              Option.match(model.maybeSnapshot, {
                onNone: () => h.p([h.Class('muted')], ['No plan has been requested.']),
                onSome: snapshot =>
                  h.div([], [
                    Array.match(snapshot.resources, {
                      onEmpty: () => h.p([h.Class('muted')], ['No resource changes reported.']),
                      onNonEmpty: resources =>
                        h.ul(
                          [],
                          Array.map(resources, resource =>
                            h.keyed('li')(resource.id, [], [
                              h.code([], [resource.id]),
                              h.span([h.Class('resource-action')], [resource.action]),
                            ]),
                          ),
                        ),
                    }),
                    Option.match(snapshot.maybeOutputs, {
                      onNone: () => h.empty,
                      onSome: outputs =>
                        h.p([h.Class('outputs-summary')], [
                          `Outputs (${outputs.engine}): ${outputs.released ? 'released' : `${outputs.archives.length} archive path(s) bound`}`,
                        ]),
                    }),
                  ]),
              }),
            ]),
            h.div([h.Class('secondary-actions')], [
              control('Refresh receipt', 'state', model, h),
              control('Clear notebook', 'reset', model, h),
            ]),
          ]),
          h.aside([h.Class('observation'), h.AriaLabel('Observation receipt')], [
            h.p([h.Class('section-number')], ['03 / RUN, THEN OBSERVE']),
            receipt(model.maybeSnapshot, h),
          ]),
        ]),
        comparisonSection(model, h),
        h.section([h.Class('evidence-grid')], [
          h.div([h.Class('evidence-panel')], [
            h.p([h.Class('badge engine')], ['▰ ACTUAL LOCAL ALCHEMY / SERVICE RECEIPTS']),
            h.h2([], ['The execution notebook']),
            h.p([h.Class('muted')], [
              'Events emitted by the local service (Alchemy plan/apply, Distilled SDK wire calls, lease checks). Refreshing reads evidence; it never replays an exposure.',
            ]),
            Option.match(model.maybeSnapshot, {
              onNone: () => h.pre([h.Class('trace')], ['Waiting for the first local workbench request.']),
              onSome: snapshot =>
                h.pre([h.Class('trace')], [
                  Array.map(snapshot.events, event => `[${event.kind}] ${event.detail}`).join(
                    '\n',
                  ) || 'No events reported.',
                ]),
            }),
          ]),
          h.div([h.Class('evidence-panel simulation')], [
            h.p([h.Class('badge fixture')], ['□ BROWSER SIMULATION / OFFLINE EXPLORATION']),
            h.h2([], ['What a simulation can show']),
            h.p([h.Class('muted')], [
              'Runs 100% offline in the browser with zero API calls. Inspect dependency order or explore the separate synthetic SB-0001 light curve.',
            ]),
            h.div([h.Class('actions')], [
              h.button(
                [
                  h.Type('button'),
                  h.Class('control'),
                  h.OnClick(Message.ClickedSimulation()),
                ],
                [model.simulationReady ? 'Reset simulated plan' : 'Simulate a resource plan'],
              ),
              h.button(
                [
                  h.Type('button'),
                  h.Class('control'),
                  h.OnClick(Message.ClickedSyntheticPreview()),
                ],
                [
                  model.syntheticPreviewOpen
                    ? 'Hide synthetic curve'
                    : 'Inspect synthetic SB-0001 curve',
                ],
              ),
            ]),
            h.pre([h.Class('trace')], [
              model.simulationReady
                ? planOf(seedWorld, { storage: true, binding: true }).changes.join('\n')
                : 'No simulated changes.',
            ]),
          ]),
        ]),
        Option.match(maybeShownAnalysis, {
          onNone: () => h.empty,
          onSome: ({ analysis, isLive }) =>
            h.section([h.Class('synthetic-analysis'), h.AriaLabel('Separate synthetic analysis')], [
              h.p([h.Class('badge fixture')], [
                isLive
                  ? '□ SYNTHETIC ANALYSIS / SEPARATE FROM SIMULATOR PIXELS'
                  : '□ OFFLINE SYNTHETIC PREVIEW / DETERMINISTIC SB-0001 MODEL',
              ]),
              h.h2([], ['A timing residual, with its uncertainty']),
              h.p([h.Class('muted')], [
                'This generated light curve tests an analysis method. Simulator captures above test acquisition. These are strictly separate evidence sources.',
              ]),
              analysisFigure(analysis, h),
            ]),
        }),
        h.section([h.Class('horizon'), h.AriaLabel('Future scales')], [
          h.p([h.Class('section-number')], ['BEYOND THE PERSONAL RIG']),
          h.div([], [
            h.article([], [
              h.p([h.Class('badge device')], ['● INSTITUTIONAL / LOCAL FILE LEASE']),
              h.h3([], ['Two clients. One execution boundary.']),
              h.p([], [
                'The institutional bench enforces holder, revocation, and expiry before StartExposure, with token-free local receipts. Native Alchemy Domain hosting, multi-instrument pools, and facility IAM remain unimplemented.',
              ]),
            ]),
            h.article([], [
              h.p([h.Class('badge concept')], ['◇ GLOBAL / CONCEPT']),
              h.h3([], ['A request for observing time.']),
              h.p([], [
                'A remote network allocates observations through proposals and scheduling. This is a different adapter and authority model, not a telescope URL swap. No external requests are submitted.',
              ]),
            ]),
          ]),
        ]),
        h.footer([], [
          h.p([h.Class('export-warning')], ['SYNTHETIC - not for AAVSO/O-C submission']),
          h.p([], [
            'A composition experiment using Effect + Foldkit + native Alchemy + Distilled Alpaca SDK. No claim of scientific novelty, real sky measurement, or automatic physical safety.',
          ]),
        ]),
      ]),
    ]),
  }
}
