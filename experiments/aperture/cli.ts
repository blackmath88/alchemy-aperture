import { Effect, Schema } from 'effect'
import { Profile, SdkAdapter } from './model.ts'
import {
  composeWithOutputs,
  introduceDrift,
  introduceMiswire,
  preparePlainEffect,
} from './infra.ts'
import { observe } from './workflow.ts'

const profile = Schema.decodeUnknownSync(Profile)(process.argv[3] ?? 'personal')
const adapterFlag = process.argv.find(arg => arg.startsWith('--adapter='))?.slice('--adapter='.length)
const adapter = adapterFlag
  ? Schema.decodeUnknownSync(SdkAdapter)(adapterFlag)
  : 'generated-distilled-sdk'
const emit = (event: unknown) => console.log(JSON.stringify(event))
const command = process.argv[2]

const program: Effect.Effect<unknown, unknown> =
  command === 'plain'
    ? preparePlainEffect(profile, emit)
    : command === 'observe'
      ? observe(profile, emit, undefined, { adapter })
      : command === 'release'
        ? composeWithOutputs(profile, true, emit, true)
        : command === 'plan'
          ? composeWithOutputs(profile, false, emit)
          : command === 'drift'
            ? introduceDrift(profile, emit)
            : command === 'miswire'
              ? introduceMiswire(profile, emit)
              : Effect.fail(
                  new Error(
                    'Use plan, plain, observe, drift, miswire, or release. Apply through the reviewed UI plan.',
                  ),
                )

console.log(JSON.stringify(await Effect.runPromise(program)))
