import { Context, Effect, Schema } from 'effect'

export const Profile = Schema.Literals(['personal', 'personal-backup', 'blocked', 'institution'])
export type Profile = typeof Profile.Type

export const EngineMode = Schema.Literals(['alchemy', 'manual-effect'])
export type EngineMode = typeof EngineMode.Type

export const SdkAdapter = Schema.Literals(['generated-distilled-sdk', 'handwritten-alpaca'])
export type SdkAdapter = typeof SdkAdapter.Type

export const ActionKind = Schema.Literals([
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
export type ActionKind = typeof ActionKind.Type

export const Action = Schema.Struct({
  action: ActionKind,
  profile: Profile,
  engine: Schema.optional(EngineMode),
  adapter: Schema.optional(SdkAdapter),
  holder: Schema.optional(Schema.String),
  token: Schema.optional(Schema.String),
})
export type Action = typeof Action.Type

export const disclaimer = 'SYNTHETIC - not for AAVSO/O-C submission'

export class LabError extends Schema.TaggedError<LabError>()('LabError', {
  message: Schema.String,
}) {}

export const io = <A>(f: () => Promise<A>) =>
  Effect.tryPromise({ try: f, catch: e => new LabError({ message: String(e) }) })

export const fit = (profile: Profile) =>
  profile === 'blocked'
    ? Effect.fail(
        new LabError({
          message: 'BLOCKED: Pip-8 lacks the required V filter. No execution permitted.',
        }),
      )
    : Effect.succeed({ instrument: 'Kestrel-30', filter: 'V', target: 'SB-0001' })

const LoopbackEndpoint = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^http:\/\/(?:127\.0\.0\.1|localhost):\d{4,5}$/)),
)

export const Binding = Schema.Struct({
  owner: Schema.Literal('aperture-v1'),
  instrument: Schema.Literal('Kestrel-30'),
  endpoint: LoopbackEndpoint,
  camera: Schema.Number,
  telescope: Schema.Number,
  filterwheel: Schema.Number,
  cameraId: Schema.String,
  telescopeId: Schema.String,
  filterwheelId: Schema.String,
})
export type Binding = typeof Binding.Type

export const StackOutputs = Schema.Struct({
  binding: Schema.String,
  archives: Schema.Array(Schema.String),
  profile: Profile,
  engine: EngineMode,
  released: Schema.Boolean,
})
export type StackOutputs = typeof StackOutputs.Type

export type Frame = {
  exposureStart: string
  duration: number
  maxadu: number
  width: number
  height: number
  pixels: ReadonlyArray<ReadonlyArray<number>>
}

export class Camera extends Context.Service<
  Camera,
  { capture: Effect.Effect<Frame, LabError> }
>()('aperture/Camera') {}

export class Archive extends Context.Service<
  Archive,
  { save: (runId: string, frame: Frame) => Effect.Effect<string, LabError> }
>()('aperture/Archive') {}

export type Event = { kind: string; detail: string }
