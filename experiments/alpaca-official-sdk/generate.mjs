import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parse } from 'yaml'

export const sha = value => createHash('sha256').update(value).digest('hex')
export async function generate(upstream) {
  const revision = execFileSync('git', ['-C', upstream, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  assert.equal(revision, 'fc948a0d9cc4912e8b029ced81f0531e545dbccc')
  const load = name => import(pathToFileURL(resolve(upstream, 'packages/dev/src/codegen', name)))
  const { convertOpenApiToSmithy } = await load('openapi.ts')
  const { generateService } = await load('generator.ts')
  const source = readFileSync(new URL('./AlpacaDeviceAPI_v1.yaml', import.meta.url))
  assert.equal(sha(source), 'd08d4bfe1a01da637a9084d6a26043d669f665ecee438f6923d078539e4b8276')
  const model = convertOpenApiToSmithy(parse(source.toString()), {
    namespace: 'ascom.alpaca', serviceName: 'Alpaca', operationNaming: 'as-is'
  })
  return generateService(model, {
    unionStyle: 'untagged', schemaType: 'Codec', sourceNote: 'Official ASCOM Alpaca Device API',
    operationDecl: { contextType: 'AlpacaOpContext', commonErrorType: 'AlpacaOpError',
      serviceErrors: 'AlpacaServiceErrors', protocol: 'AlpacaProtocol', retry: 'Retry.Retry' }
  })
}
