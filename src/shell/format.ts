export function formatCoin(value: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function formatRoll(value: number): string {
  return value.toFixed(2)
}

export function clampBet(value: number, min: number, max: number, balance: number): number {
  const cap = Math.min(max, Math.max(min, balance))
  if (!Number.isFinite(value)) return min
  return Math.min(cap, Math.max(min, Math.round(value * 100) / 100))
}

export function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}
