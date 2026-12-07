import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

export interface LoopbackRecordedRequest {
  readonly method: string
  readonly pathname: string
  readonly query: Record<string, string>
  readonly form: Record<string, string>
  readonly contentType: string | undefined
}

export interface LoopbackAlpacaOptions {
  readonly port?: number
  readonly filterNames?: ReadonlyArray<string>
  readonly uniqueIds?: {
    readonly camera: string
    readonly telescope: string
    readonly filterwheel: string
  }
  readonly readyAfterPolls?: number
  readonly filterSettlePolls?: number
  readonly failOperation?: {
    readonly matchPath: string
    readonly method?: string
    readonly errorNumber: number
    readonly errorMessage: string
  }
  readonly maxadu?: number
}

export interface LoopbackAlpacaHandle {
  readonly port: number
  readonly endpoint: string
  readonly uniqueIds: {
    readonly camera: string
    readonly telescope: string
    readonly filterwheel: string
  }
  readonly requests: Array<LoopbackRecordedRequest>
  readonly getExposureCount: () => number
  readonly close: () => Promise<void>
}

const readBody = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve, reject) => {
    const chunks: Array<Buffer> = []
    req.on('data', chunk => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })

const deterministicPixels = (width: number, height: number): Array<Array<number>> =>
  Array.from({ length: width }, (_, x) =>
    Array.from({ length: height }, (_, y) => {
      const dx = x - width / 2
      const dy = y - height / 2
      const core = Math.round(4200 * Math.exp(-(dx * dx + dy * dy) / 28))
      return 320 + core + ((x * 7 + y * 13) % 19)
    }),
  )

