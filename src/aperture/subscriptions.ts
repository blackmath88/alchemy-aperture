import { Schema, Stream } from 'effect'
import { Subscription } from 'foldkit'
import { Message } from './message'
import { type Model } from './model'

// SUBSCRIPTION
export const subscriptions = Subscription.make<Model, Message>()(entry => ({
  leaseCountdown: entry(
    { isCounting: Schema.Boolean },
    {
      modelToDependencies: model => ({
        isCounting: model.leaseRemainingSeconds > 0,
      }),
      dependenciesToStream: ({ isCounting }) =>
        isCounting
          ? Stream.tick('1 second').pipe(Stream.map(() => Message.TickedLeaseClock()))
          : Stream.empty,
    },
  ),
}))
