import { publicUrl } from '../../shell/publicUrl.ts'
import type { MuayFighter } from './math.ts'

export const MUAY_SCENE_CACHE = '20261219mt2'
export const MUAY_CLINCH_CACHE = '20261219mt3'
export const MUAY_STARDOWN_CACHE = '20261220mt4'
export const MUAY_REVERSE_CACHE = '20261220mt5'

export type MuaySceneId =
  | 'staredown'
  | 'fight'
  | 'clinch'
  | 'ko-blow'
  | 'stretcher'
  | 'ko-blow-reverse'
  | 'stretcher-reverse'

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

/**
 * Reverse ending (red fighter wins: red lands the KO, green is carried off on the stretcher).
 * Never mirror the existing clips: mirroring reverses the PAIN.BET lettering.
 */
export const MUAY_REVERSE_ENDING_READY = true

export const MUAY_REVERSE_SCENES = {
  'ko-blow-reverse': {
    video: 'muay-thai/muay-thai-ko-blow-reverse.mp4',
    poster: 'muay-thai/muay-thai-ko-blow-reverse.jpg',
  },
  'stretcher-reverse': {
    video: 'muay-thai/ko-stretcher-reverse.mp4',
    poster: 'muay-thai/ko-stretcher-reverse.webp',
  },
} as const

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
  'ko-blow-reverse': {
    id: 'ko-blow-reverse',
    video: cached(MUAY_REVERSE_SCENES['ko-blow-reverse'].video, MUAY_REVERSE_CACHE),
    poster: cached(MUAY_REVERSE_SCENES['ko-blow-reverse'].poster, MUAY_REVERSE_CACHE),
    loop: false,
  },
  'stretcher-reverse': {
    id: 'stretcher-reverse',
    video: cached(MUAY_REVERSE_SCENES['stretcher-reverse'].video, MUAY_REVERSE_CACHE),
    poster: cached(MUAY_REVERSE_SCENES['stretcher-reverse'].poster, MUAY_REVERSE_CACHE),
    loop: false,
  },
}

export const MUAY_SCENE_ORDER: MuaySceneId[] = [
  'staredown',
  'fight',
  'clinch',
  'ko-blow',
  'stretcher',
  'ko-blow-reverse',
  'stretcher-reverse',
]

export function fightSceneFor(multiplier: number): 'fight' | 'clinch' {
  return multiplier >= 3 ? 'clinch' : 'fight'
}

export type MuayEndingSceneId = 'ko-blow' | 'stretcher' | 'ko-blow-reverse' | 'stretcher-reverse'

/** Knockout clip for the committed winner. Red wins → reverse KO; green wins → original KO. */
export function koSceneFor(winner: MuayFighter | null, reverseReady = MUAY_REVERSE_ENDING_READY): MuayEndingSceneId {
  return winner === 'red' && reverseReady ? 'ko-blow-reverse' : 'ko-blow'
}

/** Stretcher clip for the committed winner. Red wins → reverse stretcher; green wins → original stretcher. */
export function stretcherSceneFor(
  winner: MuayFighter | null,
  reverseReady = MUAY_REVERSE_ENDING_READY,
): MuayEndingSceneId {
  return winner === 'red' && reverseReady ? 'stretcher-reverse' : 'stretcher'
}
