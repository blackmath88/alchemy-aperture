import { Effect, Layer, Schema } from 'effect'
import * as fs from 'node:fs/promises'
import path from 'node:path'
import { createHash } from 'node:crypto'
import * as NodeServices from '@effect/platform-node/NodeServices'
import * as NodeCrypto from '@effect/platform-node/NodeCrypto'
import { Stack } from 'alchemy/Stack'
import { Resource } from 'alchemy/Resource'
import * as Provider from 'alchemy/Provider'
import { localState } from 'alchemy/State'
import { AlchemyContext } from 'alchemy/AlchemyContext'
import { Stage } from 'alchemy/Stage'
import * as Plan from 'alchemy/Plan'
import * as Apply from 'alchemy/Apply'
import { onEvent } from 'alchemy/Events'
import { provideFreshArtifactStore } from 'alchemy/Artifacts'
import { isResolved } from 'alchemy/Diff'
import {
  Binding,
  StackOutputs,
  fit,
  io,
  LabError,
  type Profile,
  type Event,
} from './model.ts'
import { inventoryAt, type InventoryOptions } from './alpaca.ts'

export const runtime = path.resolve('.aperture-runtime')

export interface RuntimeOptions {
  readonly runtimeDir?: string
  readonly inventory?: InventoryOptions
}

const resolveRuntime = (options?: RuntimeOptions) => path.resolve(options?.runtimeDir ?? runtime)
const profileRoot = (profile: Profile, options?: RuntimeOptions) =>
  path.join(resolveRuntime(options), profile)

export const archivePaths = (profile: Profile, options?: RuntimeOptions) =>
  profile === 'personal-backup'
    ? [path.join(profileRoot(profile, options), 'archive'), path.join(profileRoot(profile, options), 'mirror')]
    : [path.join(profileRoot(profile, options), 'archive')]

export const bindingPath = (profile: Profile, options?: RuntimeOptions) =>
  path.join(profileRoot(profile, options), 'binding.json')

export const outputsPath = (profile: Profile, options?: RuntimeOptions) =>
  path.join(profileRoot(profile, options), 'outputs.json')

type Props = { file: string; content: string; directory: boolean }
interface LocalRecord extends Resource<'Aperture.LocalRecord', Props, Props> {}
const LocalRecord = Resource<LocalRecord>('Aperture.LocalRecord')

const read = (file: string) =>
  io(async () => {
    try {
      return await fs.readFile(file, 'utf8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
        return undefined
      }
      throw e
    }
  })

export const safePath = async (file: string, runtimeDir = runtime) => {
  const base = path.resolve(runtimeDir)
  if (!file.startsWith(base + path.sep)) {
    throw new Error('Path outside APERTURE runtime')
  }
  const parts = path.relative(path.dirname(base), file).split(path.sep)
  await parts.reduce(async (prior, part) => {
    const parent = await prior
    const current = path.join(parent, part)
    try {
      if ((await fs.lstat(current)).isSymbolicLink()) {
        throw new Error('Symlink in managed path')
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw e
      }
    }
    return current
  }, Promise.resolve(path.dirname(base)))
}

const makeWrite = (runtimeDir: string) => (props: Props) =>
  io(async () => {
    await safePath(props.file, runtimeDir)
    try {
      const previous = JSON.parse(await fs.readFile(props.file, 'utf8'))
      if (previous.owner && previous.owner !== 'aperture-v1') {
        throw new Error('Foreign ownership; refusing overwrite')
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && !(e instanceof SyntaxError)) {
        throw e
      }
    }
    await fs.mkdir(path.dirname(props.file), { recursive: true })
    await fs.writeFile(props.file + '.tmp', props.content)
    await fs.rename(props.file + '.tmp', props.file)
    return props
  })

const makeProvider = (runtimeDir: string) => {
  const write = makeWrite(runtimeDir)
  return Provider.succeed(LocalRecord, {
    list: () => Effect.succeed([]),
    read: ({ olds }) =>
      read(olds.file).pipe(
        Effect.map(content => (content === undefined ? undefined : { ...olds, content })),
      ),
    diff: ({ news }) =>
      Effect.gen(function* () {
        if (!isResolved(news)) {
          return { action: 'update' as const }
        }
        const content = yield* read(news.file)
        return { action: content === news.content ? ('noop' as const) : ('update' as const) }
      }),
    reconcile: ({ news }) => write(news),
    delete: ({ output }) =>
      io(async () => {
        if (output) {
          await safePath(output.file, runtimeDir)
          const content = await fs.readFile(output.file, 'utf8').catch(() => undefined)
          if (content !== undefined) {
            try {
              const parsed = JSON.parse(content)
              if (parsed.owner !== 'aperture-v1') {
                throw new Error('Foreign ownership; refusing delete')
              }
            } catch (err) {
              if (!(err instanceof SyntaxError)) {
                throw err
              }
            }
          }
          await fs.rm(output.file, { force: true })
        }
      }),
  })
}

