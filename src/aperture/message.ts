import { Schema } from 'effect'
import { defineMessageUnion } from 'foldkit/message'
import { Action, EngineMode, GraphNodeId, Profile, SdkAdapter, Snapshot } from './model'

// MESSAGE
export const Message = defineMessageUnion({
  SelectedProfile: { profile: Profile },
  SelectedEngine: { engine: EngineMode },
  SelectedAdapter: { adapter: SdkAdapter },
  SelectedGraphNode: { node: GraphNodeId },
  ClickedAction: { action: Action },
  SucceededRequest: { requestId: Schema.Number, snapshot: Snapshot },
  FailedRequest: { requestId: Schema.Number, detail: Schema.String },
  TickedLeaseClock: {},
  ClickedSimulation: {},
  ClickedSyntheticPreview: {},
})
export type Message = typeof Message.Type
