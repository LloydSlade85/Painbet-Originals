import type { RgsAdapter } from './adapter.ts'
import { DemoRgsAdapter } from './demoAdapter.ts'
import { HttpRgsAdapter } from './httpAdapter.ts'

export type { RgsAdapter, LiveRoundListener } from './adapter.ts'
export * from './types.ts'
export * from './provablyFair.ts'
export { DemoRgsAdapter } from './demoAdapter.ts'
export { HttpRgsAdapter } from './httpAdapter.ts'

export function createRgsAdapter(baseUrl = import.meta.env.VITE_RGS_URL): RgsAdapter {
  if (baseUrl) return new HttpRgsAdapter(baseUrl)
  return new DemoRgsAdapter()
}
