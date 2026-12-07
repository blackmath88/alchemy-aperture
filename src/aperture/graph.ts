import { Array, Match, Option } from 'effect'
import { type HtmlBuilder } from 'foldkit/html'
import { Message } from './message'
import {
  type EngineMode,
  type GraphNodeId,
  type Model,
  type Profile,
  RequestPhase,
  type SdkAdapter,
  ViewMode,
} from './model'

export type NodeTone = 'idle' | 'planned' | 'bound' | 'drifted' | 'blocked' | 'released' | 'active'

export interface ApparatusNodeState {
  readonly id: GraphNodeId
  readonly title: string
  readonly subtitle: string
  readonly statusLabel: string
  readonly tone: NodeTone
  readonly provenance: string
  readonly detail: string
}

export interface ApparatusState {
  readonly profile: Profile
  readonly engine: EngineMode
  readonly adapter: SdkAdapter
  readonly hasMirror: boolean
  readonly hasLeaseGate: boolean
  readonly isBlocked: boolean
  readonly isWorking: boolean
  readonly isBound: boolean
  readonly isReleased: boolean
  readonly driftDetected: boolean
  readonly retainedCount: number
  readonly summary: string
  readonly nodes: {
    readonly study: ApparatusNodeState
    readonly binding: ApparatusNodeState
    readonly camera: ApparatusNodeState
    readonly lease: ApparatusNodeState
    readonly archive1: ApparatusNodeState
    readonly archive2: ApparatusNodeState
  }
}

const findResourceAction = (
  resources: ReadonlyArray<{ readonly id: string; readonly action: string }>,
  id: string,
): Option.Option<string> =>
  Option.map(
    Array.findFirst(resources, resource => resource.id === id),
    resource => resource.action,
  )

