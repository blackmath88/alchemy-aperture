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

// Pure state-projection function driving the interactive SVG Apparatus & Resource Graph Diagram.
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
          : Option.isSome(bindingAction)
            ? 'planned'
            : model.simulationReady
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

  const archiveTone = (
    actionOpt: Option.Option<string>,
    enabled: boolean,
  ): NodeTone =>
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
    ? 'Capability gate refused Pip-8 before planning or Alpaca dispatch.'
    : driftDetected
      ? 'InstrumentBinding drift or miswire active — inspect Preview plan and Apply to repair.'
      : isReleased
        ? `Managed markers released while retaining ${retainedCount} observation archive(s).`
        : Option.match(maybeObservation, {
            onNone: () =>
              isBound
                ? `Apparatus ready via ${model.engine === 'alchemy' ? 'native Alchemy' : 'manual Effect'}; exposure stays explicit.`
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
          'Consumes Camera and Archive services only. Identical code runs across personal, mirrored backup, institutional lease, Alchemy, manual Effect, and both Alpaca adapters.',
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
        subtitle: hasMirror ? 'personal-backup/mirror' : 'Enable alternate profile',
        statusLabel: archiveLabel(archive2Action, hasMirror),
        tone: archiveTone(archive2Action, hasMirror),
        provenance: 'Byte-identical mirror archive added without editing scienceWorkflow',
        detail:
          'Added solely by switching profile to Kestrel-30 / alternate. Alchemy plans Archive2 creation while scienceWorkflow stays untouched.',
      },
    },
  }
}

const strokeForTone = (tone: NodeTone): string =>
  Match.value(tone).pipe(
    Match.when('active', () => '#e4b66c'),
    Match.when('bound', () => '#8bd4c3'),
    Match.when('planned', () => '#6da6b8'),
    Match.when('drifted', () => '#f0a16a'),
    Match.when('blocked', () => '#f0a19a'),
    Match.when('released', () => '#9ca8b0'),
    Match.when('idle', () => '#445760'),
    Match.exhaustive,
  )

const fillForTone = (tone: NodeTone): string =>
  Match.value(tone).pipe(
    Match.when('active', () => '#272318'),
    Match.when('bound', () => '#172d2b'),
    Match.when('planned', () => '#16252f'),
    Match.when('drifted', () => '#302218'),
    Match.when('blocked', () => '#341e21'),
    Match.when('released', () => '#1b2429'),
    Match.when('idle', () => '#111b21'),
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
        h.Rx('6'),
        h.Ry('6'),
        h.Fill(fill),
        h.Stroke(selected ? '#e9ebe3' : stroke),
        h.StrokeWidth(selected ? '2.2' : '1.4'),
        ...(node.tone === 'planned' || node.tone === 'released'
          ? [h.StrokeDasharray('5 3')]
          : []),
      ]),
      h.circle([
        h.Cx(String(x + 14)),
        h.Cy(String(y + 18)),
        h.R('4'),
        h.Fill(stroke),
      ]),
      h.text(
        [
          h.X(String(x + 25)),
          h.Y(String(y + 22)),
          h.Fill('#e9ebe3'),
          h.FontSize('12'),
        ],
        [node.title],
      ),
      h.text(
        [
          h.X(String(x + 12)),
          h.Y(String(y + 40)),
          h.Fill('#a2b0b5'),
          h.FontSize('10'),
        ],
        [node.subtitle],
      ),
      h.text(
        [
          h.X(String(x + 12)),
          h.Y(String(y + 57)),
          h.Fill(stroke),
          h.FontSize('9.5'),
        ],
        [node.statusLabel],
      ),
    ],
  )
}

