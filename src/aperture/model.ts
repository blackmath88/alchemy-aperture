import { Array, Option, Schema } from 'effect'
import { defineTaggedUnion } from 'foldkit/schema'
import { mean, standardDeviation, sum } from 'simple-statistics'

// MODEL
export const Profile = Schema.Literals(['personal', 'personal-backup', 'blocked', 'institution'])
export type Profile = typeof Profile.Type

export const EngineMode = Schema.Literals(['alchemy', 'manual-effect'])
export type EngineMode = typeof EngineMode.Type

export const SdkAdapter = Schema.Literals(['generated-distilled-sdk', 'handwritten-alpaca'])
export type SdkAdapter = typeof SdkAdapter.Type

export const Action = Schema.Literals([
  'state',
  'plan',
  'apply',
  'observe',
  'reset',
  'acquire',
  'revoke',
  'drift',
  'release',
  'miswire',
  'compare',
])
export type Action = typeof Action.Type

export const GraphNodeId = Schema.Literals([
  'study',
  'binding',
  'camera',
  'lease',
  'archive1',
  'archive2',
])
export type GraphNodeId = typeof GraphNodeId.Type

export const ViewMode = defineTaggedUnion({
  ObservingWorkspace: {},
  InfrastructureResearch: {},
})
export type ViewMode = typeof ViewMode.Type

export const RequestPhase = defineTaggedUnion({
  Idle: {},
  Working: { action: Action },
  Failed: { detail: Schema.String },
})
export type RequestPhase = typeof RequestPhase.Type

export const Observation = Schema.Struct({
  runId: Schema.String,
  exposureStart: Schema.String,
  duration: Schema.Number,
  maxadu: Schema.Number,
  width: Schema.Number,
  height: Schema.Number,
  archive: Schema.String,
  adapter: Schema.optional(SdkAdapter),
  engine: Schema.optional(EngineMode),
  archivesWritten: Schema.optional(Schema.Number),
})
export type Observation = typeof Observation.Type

export const Analysis = Schema.Struct({
  times: Schema.Array(Schema.Number),
  magnitudes: Schema.Array(Schema.Number),
  errors: Schema.Array(Schema.Number),
  residualHours: Schema.Number,
  sigmaHours: Schema.Number,
  timeStandard: Schema.String,
  method: Schema.String,
})
export type Analysis = typeof Analysis.Type

export const Event = Schema.Struct({
  kind: Schema.String,
  detail: Schema.String,
})
export type Event = typeof Event.Type

export const Resource = Schema.Struct({
  id: Schema.String,
  action: Schema.String,
})
export type Resource = typeof Resource.Type

export const StackOutputs = Schema.Struct({
  binding: Schema.String,
  archives: Schema.Array(Schema.String),
  profile: Profile,
  engine: EngineMode,
  released: Schema.Boolean,
})
export type StackOutputs = typeof StackOutputs.Type

export const LeaseStatus = Schema.Struct({
  state: Schema.Literals(['vacant', 'active', 'expired', 'revoked']),
  holder: Schema.NullOr(Schema.String),
  expiresAt: Schema.NullOr(Schema.Number),
  remainingMs: Schema.Number,
  revoked: Schema.Boolean,
  coordinator: Schema.String,
})
export type LeaseStatus = typeof LeaseStatus.Type

export const ComparisonSummary = Schema.Struct({
  profile: Schema.String,
  workflowChanges: Schema.Number,
  alchemyPlanActions: Schema.Array(Resource),
  manualEffectFiles: Schema.Number,
  driftDetection: Schema.String,
  statePersistence: Schema.String,
})
export type ComparisonSummary = typeof ComparisonSummary.Type

export const WireResponse = Schema.Struct({
  mode: Schema.String,
  status: Schema.String,
  events: Schema.Array(Event),
  resources: Schema.Array(Resource),
  engine: Schema.optional(EngineMode),
  adapter: Schema.optional(SdkAdapter),
  outputs: Schema.optional(StackOutputs),
  leaseStatus: Schema.optional(LeaseStatus),
  driftDetected: Schema.optional(Schema.Boolean),
  retainedArchives: Schema.optional(Schema.Array(Schema.String)),
  comparison: Schema.optional(ComparisonSummary),
  analysis: Schema.optional(Analysis),
  observation: Schema.optional(Observation),
  error: Schema.optional(Schema.String),
  lease: Schema.optional(
    Schema.Struct({
      holder: Schema.String,
      token: Schema.String,
      expiresAt: Schema.Number,
    }),
  ),
})
export type WireResponse = typeof WireResponse.Type