export const apparatusStateOf = (model: Model): ApparatusState => {
  const isBlocked = model.profile === 'blocked'
  const hasMirror = model.profile === 'personal-backup'
  const hasLeaseGate = model.profile === 'institution'
  const isWorking = RequestPhase.guards.Working(model.phase)

  const maybeSnapshot = model.maybeSnapshot
  const resources = Option.match(maybeSnapshot, {
    onNone: () => [],
    onSome: snapshot => snapshot.resources,
  })
  const maybeOutputs = Option.flatMap(maybeSnapshot, snapshot => snapshot.maybeOutputs)
  const maybeObservation = Option.flatMap(maybeSnapshot, snapshot => snapshot.maybeObservation)
  const maybeLeaseStatus = Option.flatMap(maybeSnapshot, snapshot => snapshot.maybeLeaseStatus)
  const driftDetected = Option.match(maybeSnapshot, {
    onNone: () => false,
    onSome: snapshot => snapshot.driftDetected,
  })
  const isReleased = Option.match(maybeOutputs, {
    onNone: () => false,
    onSome: outputs => outputs.released,
  })
  const isBound = Option.match(maybeOutputs, {
    onNone: () => false,
    onSome: outputs => !outputs.released && outputs.binding.length > 0,
  })
  const retainedCount = Option.match(maybeSnapshot, {
    onNone: () => 0,
    onSome: snapshot => snapshot.retainedArchives.length,
  })

  const bindingAction = findResourceAction(resources, 'InstrumentBinding')
  const archive1Action = findResourceAction(resources, 'Archive1')
  const archive2Action = findResourceAction(resources, 'Archive2')

  const bindingTone: NodeTone = isBlocked
    ? 'blocked'
    : driftDetected
      ? 'drifted'
      : isReleased
        ? 'released'
        : isBound
          ? 'bound'
          : Option.isSome(bindingAction) || model.simulationReady
            ? 'planned'
            : 'idle'

  const bindingStatusLabel = isBlocked
    ? 'REFUSED (NO V)'
    : driftDetected
      ? 'DRIFT / REPAIR'
      : isReleased
        ? 'RELEASED'
        : isBound
          ? model.engine === 'alchemy'
            ? 'APPLIED (ALCHEMY)'
            : 'PREPARED (MANUAL)'
          : Option.match(bindingAction, {
              onNone: () => (model.simulationReady ? 'SIMULATED' : 'UNBOUND'),
              onSome: action => `PLAN: ${action.toUpperCase()}`,
            })

  const cameraTone: NodeTone = isBlocked
    ? 'blocked'
    : Option.isSome(maybeObservation)
      ? 'active'
      : isBound && !driftDetected
        ? 'bound'
        : 'idle'

  const leaseTone: NodeTone = !hasLeaseGate
    ? 'idle'
    : model.leaseRemainingSeconds > 0
      ? 'active'
      : Option.match(maybeLeaseStatus, {
          onNone: () => 'planned',
          onSome: lease =>
            lease.state === 'active'
              ? 'active'
              : lease.state === 'revoked' || lease.state === 'expired'
                ? 'blocked'
                : 'planned',
        })

  const leaseStatusLabel = !hasLeaseGate
    ? 'PERSONAL SCOPE'
    : model.leaseRemainingSeconds > 0
      ? `HELD (${model.leaseRemainingSeconds}s)`
      : Option.match(maybeLeaseStatus, {
          onNone: () => 'LEASE REQUIRED',
          onSome: lease =>
            lease.state === 'active'
              ? 'ACTIVE LEASE'
              : lease.state === 'revoked'
                ? 'REVOKED'
                : lease.state === 'expired'
                  ? 'EXPIRED'
                  : 'VACANT',
        })

  const archiveTone = (actionOpt: Option.Option<string>, enabled: boolean): NodeTone =>
    !enabled
      ? 'idle'
      : isBlocked
        ? 'blocked'
        : isReleased
          ? 'released'
          : Option.isSome(maybeObservation)
            ? 'active'
            : isBound
              ? 'bound'
              : Option.isSome(actionOpt) || model.simulationReady
                ? 'planned'
                : 'idle'

  const archiveLabel = (actionOpt: Option.Option<string>, enabled: boolean): string =>
    !enabled
      ? 'INACTIVE'
      : isBlocked
        ? 'BLOCKED'
        : isReleased
          ? retainedCount > 0
            ? `RETAINED (${retainedCount})`
            : 'MARKER REMOVED'
          : Option.isSome(maybeObservation)
            ? 'ARCHIVED'
            : isBound
              ? 'OWNED MARKER'
              : Option.match(actionOpt, {
                  onNone: () => (model.simulationReady ? 'SIMULATED' : 'PENDING'),
                  onSome: action => `PLAN: ${action.toUpperCase()}`,
                })

  const adapterLabel =
    model.adapter === 'generated-distilled-sdk'
      ? 'Distilled Generated SDK'
      : 'Handwritten Alpaca Fallback'

  const summary = isBlocked
    ? 'Protocol preflight refused Pip-8 before planning or camera dispatch.'
    : driftDetected
      ? 'InstrumentBinding drift or miswire active — run Preview plan and Apply to repair.'
      : isReleased
        ? `Managed markers released while retaining ${retainedCount} observation archive(s).`
        : Option.match(maybeObservation, {
            onNone: () =>
              isBound
                ? `Apparatus ready via ${model.engine === 'alchemy' ? 'native Alchemy' : 'manual Effect'}; exposure remains explicit.`
                : 'Preview a plan to inspect resource deltas without mutating files or taking an exposure.',
            onSome: obs =>
              `Observed run ${obs.runId.slice(0, 8)} via ${adapterLabel} with 0 scienceWorkflow edits.`,
          })

  return {
    profile: model.profile,
    engine: model.engine,
    adapter: model.adapter,
    hasMirror,
    hasLeaseGate,
    isBlocked,
    isWorking,
    isBound,
    isReleased,
    driftDetected,
    retainedCount,
    summary,
    nodes: {
      study: {
        id: 'study',
        title: 'scienceWorkflow',
        subtitle: 'SB-0001 · V filter',
        statusLabel: '0 WORKFLOW EDITS',
        tone: isBlocked ? 'blocked' : Option.isSome(maybeObservation) ? 'active' : 'bound',
        provenance: 'Effect Context.Service consumer (Camera + Archive)',
        detail:
          'Consumes Camera and Archive services only. Identical code runs across personal, mirrored archive, institutional lease, Alchemy, manual Effect, and both Alpaca adapters.',
      },
      binding: {
        id: 'binding',
        title: 'InstrumentBinding',
        subtitle: isBlocked ? 'Pip-8 (no V)' : 'Kestrel-30 · loopback',
        statusLabel: bindingStatusLabel,
        tone: bindingTone,
        provenance:
          model.engine === 'alchemy'
            ? 'Native Alchemy LocalRecord + localState() Outputs'
            : 'Manual Effect direct file write (no persisted diff)',
        detail:
          'Verified simulator device identity and loopback endpoint written during Apply. Drift or miswired cameraId blocks observation before StartExposure.',
      },
      camera: {
        id: 'camera',
        title: 'Camera Layer',
        subtitle: adapterLabel,
        statusLabel: isBlocked
          ? 'NO DISPATCH'
          : Option.isSome(maybeObservation)
            ? '32×32 CAPTURED'
            : 'READY (EXPLICIT)',
        tone: cameraTone,
        provenance:
          model.adapter === 'generated-distilled-sdk'
            ? 'Unmodified generated/alpaca.ts + Effect AlpacaLiveProtocol'
            : 'Handwritten experiments/aperture/alpaca.ts fallback',
        detail:
          'Executes connected, filterwheel V settle, 32×32 subframe, StartExposure (no blind retry), bounded ImageReady poll, and ImageArray pixel read.',
      },
      lease: {
        id: 'lease',
        title: 'Lease Boundary',
        subtitle: hasLeaseGate ? 'Local file lock · 30s TTL' : 'Direct personal check',
        statusLabel: leaseStatusLabel,
        tone: leaseTone,
        provenance: 'Local Effect file-lock coordinator (NOT native Alchemy Domain)',
        detail:
          'Atomic directory lock + renamed lease record checked at entry and right before StartExposure dispatch. Tokens never appear in receipts.',
      },
      archive1: {
        id: 'archive1',
        title: 'Archive1',
        subtitle: `${model.profile}/archive`,
        statusLabel: archiveLabel(archive1Action, true),
        tone: archiveTone(archive1Action, true),
        provenance: 'Owned .aperture-owned.json marker + JSON/SHA-256 receipts',
        detail:
          'Primary observation archive. Release removes only the managed ownership marker and retains every captured run JSON and SHA-256 digest.',
      },
      archive2: {
        id: 'archive2',
        title: 'Archive2 (Mirror)',
        subtitle: hasMirror ? 'personal-backup/mirror' : 'Enable Kestrel-30 Mirror',
        statusLabel: archiveLabel(archive2Action, hasMirror),
        tone: archiveTone(archive2Action, hasMirror),
        provenance: 'Byte-identical mirror archive added without editing scienceWorkflow',
        detail:
          'Added solely by selecting Kestrel-30 Mirror. Alchemy plans Archive2 creation while scienceWorkflow stays untouched.',
      },
    },
  }
}

