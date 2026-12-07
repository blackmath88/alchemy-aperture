import { mean, standardDeviation, sum } from 'simple-statistics'
export const timeStandard = 'Synthetic relative hours from fictional T0; no UTC/TDB or barycentric conversion'
export const method = 'Known-template least squares; deterministic 5-sample residual block bootstrap (200 replicates), illustrative 1-sigma; coverage not calibrated'
const template = (t: number, shift: number) => 12 + 0.4 * Math.exp(-(((t - shift) / 0.3) ** 2) / 2)
const shifts = Array.from({ length: 161 }, (_, i) => (i - 80) * 0.005)
const fit = (times: ReadonlyArray<number>, mags: ReadonlyArray<number>) => shifts.reduce((best, shift) => {
  const score = sum(times.map((t, i) => (mags[i]! - template(t, shift)) ** 2))
  return score < best.score ? { shift, score } : best
}, { shift: 0, score: Infinity }).shift
export const analyze = (times: ReadonlyArray<number>, magnitudes: ReadonlyArray<number>) => {
  if (times.length < 40 || times.length !== magnitudes.length || times[0]! > -1.5 || times.at(-1)! < 1.5 || times.some((t, i) => !Number.isFinite(t) || (i > 0 && (t <= times[i - 1]! || t - times[i - 1]! > 0.15))) || magnitudes.some(v => !Number.isFinite(v))) { throw new Error('REFUSED: partial coverage, irregular cadence or invalid data') }
  const residualHours = fit(times, magnitudes)
  const residuals = times.map((t, i) => magnitudes[i]! - template(t, residualHours))
  if (Math.abs(residualHours) >= 0.4 || Math.sqrt(mean(residuals.map(r => r * r))) > 0.04) { throw new Error('REFUSED: outside timing range or poor template fit') }
  const center = mean(residuals)
  const trials = Array.from({ length: 200 }, (_, trial) => {
    const resampled = times.map((t, i) => {
      const block = Math.floor(i / 5)
      const start = ((trial + 1) * 1103515245 + (block + 1) * 12345) >>> 0
      return template(t, residualHours) + residuals[(start % residuals.length + i % 5) % residuals.length]! - center
    })
    return fit(times, resampled)
  })
  return { times: [...times], magnitudes: [...magnitudes], errors: times.map(() => 0.01), residualHours, sigmaHours: Math.max(0.005 / Math.sqrt(12), standardDeviation(trials)), timeStandard, method }
}
export const syntheticSeries = (shift = 0.15, redNoise = false) => {
  const times = Array.from({ length: 81 }, (_, i) => (i - 40) * 0.05)
  const magnitudes = times.map((t, i) => template(t, shift) + 0.007 * Math.sin(i * 2.399) + (redNoise ? 0.012 * Math.sin(i * 0.31) : 0))
  return { times, magnitudes }
}
export const syntheticAnalysis = () => { const { times, magnitudes } = syntheticSeries(); return analyze(times, magnitudes) }
