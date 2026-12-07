import { Option, Schema } from 'effect'

// THE WORLD — desired state, actual state, plan, apply.
//
// SIMULATION: a browser-local stand-in for a provider's reconcile loop. No
// Alchemy provider runs and no cloud API is called. Events are labelled as
// simulated wherever they are shown.

export const World = Schema.Struct({
  storage: Schema.Boolean,
  binding: Schema.Boolean,
})
export type World = typeof World.Type

export const seedWorld: World = { storage: false, binding: false }

export const Change = Schema.Literals(['create storage', 'attach binding', 'detach binding', 'delete storage', 'unchanged'])
export type Change = typeof Change.Type

export const TraceEvent = Schema.Struct({
  component: Schema.Literals(['recipe', 'layer', 'planner', 'approval', 'provider', 'state', 'runtime', 'domain', 'agent', 'stage', 'spectrum']),
  kind: Schema.Literals(['observed', 'state-changed', 'failed']),
  detail: Schema.String,
})
export type TraceEvent = typeof TraceEvent.Type

export const Plan = Schema.Struct({
  before: World,
  desired: World,
  changes: Schema.Array(Change),
})
export type Plan = typeof Plan.Type

export const sameWorld = (a: World, b: World): boolean =>
  a.storage === b.storage && a.binding === b.binding

// Simulated dependency order: detach before delete; create before attach.
export const planOf = (before: World, desired: World): Plan => {
  const changes: Array<Change> = []
  if (before.binding && !desired.binding) changes.push('detach binding')
  if (!before.storage && desired.storage) changes.push('create storage')
  if (!before.binding && desired.binding) changes.push('attach binding')
  if (before.storage && !desired.storage) changes.push('delete storage')
  if (changes.length === 0) changes.push('unchanged')
  return { before, desired, changes }
}

export const event = (
  component: TraceEvent['component'],
  kind: TraceEvent['kind'],
  detail: string,
): TraceEvent => ({ component, kind, detail })

export const applyPlan = (
  actual: World,
  desired: World,
  maybePlan: Option.Option<Plan>,
  approved: boolean,
): { actual: World; events: ReadonlyArray<TraceEvent> } => {
  if (Option.isNone(maybePlan) || !sameWorld(actual, maybePlan.value.before) || !sameWorld(desired, maybePlan.value.desired)) {
    return { actual, events: [event('planner', 'failed', 'Missing or stale plan. Preview again.')] }
  }
  if (!approved) {
    return { actual, events: [event('provider', 'failed', 'Permission denied. No resource changed.')] }
  }
  if (desired.binding && !desired.storage) {
    return { actual, events: [event('planner', 'failed', 'Binding requires storage. No resource changed.')] }
  }
  const plan = maybePlan.value
  return {
    actual: desired,
    events: [
      event('approval', 'observed', 'Simulated approval given for this exact preview.'),
      ...plan.changes.map(change => event('provider', change === 'unchanged' ? 'observed' : 'state-changed', change)),
      event('runtime', 'observed', desired.binding ? 'Simulated runtime has a storage binding.' : 'Simulated runtime has no storage binding.'),
    ],
  }
}

// RUN TIME — a request reaches the deployed worker.
// The worker can reach storage only through a binding that was attached at
// deploy time. Without it the handler fails with a typed error.

export const BindingMissing = 'BindingMissing'

export const handleRequest = (actual: World): ReadonlyArray<TraceEvent> =>
  actual.binding && actual.storage
    ? [
        event('runtime', 'observed', 'GET /wishes/w1 reached the worker (simulated).'),
        event('runtime', 'observed', 'env.Wishes.get("w1") through the binding → 200 Brass telescope.'),
      ]
    : [
        event('runtime', 'observed', 'GET /wishes/w1 reached the worker (simulated).'),
        event('runtime', 'failed', `${BindingMissing}: the worker has no storage binding → 500. Nothing was provisioned at run time.`),
      ]