const strokeForTone = (tone: NodeTone): string =>
  Match.value(tone).pipe(
    Match.when('active', () => '#E6B35A'),
    Match.when('bound', () => '#4ECDC4'),
    Match.when('planned', () => '#6898A8'),
    Match.when('drifted', () => '#E5534B'),
    Match.when('blocked', () => '#E5534B'),
    Match.when('released', () => '#8C9AA6'),
    Match.when('idle', () => '#2B3642'),
    Match.exhaustive,
  )

const fillForTone = (tone: NodeTone): string =>
  Match.value(tone).pipe(
    Match.when('active', () => '#1B170F'),
    Match.when('bound', () => '#0F1C1E'),
    Match.when('planned', () => '#101820'),
    Match.when('drifted', () => '#211214'),
    Match.when('blocked', () => '#211214'),
    Match.when('released', () => '#13191F'),
    Match.when('idle', () => '#0D1217'),
    Match.exhaustive,
  )

type H = HtmlBuilder<Message>

const renderSvgNode = (
  node: ApparatusNodeState,
  x: number,
  y: number,
  width: number,
  height: number,
  selected: boolean,
  dimmed: boolean,
  h: H,
) => {
  const stroke = strokeForTone(node.tone)
  const fill = fillForTone(node.tone)
  return h.g(
    [
      h.Class(`graph-node ${selected ? 'selected' : ''} ${dimmed ? 'dimmed' : ''}`),
      h.OnClick(Message.SelectedGraphNode({ node: node.id })),
    ],
    [
      h.rect([
        h.X(String(x)),
        h.Y(String(y)),
        h.Width(String(width)),
        h.Height(String(height)),
        h.Rx('3'),
        h.Ry('3'),
        h.Fill(fill),
        h.Stroke(selected ? '#EFF3F5' : stroke),
        h.StrokeWidth(selected ? '1.8' : '1.2'),
        ...(node.tone === 'planned' || node.tone === 'released'
          ? [h.StrokeDasharray('4 3')]
          : []),
      ]),
      h.circle([
        h.Cx(String(x + 13)),
        h.Cy(String(y + 17)),
        h.R('3.5'),
        h.Fill(stroke),
      ]),
      h.text(
        [
          h.Class('svg-node-title'),
          h.X(String(x + 23)),
          h.Y(String(y + 21)),
          h.Fill('#EFF3F5'),
          h.FontSize('12'),
        ],
        [node.title],
      ),
      h.text(
        [
          h.Class('svg-node-sub'),
          h.X(String(x + 12)),
          h.Y(String(y + 39)),
          h.Fill('#8C9AA6'),
          h.FontSize('10'),
        ],
        [node.subtitle],
      ),
      h.text(
        [
          h.Class('svg-node-status'),
          h.X(String(x + 12)),
          h.Y(String(y + 55)),
          h.Fill(stroke === '#2B3642' ? '#8C9AA6' : stroke),
          h.FontSize('9.5'),
        ],
        [node.statusLabel],
      ),
    ],
  )
}