const records = (profile: Profile, binding: Binding, options?: RuntimeOptions): Array<Props> => [
  { file: bindingPath(profile, options), content: JSON.stringify(binding, null, 2), directory: false },
  ...archivePaths(profile, options).map(dir => ({
    file: path.join(dir, '.aperture-owned.json'),
    content: JSON.stringify({ owner: 'aperture-v1', purpose: 'synthetic observation archive' }),
    directory: true,
  })),
]

export const snapshot = (profile: Profile, resolved?: Binding, options?: RuntimeOptions) =>
  Effect.gen(function* () {
    const currentInventory = resolved ?? (yield* inventoryAt(options?.inventory))
    return yield* io(async () => {
      const files = [
        bindingPath(profile, options),
        ...archivePaths(profile, options).map(p => path.join(p, '.aperture-owned.json')),
      ]
      const values = await Promise.all(
        files.map(async file => {
          try {
            return await fs.readFile(file, 'utf8')
          } catch {
            return null
          }
        }),
      )
      return createHash('sha256')
        .update(JSON.stringify({ values, currentInventory }))
        .digest('hex')
    })
  })

export interface ComposeResult {
  readonly resources: Array<{ id: string; action: string }>
  readonly outputs: StackOutputs | undefined
}

export const composeWithOutputs = (
  profile: Profile,
  apply: boolean,
  emit: (e: Event) => void,
  release = false,
  expectedSnapshot?: string,
  options?: RuntimeOptions,
): Effect.Effect<ComposeResult, unknown> => {
  const runtimeDir = resolveRuntime(options)
  const provider = makeProvider(runtimeDir)
  const write = makeWrite(runtimeDir)

  return Effect.gen(function* () {
    yield* fit(profile)
    const binding = yield* inventoryAt(options?.inventory)
    if (
      expectedSnapshot !== undefined &&
      expectedSnapshot !== (yield* snapshot(profile, binding, options))
    ) {
      return yield* Effect.fail(
        new LabError({ message: 'Reviewed inventory or preparation changed; plan again.' }),
      )
    }
    const stack = Stack(
      'aperture-v1',
      { providers: provider, state: localState() },
      Effect.gen(function* () {
        const created = yield* Effect.forEach(
          release ? [] : records(profile, binding, options),
          (props, index) =>
            LocalRecord(index === 0 ? 'InstrumentBinding' : `Archive${index}`, props),
        )
        return {
          binding: created[0]?.file ?? '',
          archives: archivePaths(profile, options),
          profile,
          released: release,
        }
      }),
    )
    const compiled = yield* stack
    return yield* Effect.gen(function* () {
      const plan = yield* Plan.make(compiled)
      const resources = [
        ...Object.entries(plan.resources).map(([id, resource]) => ({
          id,
          action: resource.action,
        })),
        ...Object.entries(plan.deletions).flatMap(([id, deletion]) =>
          deletion ? [{ id, action: deletion.action }] : [],
        ),
      ]
      if (!apply) {
        return { resources, outputs: undefined }
      }
      const applied = (yield* Apply.apply(plan)) as {
        binding: string
        archives: ReadonlyArray<string>
        profile: Profile
        released: boolean
      }
      const outputs = StackOutputs.make({
        binding: applied.binding,
        archives: [...applied.archives],
        profile: applied.profile,
        engine: 'alchemy',
        released: applied.released,
      })
      yield* write({
        file: outputsPath(profile, options),
        content: JSON.stringify({ owner: 'aperture-v1', ...outputs }, null, 2),
        directory: false,
      })
      emit({
        kind: 'alchemy-outputs',
        detail: `Resolved Alchemy Outputs: binding=${outputs.binding || '(released)'}, archives=${outputs.archives.length}, released=${outputs.released}`,
      })
      return { resources, outputs }
    }).pipe(provideFreshArtifactStore, Effect.provideContext(compiled.services))
  }).pipe(
    Effect.scoped,
    onEvent(event =>
      Effect.sync(() => emit({ kind: 'actual-local-alchemy', detail: JSON.stringify(event) })),
    ),
    Effect.provideService(Stage, profile),
    Effect.provideService(AlchemyContext, {
      dotAlchemy: path.join(runtimeDir, 'alchemy'),
      dev: false,
      adopt: false,
    }),
    Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
  )
}

export const compose = (
  profile: Profile,
  apply: boolean,
  emit: (e: Event) => void,
  release = false,
  expectedSnapshot?: string,
  options?: RuntimeOptions,
) =>
  composeWithOutputs(profile, apply, emit, release, expectedSnapshot, options).pipe(
    Effect.map(result => result.resources),
  )

