const encoder = new TextEncoder()

export function randomHex(bytes = 32): string {
  const arr = new Uint8Array(bytes)
  crypto.getRandomValues(arr)
  return bytesToHex(arr)
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value))
  return bytesToHex(new Uint8Array(digest))
}

export async function hmacSha256Bytes(serverSeed: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(serverSeed),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return new Uint8Array(signature)
}

/**
 * Industry-standard byte-to-float: four HMAC bytes as a base-256 fraction in [0, 1).
 * Matches the Stake / BC.Game style generator used across crypto Originals.
 */
export function bytesToFloat(bytes: Uint8Array, offset = 0): number {
  let result = 0
  for (let i = 0; i < 4; i += 1) {
    result += bytes[offset + i] / 256 ** (i + 1)
  }
  return result
}

export function floatToDiceRoll(float: number): number {
  const index = Math.min(9999, Math.floor(float * 10000))
  return index / 100
}

export async function hmacFloat(
  serverSeed: string,
  clientSeed: string,
  nonce: number,
  cursor: number,
): Promise<number> {
  const bytes = await hmacSha256Bytes(serverSeed, `${clientSeed}:${nonce}:${cursor}`)
  return bytesToFloat(bytes, 0)
}

export async function generateFloats(options: {
  serverSeed: string
  clientSeed: string
  nonce: number
  cursor?: number
  count: number
}): Promise<number[]> {
  const floats: number[] = []
  let cursor = options.cursor ?? 0
  let buffer: Uint8Array = new Uint8Array(0)
  let offset = 0

  while (floats.length < options.count) {
    if (offset + 4 > buffer.length) {
      buffer = await hmacSha256Bytes(
        options.serverSeed,
        `${options.clientSeed}:${options.nonce}:${cursor}`,
      )
      cursor += 1
      offset = 0
    }
    floats.push(bytesToFloat(buffer, offset))
    offset += 4
  }

  return floats
}

export async function hashServerSeed(serverSeed: string): Promise<string> {
  return sha256Hex(serverSeed)
}

export async function seedsMatch(serverSeed: string, hashedServerSeed: string): Promise<boolean> {
  const hashed = await hashServerSeed(serverSeed)
  return hashed === hashedServerSeed
}
