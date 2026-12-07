export const DEFAULT_UI_PORT = 4320
export const DEFAULT_API_PORT = 4319
export const DEFAULT_SIM_PORT = 32323

export const parseLoopbackPort = (
  raw: string | undefined,
  fallback: number,
  name: string,
): number => {
  if (!raw || raw.trim() === '') {
    return fallback
  }
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < 1024 || parsed > 65535) {
    throw new Error(`Invalid ${name} "${raw}". Use an unprivileged loopback port (1024-65535).`)
  }
  return parsed
}

export const getPorts = (env: Record<string, string | undefined> = process.env) => {
  const uiPort = parseLoopbackPort(env.APERTURE_UI_PORT, DEFAULT_UI_PORT, 'APERTURE_UI_PORT')
  const apiPort = parseLoopbackPort(env.APERTURE_API_PORT, DEFAULT_API_PORT, 'APERTURE_API_PORT')
  const simPort = parseLoopbackPort(env.APERTURE_SIM_PORT, DEFAULT_SIM_PORT, 'APERTURE_SIM_PORT')
  return { uiPort, apiPort, simPort }
}

export const simulatorEndpoint = (env: Record<string, string | undefined> = process.env): string =>
  `http://127.0.0.1:${getPorts(env).simPort}`

export const isLoopbackEndpoint = (url: string): boolean => {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
  } catch {
    return false
  }
}
