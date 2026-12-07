import { Array, Option } from 'effect'
import { type Document, type HtmlBuilder } from 'foldkit/html'
import { planOf, seedWorld } from '../domain/workshop'
import { apparatusCompactStripView, apparatusGraphView, apparatusStateOf } from './graph'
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
  ViewMode,
  computeSyntheticPreview,
} from './model'

// VIEW
type H = HtmlBuilder<Message>

const isWorking = (model: Model): boolean => RequestPhase.guards.Working(model.phase)

const control = (label: string, action: Action, model: Model, h: H, className = '') =>
  h.button(
    [
      h.Type('button'),
      h.Class(`control ${className}`.trim()),
      h.OnClick(Message.ClickedAction({ action })),
      h.Disabled(isWorking(model)),
    ],
    [label],
  )

const apparatusChoice = (
  profile: Profile,
  title: string,
  subtitle: string,
  tone: 'nominal' | 'blocked',
  model: Model,
  h: H,
) => {
  const isSelected = model.profile === profile
  return h.button(
    [
      h.Type('button'),
      h.Class(`apparatus-option ${isSelected ? 'selected' : ''} ${tone === 'blocked' ? 'blocked' : ''}`.trim()),
      h.AriaPressed(isSelected ? 'true' : 'false'),
      h.OnClick(Message.SelectedProfile({ profile })),
      h.Disabled(isWorking(model)),
    ],
    [
      h.span([h.Class('option-head')], [
        h.span([h.Class('option-dot'), h.AriaHidden(true)]),
        h.strong([], [title]),
      ]),
      h.span([h.Class('option-sub')], [subtitle]),
    ],
  )
}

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
      h.Class(`toggle-option ${model.engine === engine ? 'selected' : ''}`.trim()),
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
      h.Class(`toggle-option ${model.adapter === adapter ? 'selected' : ''}`.trim()),
      h.AriaPressed(model.adapter === adapter ? 'true' : 'false'),
      h.OnClick(Message.SelectedAdapter({ adapter })),
      h.Disabled(isWorking(model)),
    ],
    [h.strong([], [label]), h.span([], [detail])],
  )

const statusTextOf = (model: Model): string =>
  RequestPhase.match(model.phase, {
    Working: ({ action }) => `Running ${action}…`,
    Failed: () =>
      Option.match(model.maybeSnapshot, {
        onNone: () => 'Request refused or local service unavailable.',
        onSome: snapshot => snapshot.status,
      }),
    Idle: () =>
      Option.match(model.maybeSnapshot, {
        onNone: () =>
          model.profile === 'blocked'
            ? 'Protocol preflight blocked: Pip-8 lacks required V filter.'
            : 'Ready to preview plan or prepare apparatus.',
        onSome: snapshot => snapshot.status,
      }),
  })

const statusGlyphOf = (model: Model): string =>
  RequestPhase.match(model.phase, {
    Working: () => '◌',
    Failed: () => '!',
    Idle: () => (model.profile === 'blocked' ? '!' : '○'),
  })