export const Snapshot = Schema.Struct({
  mode: Schema.String,
  status: Schema.String,
  engine: EngineMode,
  adapter: SdkAdapter,
  events: Schema.Array(Event),
  resources: Schema.Array(Resource),
  driftDetected: Schema.Boolean,
  retainedArchives: Schema.Array(Schema.String),
  maybeOutputs: Schema.Option(StackOutputs),
  maybeLeaseStatus: Schema.Option(LeaseStatus),
  maybeComparison: Schema.Option(ComparisonSummary),
  maybeAnalysis: Schema.Option(Analysis),
  maybeObservation: Schema.Option(Observation),
  maybeError: Schema.Option(Schema.String),
})
export type Snapshot = typeof Snapshot.Type

export const snapshotOf = (wire: WireResponse): Snapshot => ({
  mode: wire.mode,
  status: wire.status,
  engine: wire.engine ?? 'alchemy',
  adapter: wire.adapter ?? 'generated-distilled-sdk',
  events: wire.events,
  resources: wire.resources,
  driftDetected: wire.driftDetected ?? false,
  retainedArchives: wire.retainedArchives ?? [],
  maybeOutputs: Option.fromUndefinedOr(wire.outputs),
  maybeLeaseStatus: Option.fromUndefinedOr(wire.leaseStatus),
  maybeComparison: Option.fromUndefinedOr(wire.comparison),
  maybeAnalysis: Option.fromUndefinedOr(wire.analysis),
  maybeObservation: Option.fromUndefinedOr(wire.observation),
  maybeError: Option.fromUndefinedOr(wire.error),
})

export const Model = Schema.Struct({
  viewMode: ViewMode,
  profile: Profile,
  engine: EngineMode,
  adapter: SdkAdapter,
  phase: RequestPhase,
  requestId: Schema.Number,
  maybeSnapshot: Schema.Option(Snapshot),
  maybeFailure: Schema.Option(Schema.String),
  maybeSelectedNode: Schema.Option(GraphNodeId),
  leaseRemainingSeconds: Schema.Number,
  simulationReady: Schema.Boolean,
  syntheticPreviewOpen: Schema.Boolean,
})
export type Model = typeof Model.Type

export const initialModel: Model = {
  viewMode: ViewMode.ObservingWorkspace(),
  profile: 'personal',
  engine: 'alchemy',
  adapter: 'generated-distilled-sdk',
  phase: RequestPhase.Idle(),
  requestId: 0,
  maybeSnapshot: Option.none(),
  maybeFailure: Option.none(),
  maybeSelectedNode: Option.some('study'),
  leaseRemainingSeconds: 0,
  simulationReady: false,
  syntheticPreviewOpen: false,
}

// Deterministic browser-safe synthetic SB-0001 eclipse curve (separate from simulator pixels).
const syntheticTemplate = (t: number, shift: number): number =>
  12 + 0.4 * Math.exp(-(((t - shift) / 0.3) ** 2) / 2)

const shiftGrid: ReadonlyArray<number> = Array.makeBy(161, i => (i - 80) * 0.005)

const fitSyntheticShift = (
  times: ReadonlyArray<number>,
  magnitudes: ReadonlyArray<number>,
): number =>
  Array.reduce(
    shiftGrid,
    { shift: 0, score: Infinity },
    (best, shift) => {
      const score = sum(
        Array.map(times, (t, i) => ((magnitudes[i] ?? 12) - syntheticTemplate(t, shift)) ** 2),
      )
      return score < best.score ? { shift, score } : best
    },
  ).shift

export const computeSyntheticPreview = (): Analysis => {
  const times = Array.makeBy(81, i => (i - 40) * 0.05)
  const magnitudes = Array.map(
    times,
    (t, i) => syntheticTemplate(t, 0.15) + 0.007 * Math.sin(i * 2.399),
  )
  const residualHours = fitSyntheticShift(times, magnitudes)
  const residuals = Array.map(
    times,
    (t, i) => (magnitudes[i] ?? 12) - syntheticTemplate(t, residualHours),
  )
  const center = mean(residuals)
  const trials = Array.makeBy(200, trial => {
    const resampled = Array.map(times, (t, i) => {
      const block = Math.floor(i / 5)
      const start = ((trial + 1) * 1103515245 + (block + 1) * 12345) >>> 0
      const sampleIndex = ((start % residuals.length) + (i % 5)) % residuals.length
      return syntheticTemplate(t, residualHours) + (residuals[sampleIndex] ?? 0) - center
    })
    return fitSyntheticShift(times, resampled)
  })
  return {
    times,
    magnitudes,
    errors: Array.map(times, () => 0.01),
    residualHours,
    sigmaHours: Math.max(0.005 / Math.sqrt(12), standardDeviation(trials)),
    timeStandard:
      'Synthetic relative hours from fictional T0; no UTC/TDB or barycentric conversion',
    method:
      'Known-template least squares; deterministic 5-sample residual block bootstrap (200 replicates), illustrative 1-sigma; coverage not calibrated',
  }
}
