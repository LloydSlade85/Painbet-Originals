import type { RtpPreset } from '../../rgs/types.ts'

export const PLINKO_MIN_ROWS = 8
export const PLINKO_MAX_ROWS = 16
export const PLINKO_DEFAULT_ROWS = 16
export const PLINKO_RISKS = ['low', 'medium', 'high'] as const
export type PlinkoRisk = (typeof PLINKO_RISKS)[number]
export const PLINKO_DEFAULT_RISK: PlinkoRisk = 'medium'
export const PLINKO_RTP_TOLERANCE = 0.12

export interface PlinkoQuote {
  rows: number
  risk: PlinkoRisk
  rtp: RtpPreset
  multipliers: number[]
  probabilities: number[]
  expectedRtp: number
  houseEdge: number
  maxMultiplier: number
}

/** Stake-style 99% RTP symmetric paytables. Index 0 is the left edge bucket. */
const BASE_TABLES: Record<PlinkoRisk, Record<number, number[]>> = {
  low: {
    8: [5.6, 2.1, 1.1, 1, 0.5, 1, 1.1, 2.1, 5.6],
    9: [5.6, 2, 1.6, 1, 0.7, 0.7, 1, 1.6, 2, 5.6],
    10: [8.9, 3, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 3, 8.9],
    11: [8.4, 3, 1.9, 1.3, 1, 0.7, 0.7, 1, 1.3, 1.9, 3, 8.4],
    12: [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10],
    13: [8.1, 4, 3, 1.9, 1.2, 0.9, 0.7, 0.7, 0.9, 1.2, 1.9, 3, 4, 8.1],
    14: [7.1, 4, 1.9, 1.4, 1.3, 1.1, 1, 0.5, 1, 1.1, 1.3, 1.4, 1.9, 4, 7.1],
    15: [15, 8, 3, 2, 1.5, 1.1, 1, 0.7, 0.7, 1, 1.1, 1.5, 2, 3, 8, 15],
    16: [16, 9, 2, 1.4, 1.4, 1.2, 1.1, 1, 0.5, 1, 1.1, 1.2, 1.4, 1.4, 2, 9, 16],
  },
  medium: {
    8: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13],
    9: [18, 4, 1.7, 0.9, 0.5, 0.5, 0.9, 1.7, 4, 18],
    10: [22, 5, 2, 1.4, 0.6, 0.4, 0.6, 1.4, 2, 5, 22],
    11: [24, 6, 3, 1.8, 0.7, 0.5, 0.5, 0.7, 1.8, 3, 6, 24],
    12: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
    13: [43, 13, 6, 3, 1.3, 0.7, 0.4, 0.4, 0.7, 1.3, 3, 6, 13, 43],
    14: [58, 15, 7, 4, 1.9, 1, 0.5, 0.2, 0.5, 1, 1.9, 4, 7, 15, 58],
    15: [88, 18, 11, 5, 3, 1.3, 0.5, 0.3, 0.3, 0.5, 1.3, 3, 5, 11, 18, 88],
    16: [110, 41, 10, 5, 3, 1.5, 1, 0.5, 0.3, 0.5, 1, 1.5, 3, 5, 10, 41, 110],
  },
  high: {
    8: [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29],
    9: [43, 7, 2, 0.6, 0.2, 0.2, 0.6, 2, 7, 43],
    10: [76, 10, 3, 0.9, 0.3, 0.2, 0.3, 0.9, 3, 10, 76],
    11: [120, 14, 5.2, 1.4, 0.4, 0.2, 0.2, 0.4, 1.4, 5.2, 14, 120],
    12: [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170],
    13: [260, 37, 11, 4, 1, 0.2, 0.2, 0.2, 0.2, 1, 4, 11, 37, 260],
    14: [420, 56, 18, 5, 1.9, 0.3, 0.2, 0.2, 0.2, 0.3, 1.9, 5, 18, 56, 420],
    15: [620, 83, 27, 8, 3, 0.5, 0.2, 0.2, 0.2, 0.2, 0.5, 3, 8, 27, 83, 620],
    16: [1000, 130, 26, 9, 4, 2, 0.2, 0.2, 0.2, 0.2, 0.2, 2, 4, 9, 26, 130, 1000],
  },
}

export function clampRows(rows: number): number {
  if (!Number.isFinite(rows)) return PLINKO_DEFAULT_ROWS
  return Math.min(PLINKO_MAX_ROWS, Math.max(PLINKO_MIN_ROWS, Math.round(rows)))
}

export function clampRisk(risk: unknown): PlinkoRisk {
  return risk === 'low' || risk === 'high' || risk === 'medium' ? risk : PLINKO_DEFAULT_RISK
}

export function clampRtp(rtp: number): RtpPreset {
  if (rtp === 96 || rtp === 97 || rtp === 98 || rtp === 99) return rtp
  return 99
}

export function binomialCoefficient(n: number, k: number): number {
  if (k < 0 || k > n) return 0
  const kk = Math.min(k, n - k)
  let result = 1
  for (let i = 1; i <= kk; i += 1) {
    result = (result * (n - kk + i)) / i
  }
  return result
}

export function bucketProbability(rows: number, bucket: number): number {
  const n = clampRows(rows)
  if (bucket < 0 || bucket > n) return 0
  return binomialCoefficient(n, bucket) / 2 ** n
}

