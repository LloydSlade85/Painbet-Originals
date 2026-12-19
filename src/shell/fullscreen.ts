export async function toggleFullscreen(): Promise<boolean> {
  const root = document.documentElement
  const active = Boolean(document.fullscreenElement) || document.body.classList.contains('fs-fallback')

  if (active) {
    document.body.classList.remove('fs-fallback')
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen()
      } catch {
        /* iOS fallback already cleared */
      }
    }
    return false
  }

  try {
    if (root.requestFullscreen) {
      await root.requestFullscreen()
      return true
    }
  } catch {
    /* fall through to iOS / embedded fallback */
  }

  document.body.classList.add('fs-fallback')
  window.scrollTo(0, 1)
  return true
}

export function isFullscreen(): boolean {
  return Boolean(document.fullscreenElement) || document.body.classList.contains('fs-fallback')
}
