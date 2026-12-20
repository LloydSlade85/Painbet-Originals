import { publicUrl } from '../../shell/publicUrl.ts'

export const MUAY_SCENE_CACHE = '20261219mt2'
export const MUAY_CLINCH_CACHE = '20261219mt3'
export const MUAY_STARDOWN_CACHE = '20261220mt4'

export type MuaySceneId = 'staredown' | 'fight' | 'clinch' | 'ko-blow' | 'stretcher'

export interface MuayScene {
  id: MuaySceneId
  video: string
  poster: string
  loop: boolean
}

function cached(path: string, version: string | null): string {
  const url = publicUrl(path)
  return version ? `${url}?v=${version}` : url
}

export const MUAY_SCENES: Record<MuaySceneId, MuayScene> = {
  staredown: {
    id: 'staredown',
    video: cached('muay-thai/muay-thai-staredown.mp4', MUAY_STARDOWN_CACHE),
    poster: cached('muay-thai/muay-thai-staredown.jpg', MUAY_STARDOWN_CACHE),
    loop: true,
  },
  fight: {
    id: 'fight',
    video: cached('muay-thai/muay-thai-fight.mp4', MUAY_SCENE_CACHE),
    poster: cached('muay-thai/muay-thai-fight.jpg', MUAY_SCENE_CACHE),
    loop: true,
  },
  clinch: {
    id: 'clinch',
    video: cached('muay-thai/muay-thai-clinch.mp4', MUAY_CLINCH_CACHE),
    poster: cached('muay-thai/muay-thai-clinch.jpg', MUAY_CLINCH_CACHE),
    loop: true,
  },
  'ko-blow': {
    id: 'ko-blow',
    video: cached('muay-thai/muay-thai-ko-blow.mp4', MUAY_SCENE_CACHE),
    poster: cached('muay-thai/muay-thai-ko-blow.jpg', MUAY_SCENE_CACHE),
    loop: false,
  },
  stretcher: {
    id: 'stretcher',
    video: publicUrl('muay-thai/ko-stretcher.mp4'),
    poster: publicUrl('muay-thai/ko-poster.webp'),
    loop: false,
  },
}

export const MUAY_SCENE_ORDER: MuaySceneId[] = ['staredown', 'fight', 'clinch', 'ko-blow', 'stretcher']

export function fightSceneFor(multiplier: number): 'fight' | 'clinch' {
  return multiplier >= 3 ? 'clinch' : 'fight'
}
