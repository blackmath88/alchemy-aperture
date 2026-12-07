import { Effect, Schema } from 'effect'
import { Profile } from './model.ts'
import { compose, preparePlainEffect } from './infra.ts'
import { observe } from './workflow.ts'
const profile = Schema.decodeUnknownSync(Profile)(process.argv[3] ?? 'personal')
const emit = (event: unknown) => console.log(JSON.stringify(event))
const command = process.argv[2]
const program: Effect.Effect<unknown, unknown> = command === 'plain' ? preparePlainEffect(profile)
  : command === 'observe' ? observe(profile, emit)
  : command === 'release' ? compose(profile, true, emit, true)
  : command === 'plan' ? compose(profile, false, emit)
  : Effect.fail(new Error('Use plan, plain, observe, or release. Apply through the reviewed UI plan.'))
console.log(JSON.stringify(await Effect.runPromise(program)))
