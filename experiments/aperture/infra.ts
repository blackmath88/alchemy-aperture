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
import { Binding, fit, io, LabError, type Profile, type Event } from './model.ts'
import { inventory } from './alpaca.ts'
export const runtime = path.resolve('.aperture-runtime')
const root = (profile: Profile) => path.join(runtime, profile)
export const archivePaths = (profile: Profile) => profile === 'personal-backup' ? [path.join(root(profile), 'archive'), path.join(root(profile), 'mirror')] : [path.join(root(profile), 'archive')]
export const bindingPath = (profile: Profile) => path.join(root(profile), 'binding.json')
type Props = { file: string; content: string; directory: boolean }
interface LocalRecord extends Resource<'Aperture.LocalRecord', Props, Props> {}
const LocalRecord = Resource<LocalRecord>('Aperture.LocalRecord')
const read = (file: string) => io(async () => { try { return await fs.readFile(file, 'utf8') } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') { return undefined } throw e } })
export const safePath = async (file: string) => {
  if (!file.startsWith(runtime + path.sep)) { throw new Error('Path outside APERTURE runtime') }
  const parts = path.relative(path.dirname(runtime), file).split(path.sep)
  await parts.reduce(async (prior, part) => {
    const parent = await prior; const current = path.join(parent, part)
    try { if ((await fs.lstat(current)).isSymbolicLink()) { throw new Error('Symlink in managed path') } } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') { throw e } }
    return current
  }, Promise.resolve(path.dirname(runtime)))
}
const write = (props: Props) => io(async () => {
  await safePath(props.file)
  try { const previous = JSON.parse(await fs.readFile(props.file, 'utf8')); if (previous.owner && previous.owner !== 'aperture-v1') { throw new Error('Foreign ownership; refusing overwrite') } } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && !(e instanceof SyntaxError)) { throw e } }
  await fs.mkdir(path.dirname(props.file), { recursive: true })
  await fs.writeFile(props.file + '.tmp', props.content)
  await fs.rename(props.file + '.tmp', props.file)
  return props
})
const provider = Provider.succeed(LocalRecord, {
  list: () => Effect.succeed([]),
  read: ({ olds }) => read(olds.file).pipe(Effect.map(content => content === undefined ? undefined : { ...olds, content })),
  diff: ({ news }) => Effect.gen(function* () {
    if (!isResolved(news)) { return { action: 'update' as const } }
    const content = yield* read(news.file)
    return { action: content === news.content ? 'noop' as const : 'update' as const }
  }),
  reconcile: ({ news }) => write(news),
  delete: ({ output }) => io(async () => {
    if (output) { await safePath(output.file); const content = await fs.readFile(output.file, 'utf8').catch(() => undefined); if (content !== undefined && JSON.parse(content).owner !== 'aperture-v1') { throw new Error('Foreign ownership; refusing delete') } await fs.rm(output.file, { force: true }) }
  }),
})
const records = (profile: Profile, binding: Binding): Array<Props> => [
  { file: bindingPath(profile), content: JSON.stringify(binding, null, 2), directory: false },
  ...archivePaths(profile).map(dir => ({ file: path.join(dir, '.aperture-owned.json'), content: JSON.stringify({ owner: 'aperture-v1', purpose: 'synthetic observation archive' }), directory: true })),
]
export const snapshot = (profile: Profile, resolved?: Binding) => Effect.gen(function* () {
  const currentInventory = resolved ?? (yield* inventory)
  return yield* io(async () => {
  const files = [bindingPath(profile), ...archivePaths(profile).map(p => path.join(p, '.aperture-owned.json'))]
  const values = await Promise.all(files.map(async file => { try { return await fs.readFile(file, 'utf8') } catch { return null } }))
  return createHash('sha256').update(JSON.stringify({ values, currentInventory })).digest('hex')
  })
})
export const compose = (profile: Profile, apply: boolean, emit: (e: Event) => void, release = false, expectedSnapshot?: string) => Effect.gen(function* () {
  yield* fit(profile)
  const binding = yield* inventory
  if (expectedSnapshot !== undefined && expectedSnapshot !== (yield* snapshot(profile, binding))) { return yield* Effect.fail(new LabError({ message: 'Reviewed inventory or preparation changed; plan again.' })) }
  const stack = Stack('aperture-v1', { providers: provider, state: localState() }, Effect.gen(function* () {
    const resources = yield* Effect.forEach(release ? [] : records(profile, binding), (props, index) => LocalRecord(index === 0 ? 'InstrumentBinding' : `Archive${index}`, props))
    return { binding: resources[0]?.file ?? '', archives: archivePaths(profile), profile }
  }))
  const compiled = yield* stack
  return yield* Effect.gen(function* () {
    const plan = yield* Plan.make(compiled)
    const resources = Object.entries(plan.resources).map(([id, resource]) => ({ id, action: resource.action }))
    if (apply) { yield* Apply.apply(plan) }
    return resources
  }).pipe(provideFreshArtifactStore, Effect.provideContext(compiled.services))
}).pipe(
  Effect.scoped,
  onEvent(event => Effect.sync(() => emit({ kind: 'actual-local-alchemy', detail: JSON.stringify(event) }))),
  Effect.provideService(Stage, profile),
  Effect.provideService(AlchemyContext, { dotAlchemy: path.join(runtime, 'alchemy'), dev: false, adopt: false }),
  Effect.provide(Layer.mergeAll(NodeServices.layer, NodeCrypto.layer)),
)
export const loadBinding = (profile: Profile) => Effect.gen(function* () {
  yield* fit(profile)
  const data = yield* read(bindingPath(profile))
  return yield* Schema.decodeUnknownEffect(Binding)(data === undefined ? undefined : JSON.parse(data))
})
export const preparePlainEffect = (profile: Profile) => Effect.gen(function* () {
  yield* fit(profile)
  const binding = yield* inventory
  yield* Effect.forEach(records(profile, binding), write)
  return binding
})