export const loadOutputs = (profile: Profile, options?: RuntimeOptions) =>
  Effect.gen(function* () {
    const raw = yield* read(outputsPath(profile, options))
    if (raw === undefined) {
      return undefined
    }
    return yield* Schema.decodeUnknownEffect(StackOutputs)(JSON.parse(raw)).pipe(
      Effect.mapError(e => new LabError({ message: `Invalid stack outputs: ${String(e)}` })),
    )
  })

export const loadBinding = (profile: Profile, options?: RuntimeOptions) =>
  Effect.gen(function* () {
    yield* fit(profile)
    const outputs = yield* loadOutputs(profile, options).pipe(
      Effect.catch(() => Effect.succeed(undefined)),
    )
    const targetFile =
      outputs && !outputs.released && outputs.binding.length > 0
        ? outputs.binding
        : bindingPath(profile, options)
    const data = yield* read(targetFile)
    return yield* Schema.decodeUnknownEffect(Binding)(
      data === undefined ? undefined : JSON.parse(data),
    )
  })

export const listRetainedArchives = (profile: Profile, options?: RuntimeOptions) =>
  io(async () => {
    const found: Array<string> = []
    for (const dir of archivePaths(profile, options)) {
      const entries = await fs.readdir(dir).catch(() => [])
      for (const entry of entries) {
        if (entry.endsWith('.json') && entry !== '.aperture-owned.json') {
          found.push(path.join(path.basename(dir), entry))
        }
      }
    }
    return found.sort()
  })

// Test-owned drift injection: modifies the owned binding file inside .aperture-runtime
// while preserving owner='aperture-v1' so Alchemy plan detects 'update' and apply repairs it.
export const introduceDrift = (
  profile: Profile,
  emit: (e: Event) => void,
  options?: RuntimeOptions,
) =>
  Effect.gen(function* () {
    yield* fit(profile)
    const runtimeDir = resolveRuntime(options)
    const file = bindingPath(profile, options)
    const existing = yield* read(file)
    if (existing === undefined) {
      return yield* new LabError({
        message: 'Apply the apparatus first before introducing test-owned drift.',
      })
    }
    const drifted = JSON.stringify(
      {
        owner: 'aperture-v1',
        drifted: true,
        note: 'Test-owned drift injected into InstrumentBinding; run Preview plan then Apply to repair.',
      },
      null,
      2,
    )
    yield* makeWrite(runtimeDir)({ file, content: drifted, directory: false })
    emit({
      kind: 'drift-injected',
      detail: `Injected test-owned drift into ${profile}/binding.json. Preview plan will report InstrumentBinding update.`,
    })
    return { driftedFile: file }
  })

// Negative control: writes a syntactically valid binding with a wrong cameraId
// so runtime observation refuses execution before StartExposure.
export const introduceMiswire = (
  profile: Profile,
  emit: (e: Event) => void,
  options?: RuntimeOptions,
) =>
  Effect.gen(function* () {
    yield* fit(profile)
    const runtimeDir = resolveRuntime(options)
    const file = bindingPath(profile, options)
    const existing = yield* read(file)
    if (existing === undefined) {
      return yield* new LabError({
        message: 'Apply the apparatus first before injecting a wrong-binding negative control.',
      })
    }
    const parsed = yield* Schema.decodeUnknownEffect(Binding)(JSON.parse(existing)).pipe(
      Effect.mapError(e => new LabError({ message: `Cannot miswire invalid binding: ${String(e)}` })),
    )
    const miswired = Binding.make({
      ...parsed,
      cameraId: '00000000-0000-4000-8000-miswired0000',
    })
    yield* makeWrite(runtimeDir)({
      file,
      content: JSON.stringify(miswired, null, 2),
      directory: false,
    })
    emit({
      kind: 'negative-control',
      detail: `Injected wrong cameraId binding into ${profile}/binding.json. Observation must refuse before exposure.`,
    })
    return miswired
  })

export const preparePlainEffect = (
  profile: Profile,
  emit: (e: Event) => void = () => {},
  options?: RuntimeOptions,
) =>
  Effect.gen(function* () {
    yield* fit(profile)
    const runtimeDir = resolveRuntime(options)
    const write = makeWrite(runtimeDir)
    const binding = yield* inventoryAt(options?.inventory)
    const desired = records(profile, binding, options)
    yield* Effect.forEach(desired, write)
    const outputs = StackOutputs.make({
      binding: bindingPath(profile, options),
      archives: archivePaths(profile, options),
      profile,
      engine: 'manual-effect',
      released: false,
    })
    yield* write({
      file: outputsPath(profile, options),
      content: JSON.stringify({ owner: 'aperture-v1', ...outputs }, null, 2),
      directory: false,
    })
    emit({
      kind: 'manual-effect',
      detail: `Prepared ${desired.length} local files directly via manual Effect (no persisted plan/diff state).`,
    })
    return { binding, outputs }
  })