const renderCompactBox = (
  x: number,
  y: number,
  width: number,
  height: number,
  title: string,
  meta: string,
  tone: NodeTone,
  dimmed: boolean,
  nodeId: GraphNodeId,
  h: H,
) => {
  const stroke = strokeForTone(tone)
  const fill = fillForTone(tone)
  const labelColor = stroke === '#2B3642' ? '#8C9AA6' : stroke
  return h.g(
    [
      h.Class(`graph-node ${dimmed ? 'dimmed' : ''}`),
      h.OnClick(Message.SelectedGraphNode({ node: nodeId })),
    ],
    [
      h.rect([
        h.X(String(x)),
        h.Y(String(y)),
        h.Width(String(width)),
        h.Height(String(height)),
        h.Rx('3'),
        h.Ry('3'),
        h.Fill(fill),
        h.Stroke(stroke),
        h.StrokeWidth('1.1'),
        ...(tone === 'planned' || tone === 'released' ? [h.StrokeDasharray('4 3')] : []),
      ]),
      h.circle([
        h.Cx(String(x + 12)),
        h.Cy(String(y + height / 2)),
        h.R('3'),
        h.Fill(stroke),
      ]),
      h.text(
        [
          h.Class('svg-node-title'),
          h.X(String(x + 22)),
          h.Y(String(y + height / 2 + 4)),
          h.Fill('#EFF3F5'),
          h.FontSize('11.5'),
        ],
        [title],
      ),
      h.text(
        [
          h.Class('svg-node-status'),
          h.X(String(x + width - 10)),
          h.Y(String(y + height / 2 + 3.5)),
          h.TextAnchor('end'),
          h.Fill(labelColor),
          h.FontSize('9.5'),
        ],
        [meta],
      ),
    ],
  )
}

