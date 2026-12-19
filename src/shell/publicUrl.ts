export function publicUrl(path: string): string {
  return `./${path.replace(/^\/+/, '')}`
}
