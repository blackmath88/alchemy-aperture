import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
const upstream = resolve(process.argv[2] ?? '.parallax-scratch/distilled/upstream')
const revision = execFileSync('git', ['-C', upstream, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
if (revision !== 'fc948a0d9cc4912e8b029ced81f0531e545dbccc') { throw new Error('Unexpected Distilled revision: ' + revision) }
const { convertOpenApiToSmithy } = await import(pathToFileURL(join(upstream, 'packages/dev/src/codegen/openapi.ts')).href)
const { generateService } = await import(pathToFileURL(join(upstream, 'packages/dev/src/codegen/generator.ts')).href)
const root = import.meta.dirname
const spec = JSON.parse(await readFile(join(root, 'alpaca-shaped.openapi.json'), 'utf8'))
const model = convertOpenApiToSmithy(spec, { namespace: 'parallax.fictional', serviceName: 'Parallax', operationNaming: 'as-is' })
const generated = generateService(model, { schemaType: 'Codec', sourceNote: 'PARALLAX own Alpaca-shaped fictional specification', operationDecl: { contextType: 'AlpacaOpContext', commonErrorType: 'AlpacaOpError', serviceErrors: 'AlpacaServiceErrors', protocol: 'AlpacaProtocol', retry: 'Retry.Retry' } })
await writeFile(join(root, 'generated/smithy.json'), JSON.stringify(model, null, 2) + '\n')
await writeFile(join(root, 'generated/alpaca.ts'), generated.code)
console.log(JSON.stringify({ operations: generated.operations, generator: 'Distilled convertOpenApiToSmithy -> generateService' }))