export const apparatusGraphView = (model: Model, h: H) => {
  const graph = apparatusStateOf(model)
  const selectedId: GraphNodeId = Option.match(model.maybeSelectedNode, {
    onNone: () => 'study',
    onSome: id => id,
  })
  const selectedNode = graph.nodes[selectedId]
  const nodeIds: ReadonlyArray<GraphNodeId> = [
    'study',
    'binding',
    'camera',
    'lease',
    'archive1',
    'archive2',
  ]

  return h.div([h.Class('graph-card')], [
    h.div([h.Class('graph-header')], [
      h.div([], [
        h.p([h.Class('badge engine')], [
          graph.engine === 'alchemy'
            ? '▰ LIVE RESOURCE GRAPH / NATIVE ALCHEMY'
            : '▰ LIVE RESOURCE GRAPH / MANUAL EFFECT',
        ]),
        h.h3([], ['Apparatus & dependency topology']),
      ]),
      h.p([h.Class('graph-summary')], [graph.summary]),
    ]),
    h.svg(
      [
        h.Class('apparatus-svg'),
        h.ViewBox('0 0 720 284'),
        h.Role('img'),
        h.AriaLabel(
          `Apparatus dependency graph for ${graph.profile} using ${graph.engine} and ${graph.adapter}. ${graph.summary}`,
        ),
      ],
      [
        // Edges: Resources -> Services -> scienceWorkflow (non-overlapping orthogonal routing)
        h.line([
          h.X1('198'),
          h.Y1('57'),
          h.X2('256'),
          h.Y2('57'),
          h.Stroke(strokeForTone(graph.nodes.binding.tone)),
          h.StrokeWidth('1.6'),
        ]),
        h.path([
          h.D('M 446 57 L 474 57 L 474 116 L 504 116'),
          h.Fill('none'),
          h.Stroke(strokeForTone(graph.nodes.camera.tone)),
          h.StrokeWidth('1.6'),
        ]),
        h.line([
          h.X1('446'),
          h.Y1('135'),
          h.X2('504'),
          h.Y2('138'),
          h.Stroke(strokeForTone(graph.nodes.lease.tone)),
          h.StrokeWidth('1.4'),
          ...(graph.hasLeaseGate ? [] : [h.StrokeDasharray('4 4')]),
        ]),
        h.path([
          h.D('M 198 147 L 226 147 L 226 194 L 474 194 L 474 160 L 504 160'),
          h.Fill('none'),
          h.Stroke(strokeForTone(graph.nodes.archive1.tone)),
          h.StrokeWidth('1.6'),
        ]),
        h.path([
          h.D('M 198 231 L 484 231 L 484 176 L 504 176'),
          h.Fill('none'),
          h.Stroke(strokeForTone(graph.nodes.archive2.tone)),
          h.StrokeWidth(graph.hasMirror ? '1.6' : '1'),
          ...(graph.hasMirror ? [] : [h.StrokeDasharray('3 4')]),
        ]),
        // Column headers
        h.text([h.X('16'), h.Y('14'), h.Fill('#81949c'), h.FontSize('9.5')], ['RESOURCES & OUTPUTS']),
        h.text([h.X('256'), h.Y('14'), h.Fill('#81949c'), h.FontSize('9.5')], ['RUNTIME SERVICES & GATES']),
        h.text([h.X('504'), h.Y('14'), h.Fill('#81949c'), h.FontSize('9.5')], ['INVARIANT WORKFLOW']),
        // Nodes
        renderSvgNode(graph.nodes.binding, 16, 24, 182, 66, selectedId === 'binding', false, h),
        renderSvgNode(graph.nodes.archive1, 16, 114, 182, 66, selectedId === 'archive1', false, h),
        renderSvgNode(
          graph.nodes.archive2,
          16,
          198,
          182,
          66,
          selectedId === 'archive2',
          !graph.hasMirror,
          h,
        ),
        renderSvgNode(graph.nodes.camera, 256, 24, 190, 66, selectedId === 'camera', false, h),
        renderSvgNode(
          graph.nodes.lease,
          256,
          104,
          190,
          66,
          selectedId === 'lease',
          !graph.hasLeaseGate,
          h,
        ),
        renderSvgNode(graph.nodes.study, 504, 94, 200, 96, selectedId === 'study', false, h),
      ],
    ),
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
    ]),
  ])
}
