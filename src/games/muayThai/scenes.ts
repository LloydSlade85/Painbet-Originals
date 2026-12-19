import { publicUrl } from '../../shell/publicUrl.ts'

export const MUAY_SCENE_CACHE = '20261219mt2'

export type MuaySceneId = 'staredown' | 'fight' | 'clinch' | 'ko-blow' | 'stretcher'

export interface MuayScene {
  id: MuaySceneId
  video: string
  poster: string
  loop: boolean
}

function cached(path: string, bust: boolean): string {
  const url = publicUrl(path)
  return bust ? `${url}?v=${MUAY_SCENE_CACHE}` : url
}

export const MUAY_SCENES: Record<Exclude<MuaySceneId, 'clinch'>, MuayScene> = {
  staredown: {
    id: 'staredown',
    video: cached('muay-thai/muay-thai-staredown.mp4', true),
    poster: cached('muay-thai/muay-thai-staredown.jpg', true),
    loop: true,
  },
  fight: {
    id: 'fight',
    video: cached('muay-thai/muay-thai-fight.mp4', true),
    poster: cached('muay-thai/muay-thai-fight.jpg', true),
    loop: true,
  },
  'ko-blow': {
    id: 'ko-blow',
    video: cached('muay-thai/muay-thai-ko-blow.mp4', true),
    poster: cached('muay-thai/muay-thai-ko-blow.jpg', true),
    loop: false,
  },
  stretcher: {
    id: 'stretcher',
    video: publicUrl('muay-thai/ko-stretcher.mp4'),
    poster: publicUrl('muay-thai/ko-poster.webp'),
    loop: false,
  },
}

export const MUAY_SCENE_ORDER: Array<Exclude<MuaySceneId, 'clinch'>> = [
  'staredown',
  'fight',
  'ko-blow',
  'stretcher',
]

// Add `clinch` to MUAY_SCENES later and return it from here at 3.00x+.
export function fightSceneFor(multiplier: number): 'fight' {
  void multiplier
  return 'fight'
}