export const apparatusCompactStripView = (model: Model, h: H) => {
  const graph = apparatusStateOf(model)
  const archiveTitle = graph.hasMirror ? 'Archive1 + Mirror' : 'Archive1'
  const archiveStatus = graph.hasMirror
    ? `${graph.nodes.archive1.statusLabel} · 2`
    : graph.nodes.archive1.statusLabel

  return h.section([h.Class('topology-strip'), h.AriaLabel('Apparatus topology overview')], [
    h.div([h.Class('topology-strip-head')], [
      h.div([h.Class('topology-strip-title')], [
        h.h2([], ['Apparatus topology']),
        h.span([h.Class('topology-strip-summary')], [graph.summary]),
      ]),
      h.button(
        [
          h.Type('button'),
          h.Class('quiet-link'),
          h.OnClick(Message.SelectedViewMode({ viewMode: ViewMode.InfrastructureResearch() })),
        ],
        ['Full topology & node inspector →'],
      ),
    ]),
    h.svg(
      [
        h.Class('topology-compact-svg'),
        h.ViewBox('0 0 1080 96'),
        h.Role('img'),
        h.AriaLabel(
          `Apparatus topology: InstrumentBinding and ${archiveTitle} feed Camera Layer and Lease Boundary into scienceWorkflow with 0 edits. ${graph.summary}`,
        ),
      ],
      [
        h.line([
          h.X1('296'),
          h.Y1('26'),
          h.X2('368'),
          h.Y2('26'),
          h.Stroke(strokeForTone(graph.nodes.binding.tone)),
          h.StrokeWidth('1.3'),
        ]),
        h.path([
          h.D('M 296 70 L 332 70 L 332 88 L 710 88 L 710 62 L 748 62'),
          h.Fill('none'),
          h.Stroke(strokeForTone(graph.nodes.archive1.tone)),
          h.StrokeWidth('1.3'),
        ]),
        h.path([
          h.D('M 672 26 L 710 26 L 710 38 L 748 38'),
          h.Fill('none'),
          h.Stroke(strokeForTone(graph.nodes.camera.tone)),
          h.StrokeWidth('1.3'),
        ]),
        h.path([
          h.D('M 672 70 L 700 70 L 700 50 L 748 50'),
          h.Fill('none'),
          h.Stroke(strokeForTone(graph.nodes.lease.tone)),
          h.StrokeWidth('1.2'),
          ...(graph.hasLeaseGate ? [] : [h.StrokeDasharray('3 3')]),
        ]),
        renderCompactBox(
          8,
          9,
          288,
          34,
          'InstrumentBinding',
          graph.nodes.binding.statusLabel,
          graph.nodes.binding.tone,
          false,
          'binding',
          h,
        ),
        renderCompactBox(
          8,
          53,
          288,
          34,
          archiveTitle,
          archiveStatus,
          graph.nodes.archive1.tone,
          false,
          graph.hasMirror ? 'archive2' : 'archive1',
          h,
        ),
        renderCompactBox(
          368,
          9,
          304,
          34,
          'Camera Layer',
          graph.nodes.camera.statusLabel,
          graph.nodes.camera.tone,
          false,
          'camera',
          h,
        ),
        renderCompactBox(
          368,
          53,
          304,
          34,
          'Lease Boundary',
          graph.nodes.lease.statusLabel,
          graph.nodes.lease.tone,
          !graph.hasLeaseGate,
          'lease',
          h,
        ),
        h.g(
          [
            h.Class('graph-node'),
            h.OnClick(Message.SelectedGraphNode({ node: 'study' })),
          ],
          [
            h.rect([
              h.X('748'),
              h.Y('14'),
              h.Width('324'),
              h.Height('68'),
              h.Rx('3'),
              h.Ry('3'),
              h.Fill(fillForTone(graph.nodes.study.tone)),
              h.Stroke(strokeForTone(graph.nodes.study.tone)),
              h.StrokeWidth('1.3'),
            ]),
            h.circle([
              h.Cx('762'),
              h.Cy('35'),
              h.R('3.5'),
              h.Fill(strokeForTone(graph.nodes.study.tone)),
            ]),
            h.text(
              [
                h.Class('svg-node-title'),
                h.X('773'),
                h.Y('39'),
                h.Fill('#EFF3F5'),
                h.FontSize('12.5'),
              ],
              ['scienceWorkflow · 0 edits'],
            ),
            h.text(
              [
                h.Class('svg-node-sub'),
                h.X('762'),
                h.Y('59'),
                h.Fill('#8C9AA6'),
                h.FontSize('10.5'),
              ],
              [
                `SB-0001 · ${graph.engine === 'alchemy' ? 'Native Alchemy' : 'Manual Effect'} · ${graph.adapter === 'generated-distilled-sdk' ? 'Distilled SDK' : 'Fallback'}`,
              ],
            ),
          ],
        ),
      ],
    ),
  ])
}

