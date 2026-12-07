import { describe, it, expect } from 'vitest'
import { Effect, Exit } from 'effect'
import { request } from './alpaca.ts'
import { fit } from './model.ts'
import { analyze, syntheticSeries } from './science.ts'
describe('APERTURE evidence boundaries', () => {
  it('rejects Pip-8 before any capability is supplied', async () => { expect(Exit.isFailure(await Effect.runPromiseExit(fit('blocked')))).toBe(true) })
  it.each([0, -0.15, 0.15, 0.25])('recovers injected timing %s within 0.01h', shift => {
    const data = syntheticSeries(shift); expect(Math.abs(analyze(data.times, data.magnitudes).residualHours - shift)).toBeLessThanOrEqual(0.01)
  })
  it('reports red-noise bias and uncertainty without claiming period change', () => {
    const data = syntheticSeries(0.15, true); const result = analyze(data.times, data.magnitudes)
    expect(Math.abs(result.residualHours - 0.15)).toBeLessThanOrEqual(0.03)
    expect(result.sigmaHours).toBeGreaterThan(0)
    expect(result.method).toContain('block bootstrap')
  })
  it('rejects an HTTP-200 Alpaca semantic error', async () => {
    const original = globalThis.fetch
    globalThis.fetch = async () => new Response(JSON.stringify({ ErrorNumber: 1024, ErrorMessage: 'Rejected', Value: null }))
    try { expect(Exit.isFailure(await Effect.runPromiseExit(request('api/v1/camera/0', 'imageready')))).toBe(true) } finally { globalThis.fetch = original }
  })
  it('refuses a shift outside the fitted window', () => { const data = syntheticSeries(0.6); expect(() => analyze(data.times, data.magnitudes)).toThrow('REFUSED') })
  it('refuses partial eclipse coverage', () => {
    const data = syntheticSeries(); expect(() => analyze(data.times.slice(30), data.magnitudes.slice(30))).toThrow('REFUSED')
  })
})