export function bucketProbabilities(rows: number): number[] {
  const n = clampRows(rows)
  return Array.from({ length: n + 1 }, (_, bucket) => bucketProbability(n, bucket))
}

/** 0 = left, 1 = right. Bucket index is the number of right steps. */
export function stepFromFloat(float: number): 0 | 1 {
  return float >= 0.5 ? 1 : 0
}

export function pathFromFloats(floats: number[], rows: number): { steps: Array<0 | 1>; bucket: number } {
  const n = clampRows(rows)
  const steps = floats.slice(0, n).map(stepFromFloat)
  while (steps.length < n) steps.push(0)
  const bucket = steps.reduce<number>((sum, step) => sum + step, 0)
  return { steps, bucket }
}

export function isSymmetric(table: number[]): boolean {
  for (let i = 0; i < table.length; i += 1) {
    if (table[i] !== table[table.length - 1 - i]) return false
  }
  return true
}

export function expectedMultiplier(table: number[], rows: number): number {
  const probs = bucketProbabilities(rows)
  let ev = 0
  for (let i = 0; i < table.length; i += 1) ev += (probs[i] ?? 0) * (table[i] ?? 0)
  return ev
}

export function tableRtp(table: number[], rows: number): number {
  return expectedMultiplier(table, rows) * 100
}

function roundMultiplier(value: number): number {
  return Math.round(value * 10000) / 10000
}

function mirror(table: number[]): number[] {
  const next = table.slice()
  for (let i = 0; i < next.length; i += 1) {
    next[next.length - 1 - i] = next[i] ?? 0
  }
  return next
}

function calibrateTable(base: number[], rows: number, rtp: RtpPreset): number[] {
  const current = tableRtp(base, rows)
  const scale = current > 0 ? rtp / current : 1
  let scaled = mirror(base.map((value) => Math.max(0.05, roundMultiplier(value * scale))))
  const mid = Math.floor(rows / 2)
  const pair = rows % 2 === 1
  const centerMass = pair
    ? (bucketProbability(rows, mid) + bucketProbability(rows, mid + 1))
    : bucketProbability(rows, mid)
  const residual = (rtp / 100 - expectedMultiplier(scaled, rows)) / Math.max(centerMass, 1e-9)
  const nextMid = Math.max(0.05, roundMultiplier((scaled[mid] ?? 0.05) + residual))
  scaled[mid] = nextMid
  if (pair) scaled[mid + 1] = nextMid
  scaled = mirror(scaled)

  let guard = 0
  while (Math.abs(tableRtp(scaled, rows) - rtp) > 0.02 && guard < 400) {
    guard += 1
    const ev = tableRtp(scaled, rows)
    const step = ev > rtp ? -0.0001 : 0.0001
    const adjusted = Math.max(0.05, roundMultiplier((scaled[mid] ?? 0.05) + step))
    scaled[mid] = adjusted
    if (pair) scaled[mid + 1] = adjusted
    scaled = mirror(scaled)
  }
  return scaled
}

export function baseMultipliers(risk: PlinkoRisk, rows: number): number[] {
  const table = BASE_TABLES[clampRisk(risk)][clampRows(rows)]
  if (!table) throw new Error(`Missing Plinko table for ${risk} / ${rows}`)
  return table.slice()
}

export function plinkoMultipliers(risk: PlinkoRisk, rows: number, rtp: RtpPreset): number[] {
  return calibrateTable(baseMultipliers(risk, rows), clampRows(rows), clampRtp(rtp))
}

export function quotePlinko(risk: PlinkoRisk, rows: number, rtp: RtpPreset): PlinkoQuote {
  const n = clampRows(rows)
  const clampedRisk = clampRisk(risk)
  const clampedRtp = clampRtp(rtp)
  const multipliers = plinkoMultipliers(clampedRisk, n, clampedRtp)
  const probabilities = bucketProbabilities(n)
  return {
    rows: n,
    risk: clampedRisk,
    rtp: clampedRtp,
    multipliers,
    probabilities,
    expectedRtp: tableRtp(multipliers, n),
    houseEdge: 100 - clampedRtp,
    maxMultiplier: Math.max(...multipliers),
  }
}

export function payoutForBucket(bet: number, multiplier: number): number {
  return Math.floor(bet * multiplier * 100) / 100
}

export function formatPlinkoMult(value: number): string {
  if (!Number.isFinite(value)) return '0×'
  if (value >= 100) return `${Math.round(value)}×`
  if (value >= 10) return `${Number(value.toFixed(1))}×`
  return `${value.toFixed(2)}×`
}

export function formatHitChance(probability: number): string {
  const pct = probability * 100
  if (pct > 0 && pct < 0.01) return `${pct.toFixed(4)}%`
  if (pct < 1) return `${pct.toFixed(3)}%`
  return `${pct.toFixed(2)}%`
}

export function bucketTone(multiplier: number, maxMultiplier: number): 'low' | 'mid' | 'high' | 'jackpot' {
  if (multiplier >= Math.max(10, maxMultiplier * 0.35)) return 'jackpot'
  if (multiplier >= 2) return 'high'
  if (multiplier >= 1) return 'mid'
  return 'low'
}