export const apparatusGraphView = (model: Model, h: H) => {
  const graph = apparatusStateOf(model)
  const selectedId: GraphNodeId = Option.match(model.maybeSelectedNode, {
    onNone: () => 'study',
    onSome: id => id,
  })
  const selectedNode = graph.nodes[selectedId]
  const maybeOutputs = Option.flatMap(model.maybeSnapshot, snapshot => snapshot.maybeOutputs)
  const nodeIds: ReadonlyArray<GraphNodeId> = [
    'study',
    'binding',
    'camera',
    'lease',
    'archive1',
    'archive2',
  ]

  return h.div([h.Class('graph-panel')], [
    h.div([h.Class('graph-header')], [
      h.div([], [
        h.h3([], ['Interactive apparatus topology']),
        h.p([h.Class('muted')], [graph.summary]),
      ]),
      h.span([h.Class('status-tag')], [
        graph.engine === 'alchemy' ? 'Native Alchemy graph' : 'Manual Effect graph',
      ]),
    ]),
    h.div([h.Class('graph-layout')], [
      h.svg(
        [
          h.Class('apparatus-svg'),
          h.ViewBox('0 0 740 278'),
          h.Role('img'),
          h.AriaLabel(
            `Apparatus dependency graph for ${graph.profile} using ${graph.engine} and ${graph.adapter}. ${graph.summary}`,
          ),
        ],
        [
          h.line([
            h.X1('202'),
            h.Y1('59'),
            h.X2('262'),
            h.Y2('59'),
            h.Stroke(strokeForTone(graph.nodes.binding.tone)),
            h.StrokeWidth('1.5'),
          ]),
          h.path([
            h.D('M 456 59 L 486 59 L 486 118 L 516 118'),
            h.Fill('none'),
            h.Stroke(strokeForTone(graph.nodes.camera.tone)),
            h.StrokeWidth('1.5'),
          ]),
          h.line([
            h.X1('456'),
            h.Y1('137'),
            h.X2('516'),
            h.Y2('140'),
            h.Stroke(strokeForTone(graph.nodes.lease.tone)),
            h.StrokeWidth('1.3'),
            ...(graph.hasLeaseGate ? [] : [h.StrokeDasharray('4 4')]),
          ]),
          h.path([
            h.D('M 202 147 L 232 147 L 232 194 L 486 194 L 486 160 L 516 160'),
            h.Fill('none'),
            h.Stroke(strokeForTone(graph.nodes.archive1.tone)),
            h.StrokeWidth('1.5'),
          ]),
          h.path([
            h.D('M 202 231 L 496 231 L 496 176 L 516 176'),
            h.Fill('none'),
            h.Stroke(strokeForTone(graph.nodes.archive2.tone)),
            h.StrokeWidth(graph.hasMirror ? '1.5' : '1'),
            ...(graph.hasMirror ? [] : [h.StrokeDasharray('3 4')]),
          ]),
          h.text(
            [h.Class('svg-col-head'), h.X('16'), h.Y('15'), h.Fill('#8C9AA6'), h.FontSize('10')],
            ['Resources & outputs'],
          ),
          h.text(
            [h.Class('svg-col-head'), h.X('262'), h.Y('15'), h.Fill('#8C9AA6'), h.FontSize('10')],
            ['Runtime services & gates'],
          ),
          h.text(
            [h.Class('svg-col-head'), h.X('516'), h.Y('15'), h.Fill('#8C9AA6'), h.FontSize('10')],
            ['Invariant workflow'],
          ),
          renderSvgNode(graph.nodes.binding, 16, 26, 186, 66, selectedId === 'binding', false, h),
          renderSvgNode(graph.nodes.archive1, 16, 114, 186, 66, selectedId === 'archive1', false, h),
          renderSvgNode(
            graph.nodes.archive2,
            16,
            198,
            186,
            66,
            selectedId === 'archive2',
            !graph.hasMirror,
            h,
          ),
          renderSvgNode(graph.nodes.camera, 262, 26, 194, 66, selectedId === 'camera', false, h),
          renderSvgNode(
            graph.nodes.lease,
            262,
            104,
            194,
            66,
            selectedId === 'lease',
            !graph.hasLeaseGate,
            h,
          ),
          renderSvgNode(graph.nodes.study, 516, 94, 208, 96, selectedId === 'study', false, h),
        ],
      ),
      h.div([h.Class('graph-inspector-col')], [
        h.div([h.Class('graph-node-tabs'), h.Role('group'), h.AriaLabel('Inspect graph nodes')], [
          ...Array.map(nodeIds, id =>
            h.keyed('button')(
              id,
              [
                h.Type('button'),
                h.Class(`node-pill ${selectedId === id ? 'selected' : ''}`),
                h.AriaPressed(selectedId === id ? 'true' : 'false'),
                h.OnClick(Message.SelectedGraphNode({ node: id })),
              ],
              [graph.nodes[id].title],
            ),
          ),
        ]),
        h.div([h.Class('graph-inspector')], [
          h.div([h.Class('graph-inspector-head')], [
            h.strong([], [selectedNode.title]),
            h.span([h.Class(`node-status tone-${selectedNode.tone}`)], [selectedNode.statusLabel]),
          ]),
          h.p([h.Class('muted')], [selectedNode.detail]),
          h.p([h.Class('provenance-line')], [`Provenance: ${selectedNode.provenance}`]),
          Option.match(maybeOutputs, {
            onNone: () => h.empty,
            onSome: outputs =>
              h.dl([h.Class('inspector-outputs')], [
                h.dt([], ['Resolved binding']),
                h.dd([], [outputs.binding || 'released']),
                h.dt([], ['Archive paths']),
                h.dd([], [outputs.archives.join(', ') || 'none']),
                h.dt([], ['Engine / drift']),
                h.dd([], [
                  `${outputs.engine} · ${graph.driftDetected ? 'drift/miswire active' : outputs.released ? 'released' : 'nominal'}`,
                ]),
              ]),
          }),
        ]),
      ]),
    ]),
  ])
}