const statusBlock = (model: Model, includeInfraLink: boolean, h: H) => {
  const glyphTone =
    RequestPhase.guards.Failed(model.phase) || model.profile === 'blocked'
      ? 'danger'
      : RequestPhase.guards.Working(model.phase)
        ? 'signal'
        : 'ready'

  return h.div([h.Class('telemetry-strip')], [
    h.div([h.Class('status-row'), h.AriaLive('polite'), h.Role('status')], [
      h.span([h.Class(`status-glyph ${glyphTone}`), h.AriaHidden(true)], [statusGlyphOf(model)]),
      h.span([h.Class('status-text')], [statusTextOf(model)]),
    ]),
    Option.match(model.maybeFailure, {
      onNone: () => h.empty,
      onSome: failure => h.p([h.Class('failure'), h.Role('alert')], [failure]),
    }),
    Option.match(model.maybeSnapshot, {
      onNone: () => h.empty,
      onSome: snapshot =>
        Array.isReadonlyArrayEmpty(snapshot.resources) && Option.isNone(snapshot.maybeOutputs)
          ? h.empty
          : h.div([h.Class('resource-plan')], [
              Array.match(snapshot.resources, {
                onEmpty: () => h.empty,
                onNonEmpty: resources =>
                  h.ul(
                    [h.Class('delta-list')],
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
    includeInfraLink
      ? h.div([h.Class('telemetry-links')], [
          h.button(
            [
              h.Type('button'),
              h.Class('quiet-link'),
              h.OnClick(Message.ClickedAction({ action: 'state' })),
              h.Disabled(isWorking(model)),
            ],
            ['Refresh receipt'],
          ),
          h.button(
            [
              h.Type('button'),
              h.Class('quiet-link accent'),
              h.OnClick(Message.SelectedViewMode({ viewMode: ViewMode.InfrastructureResearch() })),
            ],
            ['Inspect infrastructure →'],
          ),
        ])
      : h.empty,
  ])
}

const leaseStrip = (model: Model, h: H) => {
  const maybeLeaseStatus = Option.flatMap(
    model.maybeSnapshot,
    snapshot => snapshot.maybeLeaseStatus,
  )
  const holderLabel = Option.match(maybeLeaseStatus, {
    onNone: () => 'Unassigned',
    onSome: lease => lease.holder ?? 'Vacant',
  })
  const leaseStatusText =
    model.leaseRemainingSeconds > 0
      ? `Active · ${model.leaseRemainingSeconds}s remaining`
      : Option.match(maybeLeaseStatus, {
          onNone: () => 'Vacant · acquire lease before observing',
          onSome: lease =>
            lease.state === 'active'
              ? `Held by ${lease.holder ?? 'client'}`
              : lease.state === 'revoked'
                ? 'Lease revoked · exposure denied'
                : lease.state === 'expired'
                  ? 'Lease expired · acquire again'
                  : 'Vacant · ready to acquire',
        })

  const countdownTone =
    model.leaseRemainingSeconds > 0
      ? 'active'
      : Option.match(maybeLeaseStatus, {
          onNone: () => 'idle',
          onSome: lease =>
            lease.state === 'revoked' || lease.state === 'expired' ? 'danger' : 'idle',
        })

  return h.div([h.Class('lease-strip'), h.AriaLabel('Observing lease')], [
    h.div([h.Class('lease-head')], [
      h.div([h.Class('lease-meta')], [
        h.strong([], ['Observing lease']),
        h.span([h.Class('lease-holder')], [`Holder: ${holderLabel}`]),
      ]),
      h.span([h.Class(`lease-countdown ${countdownTone}`)], [leaseStatusText]),
    ]),
    h.div([h.Class('lease-actions')], [
      control('Acquire lease (30s)', 'acquire', model, h),
      control('Revoke', 'revoke', model, h),
      h.span([h.Class('lease-note')], [
        'Local file-lock coordinator · tokens stay in sessionStorage and never enter receipts.',
      ]),
    ]),
  ])
}

const receiptView = (maybeSnapshot: Option.Option<Snapshot>, h: H) => {
  const maybeObservation = Option.flatMap(maybeSnapshot, snapshot => snapshot.maybeObservation)
  const retainedArchives = Option.match(maybeSnapshot, {
    onNone: () => [],
    onSome: snapshot => snapshot.retainedArchives,
  })

  return h.section([h.Class('receipt-block'), h.AriaLabel('Observation receipt')], [
    h.div([h.Class('panel-head')], [
      h.h2([], ['Exposure receipt']),
      h.span(
        [h.Class(`status-tag ${Option.isSome(maybeObservation) ? 'signal' : ''}`.trim())],
        [Option.isSome(maybeObservation) ? 'Local simulator · Captured' : 'Waiting'],
      ),
    ]),
    Option.match(maybeObservation, {
      onNone: () =>
        h.div([h.Class('empty-receipt')], [
          h.p([h.Class('empty-title')], ['No exposure recorded yet']),
          h.p([h.Class('muted')], [
            'Prepare the apparatus, then start an observation. Applying infrastructure never triggers camera exposure.',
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
          h.dl([h.Class('kv-grid')], [
            h.dt([], ['Run ID']),
            h.dd([], [observation.runId]),
            h.dt([], ['UTC Start']),
            h.dd([], [observation.exposureStart]),
            h.dt([], ['Duration']),
            h.dd([], [`${observation.duration} s`]),
            h.dt([], ['Frame']),
            h.dd([], [`${observation.width}×${observation.height} px`]),
            h.dt([], ['Max ADU']),
            h.dd([], [String(observation.maxadu)]),
            h.dt([], ['Archive path']),
            h.dd([], [observation.archive]),
            h.dt([], ['Transport adapter']),
            h.dd([], [
              `${
                observation.adapter === 'handwritten-alpaca'
                  ? 'handwritten-alpaca (fallback)'
                  : 'generated-distilled-sdk (official spec)'
              } · ${observation.engine === 'manual-effect' ? 'Manual Effect' : 'Native Alchemy'}`,
            ]),
          ]),
          h.p([h.Class('boundary-note')], [
            'Simulator pixels test acquisition and archiving, not calibrated stellar photometry.',
          ]),
        ]),
    }),
  ])
}

const analysisFigure = (analysis: Analysis, isLive: boolean, h: H) => {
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
        54 + ((time - minTime) / Math.max(maxTime - minTime, 0.001)) * 524
      const y = (magnitude: number) =>
        18 + ((magnitude - minMagnitude) / Math.max(maxMagnitude - minMagnitude, 0.001)) * 144

      const midMagnitude = (minMagnitude + maxMagnitude) / 2
      const residualX = x(analysis.residualHours)

      return h.figure([h.Class('science-figure')], [
        h.svg(
          [
            h.Class('curve-svg'),
            h.ViewBox('0 0 600 212'),
            h.Role('img'),
            h.AriaLabel(
              'Synthetic SB-0001 eclipse light curve. Magnitude increases downward; vertical bars show one-sigma sample uncertainty. Separate from simulator camera pixels.',
            ),
          ],
          [
            h.line([h.X1('54'), h.X2('578'), h.Y1('18'), h.Y2('18'), h.Stroke('#162028')]),
            h.line([h.X1('54'), h.X2('578'), h.Y1('90'), h.Y2('90'), h.Stroke('#162028')]),
            h.line([h.X1('54'), h.X2('578'), h.Y1('162'), h.Y2('162'), h.Stroke('#2A3642')]),
            h.line([h.X1('54'), h.X2('54'), h.Y1('18'), h.Y2('162'), h.Stroke('#2A3642')]),
            h.line([
              h.X1(String(residualX)),
              h.X2(String(residualX)),
              h.Y1('18'),
              h.Y2('162'),
              h.Stroke('#E6B35A'),
              h.StrokeWidth('1'),
              h.StrokeDasharray('3 3'),
            ]),
            h.text(
              [
                h.Class('svg-axis'),
                h.X('48'),
                h.Y('22'),
                h.TextAnchor('end'),
                h.Fill('#8C9AA6'),
                h.FontSize('10'),
              ],
              [minMagnitude.toFixed(2)],
            ),
            h.text(
              [
                h.Class('svg-axis'),
                h.X('48'),
                h.Y('94'),
                h.TextAnchor('end'),
                h.Fill('#8C9AA6'),
                h.FontSize('10'),
              ],
              [midMagnitude.toFixed(2)],
            ),
            h.text(
              [
                h.Class('svg-axis'),
                h.X('48'),
                h.Y('166'),
                h.TextAnchor('end'),
                h.Fill('#8C9AA6'),
                h.FontSize('10'),
              ],
              [maxMagnitude.toFixed(2)],
            ),
            h.text(
              [
                h.Class('svg-axis'),
                h.X('54'),
                h.Y('181'),
                h.TextAnchor('middle'),
                h.Fill('#8C9AA6'),
                h.FontSize('10'),
              ],
              [minTime.toFixed(1)],
            ),
            h.text(
              [
                h.Class('svg-axis'),
                h.X(String(x(0))),
                h.Y('181'),
                h.TextAnchor('middle'),
                h.Fill('#8C9AA6'),
                h.FontSize('10'),
              ],
              ['0.0'],
            ),
            h.text(
              [
                h.Class('svg-axis'),
                h.X('578'),
                h.Y('181'),
                h.TextAnchor('middle'),
                h.Fill('#8C9AA6'),
                h.FontSize('10'),
              ],
              [maxTime.toFixed(1)],
            ),
            h.text(
              [
                h.Class('svg-axis'),
                h.X('316'),
                h.Y('202'),
                h.TextAnchor('middle'),
                h.Fill('#8C9AA6'),
                h.FontSize('10.5'),
              ],
              ['t - T0 [h] · magnitude inverted (brighter up)'],
            ),
            ...Array.map(nonEmptySamples, sample =>
              h.keyed('g')(String(sample.time), [], [
                h.line([
                  h.X1(String(x(sample.time))),
                  h.X2(String(x(sample.time))),
                  h.Y1(String(y(sample.magnitude - sample.error))),
                  h.Y2(String(y(sample.magnitude + sample.error))),
                  h.Stroke('#4ECDC4'),
                  h.StrokeWidth('1.1'),
                ]),
                h.circle([
                  h.Cx(String(x(sample.time))),
                  h.Cy(String(y(sample.magnitude))),
                  h.R('2.2'),
                  h.Fill('#E6B35A'),
                ]),
              ]),
            ),
          ],
        ),
        h.div([h.Class('analysis-metrics')], [
          h.p([h.Class('analysis-result')], [
            `Timing residual: ${analysis.residualHours.toFixed(4)} ± ${analysis.sigmaHours.toFixed(4)} h (1σ)`,
          ]),
          h.span([h.Class('status-tag signal')], [
            isLive ? 'Local synthetic model' : 'Offline synthetic preview',
          ]),
        ]),
        h.p([h.Class('muted')], [
          `One eclipse gives a residual, not a period change. ${analysis.timeStandard}.`,
        ]),
        h.details([h.Class('sample-details')], [
          h.summary([], ['Inspect synthetic sample table']),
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

const analysisBlock = (model: Model, h: H) => {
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

  return h.section(
    [h.Class('analysis-block'), h.AriaLabel('Synthetic light curve and timing residual')],
    [
      h.div([h.Class('panel-head')], [
        h.h2([], ['SB-0001 light curve & timing residual']),
        h.span([h.Class('status-tag')], ['SYNTHETIC — separate from camera pixels']),
      ]),
      Option.match(maybeShownAnalysis, {
        onNone: () =>
          h.div([h.Class('analysis-standby')], [
            h.p([h.Class('muted')], [
              'Deterministic synthetic eclipse model used to test timing-residual estimation independently of camera simulator frames.',
            ]),
            h.button(
              [
                h.Type('button'),
                h.Class('control'),
                h.OnClick(Message.ClickedSyntheticPreview()),
              ],
              ['Preview synthetic curve'],
            ),
          ]),
        onSome: ({ analysis, isLive }) =>
          h.div([], [
            isLive
              ? h.empty
              : h.div([h.Class('preview-toggle-row')], [
                  h.button(
                    [
                      h.Type('button'),
                      h.Class('quiet-link'),
                      h.OnClick(Message.ClickedSyntheticPreview()),
                    ],
                    ['Hide synthetic curve'],
                  ),
                ]),
            analysisFigure(analysis, isLive, h),
          ]),
      }),
    ],
  )
}

const preflightBar = (model: Model, h: H) => {
  const graph = apparatusStateOf(model)
  const hasObservation = Option.isSome(
    Option.flatMap(model.maybeSnapshot, snapshot => snapshot.maybeObservation),
  )

  const instrumentTone = graph.isBlocked || graph.driftDetected ? 'danger' : graph.isBound ? 'ready' : 'idle'
  const instrumentStatus = graph.isBlocked
    ? 'Pip-8 incompatible'
    : graph.driftDetected
      ? 'Drift / miswire active'
      : graph.isBound
        ? 'Bound · Ready'
        : graph.isReleased
          ? 'Released'
          : 'Kestrel-30 · Standby'

  const filterTone = graph.isBlocked ? 'danger' : 'ready'
  const filterStatus = graph.isBlocked ? 'Missing V filter · Blocked' : 'V filter available'

  const archiveLabel = graph.hasMirror ? 'Mirrored' : 'Local'
  const archiveTone = graph.isBlocked
    ? 'danger'
    : hasObservation
      ? 'signal'
      : graph.isBound || (graph.isReleased && graph.retainedCount > 0)
        ? 'ready'
        : 'idle'
  const archiveStatus = graph.isBlocked
    ? 'Blocked'
    : hasObservation
      ? 'Receipt archived'
      : graph.isReleased && graph.retainedCount > 0
        ? `Retained (${graph.retainedCount})`
        : graph.isBound
          ? 'Owned marker bound'
          : 'Pending apply'

  return h.section([h.Class('preflight-strip'), h.AriaLabel('Study and protocol preflight')], [
    h.h1([h.Class('study-question')], [
      'Measure an eclipse timing residual for SB-0001 with an explicit V-band acquisition protocol.',
    ]),
    h.div([h.Class('preflight-grid')], [
      h.div([h.Class('preflight-slot')], [
        h.span([h.Class('slot-key')], ['Instrument']),
        h.span([h.Class('slot-value')], ['Camera + Mount']),
        h.span([h.Class(`slot-state ${instrumentTone}`)], [
          h.span([h.Class('state-dot'), h.AriaHidden(true)]),
          instrumentStatus,
        ]),
      ]),
      h.div([h.Class('preflight-slot')], [
        h.span([h.Class('slot-key')], ['Filter']),
        h.span([h.Class('slot-value')], ['V band required']),
        h.span([h.Class(`slot-state ${filterTone}`)], [
          h.span([h.Class('state-dot'), h.AriaHidden(true)]),
          filterStatus,
        ]),
      ]),
      h.div([h.Class('preflight-slot')], [
        h.span([h.Class('slot-key')], ['Archive']),
        h.span([h.Class('slot-value')], [archiveLabel]),
        h.span([h.Class(`slot-state ${archiveTone}`)], [
          h.span([h.Class('state-dot'), h.AriaHidden(true)]),
          archiveStatus,
        ]),
      ]),
    ]),
  ])
}

const observingWorkspaceView = (model: Model, h: H) => {
  const engineSummary = `${model.engine === 'alchemy' ? 'Native Alchemy' : 'Manual Effect'} · ${
    model.adapter === 'generated-distilled-sdk' ? 'Distilled SDK' : 'Fallback'
  }`

  return h.div([h.Class('workspace-view')], [
    preflightBar(model, h),
    h.div([h.Class('console-grid')], [
      h.section([h.Class('console-left'), h.AriaLabel('Apparatus and observing run')], [
        h.div([h.Class('panel-head')], [
          h.h2([], ['Apparatus & observing run']),
          h.span([h.Class('mono-meta')], [engineSummary]),
        ]),
        h.div([h.Class('apparatus-grid'), h.Role('group'), h.AriaLabel('Apparatus selector')], [
          apparatusChoice('personal', 'Kestrel-30', 'Personal · local archive', 'nominal', model, h),
          apparatusChoice(
            'personal-backup',
            'Kestrel-30 Mirror',
            'Alternate archive · byte-identical mirror',
            'nominal',
            model,
            h,
          ),
          apparatusChoice(
            'blocked',
            'Pip-8',
            'Incompatible · missing V filter',
            'blocked',
            model,
            h,
          ),
          apparatusChoice(
            'institution',
            'Institutional Bench',
            'Shared lease · 30s execution lock',
            'nominal',
            model,
            h,
          ),
        ]),
        model.profile === 'institution' ? leaseStrip(model, h) : h.empty,
        h.div([h.Class('run-bar')], [
          h.div([h.Class('actions')], [
            control('1. Preview plan', 'plan', model, h),
            control('2. Apply apparatus', 'apply', model, h),
            control('3. Start observation', 'observe', model, h, 'primary'),
          ]),
          h.p([h.Class('helper-line')], [
            'Plan/Apply prepares the apparatus; Start observation runs a separate exposure.',
          ]),
        ]),
        statusBlock(model, true, h),
      ]),
      h.div([h.Class('console-right')], [
        receiptView(model.maybeSnapshot, h),
        analysisBlock(model, h),
      ]),
    ]),
    apparatusCompactStripView(model, h),
  ])
}

const comparisonRows: ReadonlyArray<{
  readonly axis: string
  readonly alchemy: string
  readonly manual: string
  readonly workflowEdits: string
}> = [
  {
    axis: 'volume (1 → 2 archives)',
    alchemy: 'Plan.make adds Archive2 + updates Outputs.archives',
    manual: 'Imperative write of 3 files without prior plan graph',
    workflowEdits: '0',
  },
  {
    axis: 'substitution (SDK swap)',
    alchemy: 'Same InstrumentBinding Outputs drive Distilled SDK or handwritten fallback',
    manual: 'Same file binding consumed; no persisted resource lineage',
    workflowEdits: '0',
  },
  {
    axis: 'structural-capability (Pip-8)',
    alchemy: 'Refused before Plan.make or any state/device side effect',
    manual: 'Refused before file writes or simulator dispatch',
    workflowEdits: '0',
  },
  {
    axis: 'lifecycle (drift & release)',
    alchemy: 'Detects create/noop/update drift, repairs, releases markers & retains archives',
    manual: 'Overwrites blindly; no persisted diff, drift report, or managed release',
    workflowEdits: '0',
  },
  {
    axis: 'authority (local lease)',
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

  return h.section(
    [h.Class('infra-section'), h.AriaLabel('Native Alchemy vs Manual Effect comparison')],
    [
      h.div([h.Class('panel-head')], [
        h.h2([], ['Paired five-axis comparison']),
        h.span([h.Class('status-tag ready')], ['0 scienceWorkflow edits']),
      ]),
      h.p([h.Class('muted')], [
        'Both engines execute the exact same Effect scienceWorkflow against the same SB-0001 protocol and loopback Alpaca transport.',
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
              h.th([], ['Axis']),
              h.th([], ['Native Alchemy (beta.87)']),
              h.th([], ['Manual Effect baseline']),
              h.th([], ['Workflow edits']),
            ]),
          ]),
          h.tbody([], [
            ...Array.map(comparisonRows, row =>
              h.keyed('tr')(row.axis, [], [
                h.td([h.Class('axis-cell')], [row.axis]),
                h.td([], [row.alchemy]),
                h.td([], [row.manual]),
                h.td([h.Class('num-cell')], [row.workflowEdits]),
              ]),
            ),
          ]),
        ]),
      ]),
    ],
  )
}

const infrastructureResearchView = (model: Model, h: H) =>
  h.div([h.Class('infra-view')], [
    h.section([h.Class('infra-header')], [
      h.div([], [
        h.h1([h.Class('infra-title')], ['Infrastructure & research inspector']),
        h.p([h.Class('muted')], [
          'Inspect composition engines, live Alchemy Outputs, Distilled SDK transport adapters, fault injection, and five-axis evidence without altering scienceWorkflow.',
        ]),
      ]),
      h.button(
        [
          h.Type('button'),
          h.Class('quiet-link accent'),
          h.OnClick(Message.SelectedViewMode({ viewMode: ViewMode.ObservingWorkspace() })),
        ],
        ['← Back to Observing Workspace'],
      ),
    ]),
    h.section([h.Class('infra-section'), h.AriaLabel('Engine and transport selection')], [
      h.div([h.Class('selectors-grid')], [
        h.div([h.Class('selector-group'), h.Role('group'), h.AriaLabel('Composition engine')], [
          h.h2([], ['Composition engine']),
          h.div([h.Class('toggle-row')], [
            engineChoice('alchemy', 'Native Alchemy', 'Plan, diff, Outputs & drift repair', model, h),
            engineChoice('manual-effect', 'Manual Effect', 'Direct file writes baseline', model, h),
          ]),
        ]),
        h.div([h.Class('selector-group'), h.Role('group'), h.AriaLabel('Alpaca SDK adapter')], [
          h.h2([], ['Alpaca transport adapter']),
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
    ]),
    h.section([h.Class('infra-section'), h.AriaLabel('Interactive apparatus topology')], [
      apparatusGraphView(model, h),
    ]),
    h.section([h.Class('infra-section'), h.AriaLabel('Lifecycle and negative controls')], [
      h.div([h.Class('panel-head')], [
        h.h2([], ['Lifecycle & negative controls']),
        h.span([h.Class('mono-meta')], [`Active profile: ${model.profile}`]),
      ]),
      h.div([h.Class('actions')], [
        control('Inject drift', 'drift', model, h),
        control('Miswire binding', 'miswire', model, h),
        control('Release stack (retain archives)', 'release', model, h),
        control('Compare engines', 'compare', model, h),
        control('Refresh receipt', 'state', model, h),
        control('Clear notebook', 'reset', model, h),
      ]),
      statusBlock(model, false, h),
    ]),
    comparisonSection(model, h),
    h.section([h.Class('infra-section evidence-grid'), h.AriaLabel('Execution notebook and offline simulation')], [
      h.div([h.Class('evidence-col')], [
        h.div([h.Class('panel-head')], [
          h.h2([], ['Execution notebook']),
          h.span([h.Class('status-tag')], ['Local service receipts']),
        ]),
        h.p([h.Class('muted')], [
          'Events emitted by the local service (Alchemy plan/apply, Distilled SDK wire calls, lease checks). Refreshing reads evidence; it never replays an exposure.',
        ]),
        Option.match(model.maybeSnapshot, {
          onNone: () => h.pre([h.Class('trace')], ['Waiting for the first local workbench request.']),
          onSome: snapshot =>
            h.pre([h.Class('trace')], [
              Array.map(snapshot.events, event => `[${event.kind}] ${event.detail}`).join('\n') ||
                'No events reported.',
            ]),
        }),
      ]),
      h.div([h.Class('evidence-col simulation')], [
        h.div([h.Class('panel-head')], [
          h.h2([], ['Offline browser simulation']),
          h.span([h.Class('status-tag signal')], ['Zero API calls']),
        ]),
        h.p([h.Class('muted')], [
          'Runs 100% offline in the browser. Inspect dependency order or compare resource creation deltas without starting the local service.',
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
        ]),
        h.pre([h.Class('trace')], [
          model.simulationReady
            ? planOf(seedWorld, { storage: true, binding: true }).changes.join('\n')
            : 'No simulated changes.',
        ]),
      ]),
    ]),
    h.section([h.Class('infra-section horizon'), h.AriaLabel('Future scales')], [
      h.h2([], ['Future scales']),
      h.div([h.Class('horizon-grid')], [
        h.article([], [
          h.div([h.Class('panel-head')], [
            h.h3([], ['Institutional · Local file lease']),
            h.span([h.Class('status-tag ready')], ['Implemented locally']),
          ]),
          h.p([h.Class('muted')], [
            'The institutional bench enforces holder, revocation, and expiry before StartExposure, with token-free local receipts. Native Alchemy Domain hosting, multi-instrument pools, and facility IAM remain unimplemented.',
          ]),
        ]),
        h.article([], [
          h.div([h.Class('panel-head')], [
            h.h3([], ['Global · Proposal scheduling']),
            h.span([h.Class('status-tag')], ['Concept only']),
          ]),
          h.p([h.Class('muted')], [
            'A remote network allocates observations through proposals and scheduling. This requires a distinct adapter and authority model, not a URL swap. No external requests are submitted.',
          ]),
        ]),
      ]),
    ]),
  ])

export const view = (model: Model, h: H): Document => {
  const isObserving = ViewMode.guards.ObservingWorkspace(model.viewMode)
  const isInfra = ViewMode.guards.InfrastructureResearch(model.viewMode)

  return {
    title: 'APERTURE — Infrastructure for discovery',
    body: h.main([h.Class('aperture')], [
      h.div([h.Class('shell')], [
        h.header([h.Class('topbar')], [
          h.div([h.Class('topbar-brand')], [
            h.div([h.Class('wordmark')], [
              h.img([h.Class('mark'), h.Src('./aperture.svg'), h.Alt('')]),
              'APERTURE',
            ]),
            h.span([h.Class('topbar-sep'), h.AriaHidden(true)], ['·']),
            h.span([h.Class('study-id')], ['SB-0001 · Eclipsing Binary Timing']),
            h.span([h.Class('study-pill')], ['Synthetic Study']),
          ]),
          h.nav([h.Class('view-switcher'), h.AriaLabel('Workspace views')], [
            h.button(
              [
                h.Type('button'),
                h.Class(`view-tab ${isObserving ? 'active' : ''}`.trim()),
                h.AriaPressed(isObserving ? 'true' : 'false'),
                h.OnClick(Message.SelectedViewMode({ viewMode: ViewMode.ObservingWorkspace() })),
              ],
              ['Observing Workspace'],
            ),
            h.button(
              [
                h.Type('button'),
                h.Class(`view-tab ${isInfra ? 'active' : ''}`.trim()),
                h.AriaPressed(isInfra ? 'true' : 'false'),
                h.OnClick(Message.SelectedViewMode({ viewMode: ViewMode.InfrastructureResearch() })),
              ],
              ['Infrastructure & Research'],
            ),
          ]),
        ]),
        ViewMode.match(model.viewMode, {
          ObservingWorkspace: () => observingWorkspaceView(model, h),
          InfrastructureResearch: () => infrastructureResearchView(model, h),
        }),
        h.footer([h.Class('footer')], [
          h.span([h.Class('export-warning')], ['SYNTHETIC — not for AAVSO/O-C submission']),
          h.span([h.Class('footer-note')], [
            'Effect + Foldkit + native Alchemy + Distilled Alpaca SDK · No real sky measurement or automatic physical safety.',
          ]),
        ]),
      ]),
    ]),
  }
}