// NOTE: Isolated thin node:http loopback test server speaking ASCOM Alpaca v1 wire format.
export const startLoopbackAlpacaServer = async (
  options: LoopbackAlpacaOptions = {},
): Promise<LoopbackAlpacaHandle> => {
  const uniqueIds = options.uniqueIds ?? {
    camera: '11111111-2222-4333-8444-555555555551',
    telescope: '11111111-2222-4333-8444-555555555552',
    filterwheel: '11111111-2222-4333-8444-555555555553',
  }
  const filterNames = options.filterNames ?? ['V', 'Green', 'Blue', 'Clear', 'Ha', 'OIII']
  const maxadu = options.maxadu ?? 65535
  const requests: Array<LoopbackRecordedRequest> = []

  let serverTx = 0
  let targetFilterPosition = 0
  let filterPollsRemaining = 0
  let numX = 32
  let numY = 32
  let exposureCount = 0
  let readyPollsRemaining = 0
  let lastExposureStart = '2026-12-07T00:00:00.000Z'
  let lastExposureDuration = 0.1

  const server: Server = createServer(async (req, res) => {
    const method = req.method ?? 'GET'
    const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1')
    const pathname = parsedUrl.pathname
    const query = Object.fromEntries(parsedUrl.searchParams.entries())
    const rawBody = method === 'PUT' || method === 'POST' ? await readBody(req) : ''
    const form =
      rawBody.length > 0 ? Object.fromEntries(new URLSearchParams(rawBody).entries()) : {}
    const contentType = req.headers['content-type']

    requests.push({ method, pathname, query, form, contentType })

    serverTx += 1
    const clientTxRaw = method === 'GET' ? query.ClientTransactionID : form.ClientTransactionID
    const clientTransactionId = Number.isFinite(Number(clientTxRaw)) ? Number(clientTxRaw) : 0

    const reply = (value: unknown, errorNumber = 0, errorMessage = '') => {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          ClientTransactionID: clientTransactionId,
          ServerTransactionID: serverTx,
          ErrorNumber: errorNumber,
          ErrorMessage: errorMessage,
          ...(value !== undefined ? { Value: value } : {}),
        }),
      )
    }

    if (method === 'PUT' && !contentType?.toLowerCase().startsWith('application/x-www-form-urlencoded')) {
      res.writeHead(400, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ error: 'Expected application/x-www-form-urlencoded on PUT' }))
      return
    }

    if (
      options.failOperation &&
      pathname === options.failOperation.matchPath &&
      (!options.failOperation.method || options.failOperation.method === method)
    ) {
      if (pathname.endsWith('/startexposure') && method === 'PUT') {
        exposureCount += 1
      }
      reply(undefined, options.failOperation.errorNumber, options.failOperation.errorMessage)
      return
    }

    if (method === 'GET' && pathname === '/management/v1/description') {
      reply({
        ServerName: 'ASCOM Alpaca Simulators',
        Manufacturer: 'ASCOM Initiative',
        ManufacturerVersion: '0.4.0+loopback-test-harness',
      })
      return
    }

    if (method === 'GET' && pathname === '/management/v1/configureddevices') {
      reply([
        { DeviceName: 'Simulator Camera', DeviceType: 'Camera', DeviceNumber: 0, UniqueID: uniqueIds.camera },
        { DeviceName: 'Simulator Telescope', DeviceType: 'Telescope', DeviceNumber: 0, UniqueID: uniqueIds.telescope },
        { DeviceName: 'Simulator FilterWheel', DeviceType: 'FilterWheel', DeviceNumber: 0, UniqueID: uniqueIds.filterwheel },
      ])
      return
    }

    if (method === 'PUT' && /^\/api\/v1\/(camera|filterwheel|telescope)\/0\/connected$/.test(pathname)) {
      reply(undefined)
      return
    }

    if (method === 'GET' && pathname === '/api/v1/filterwheel/0/names') {
      reply([...filterNames])
      return
    }

    if (method === 'PUT' && pathname === '/api/v1/filterwheel/0/position') {
      targetFilterPosition = Number(form.Position ?? 0)
      filterPollsRemaining = options.filterSettlePolls ?? 0
      reply(undefined)
      return
    }

    if (method === 'GET' && pathname === '/api/v1/filterwheel/0/position') {
      if (filterPollsRemaining > 0) {
        filterPollsRemaining -= 1
        reply(-1)
      } else {
        reply(targetFilterPosition)
      }
      return
    }

    if (method === 'PUT' && pathname === '/api/v1/camera/0/numx') {
      numX = Number(form.NumX ?? 32)
      reply(undefined)
      return
    }

    if (method === 'PUT' && pathname === '/api/v1/camera/0/numy') {
      numY = Number(form.NumY ?? 32)
      reply(undefined)
      return
    }

    if (method === 'GET' && pathname === '/api/v1/camera/0/maxadu') {
      reply(maxadu)
      return
    }

    if (method === 'PUT' && pathname === '/api/v1/camera/0/startexposure') {
      exposureCount += 1
      lastExposureDuration = Number(form.Duration ?? 0.1)
      lastExposureStart = new Date().toISOString()
      readyPollsRemaining = options.readyAfterPolls ?? 0
      reply(undefined)
      return
    }

    if (method === 'GET' && pathname === '/api/v1/camera/0/imageready') {
      if (readyPollsRemaining > 0) {
        readyPollsRemaining -= 1
        reply(false)
      } else {
        reply(true)
      }
      return
    }

    if (method === 'GET' && pathname === '/api/v1/camera/0/lastexposurestarttime') {
      reply(lastExposureStart)
      return
    }

    if (method === 'GET' && pathname === '/api/v1/camera/0/lastexposureduration') {
      reply(lastExposureDuration)
      return
    }

    if (method === 'GET' && pathname === '/api/v1/camera/0/imagearray') {
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          ClientTransactionID: clientTransactionId,
          ServerTransactionID: serverTx,
          ErrorNumber: 0,
          ErrorMessage: '',
          Type: 2,
          Rank: 2,
          Value: deterministicPixels(numX, numY),
        }),
      )
      return
    }

    res.writeHead(404, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ error: `Unhandled Alpaca route ${method} ${pathname}` }))
  })

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve()
    })
  })

  const address = server.address() as AddressInfo
  const endpoint = `http://127.0.0.1:${address.port}`

  return {
    port: address.port,
    endpoint,
    uniqueIds,
    requests,
    getExposureCount: () => exposureCount,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close(err => (err ? reject(err) : resolve()))
      }),
  }
}
