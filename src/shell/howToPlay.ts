import type { GameId, RtpPreset } from '../rgs/types.ts'
import { gameMeta } from '../games/registry.ts'

export interface HowToPlayStep {
  n: number
  title: string
  body: string
}

export interface HowToPlayGuide {
  gameId: GameId
  title: string
  steps: HowToPlayStep[]
  rtpLabel: string
  houseEdgeLabel: string
  fairness: string
}

const FAIRNESS =
  'Every roll is HMAC-SHA256(serverSeed, clientSeed:nonce:cursor). The hashed server seed is shown before play and revealed when you rotate seeds.'

export function howToPlayGuide(gameId: GameId, rtp: RtpPreset): HowToPlayGuide {
  const meta = gameMeta(gameId)
  const houseEdge = (100 - rtp).toFixed(2)
  const rtpLabel = `RTP ${rtp}%`
  const houseEdgeLabel = `House edge ${houseEdge}%`

  if (gameId === 'limbo') {
    return {
      gameId,
      title: 'How to Play Limbo',
      steps: [
        {
          n: 1,
          title: 'Pick Target Multiplier',
          body: 'Set a target from 1.01× to 1,000,000×. Higher targets pay more and win less often.',
        },
        {
          n: 2,
          title: 'Set bet & tap Play',
          body: 'Enter a COIN bet, then tap PLAY LIMBO.',
        },
        {
          n: 3,
          title: 'Climb to the target',
          body: 'If the multiplier climbs to or past your target, you win Bet × Target.',
        },
      ],
      rtpLabel,
      houseEdgeLabel,
      fairness: FAIRNESS,
    }
  }

  if (gameId === 'plinko') {
    return {
      gameId,
      title: 'How to Play Plinko',
      steps: [
        {
          n: 1,
          title: 'Pick risk and rows',
          body: 'Choose Low, Medium, or High risk and a board from 8 to 16 rows. Outer buckets pay more and hit less often.',
        },
        {
          n: 2,
          title: 'Set bet & drop',
          body: 'Enter a COIN bet, then tap DROP BALL. Rapid clicks keep multiple balls in flight.',
        },
        {
          n: 3,
          title: 'Land in a bucket',
          body: 'Each peg is a fair left/right step. The landing bucket pays Bet × Multiplier at the active RTP.',
        },
      ],
      rtpLabel,
      houseEdgeLabel,
      fairness:
        'Each drop uses HMAC-SHA256(serverSeed, clientSeed:nonce:cursor) to produce one float per row. Float < 0.5 is left (0), otherwise right (1). The bucket is the number of right steps.',
    }
  }

  if (gameId === 'dice') {
    return {
      gameId,
      title: 'How to Play Dice',
      steps: [
        {
          n: 1,
          title: 'Pick Under / Over',
          body: 'Choose Roll Under or Roll Over, then drag the green WIN zone on the arena bar.',
        },
        {
          n: 2,
          title: 'Set bet & roll',
          body: 'Enter a COIN bet, then tap ROLL DICE.',
        },
        {
          n: 3,
          title: 'Land in green',
          body: 'If the roll lands inside the green WIN zone you win Bet × Multiplier.',
        },
      ],
      rtpLabel,
      houseEdgeLabel,
      fairness: FAIRNESS,
    }
  }

  return {
    gameId,
    title: `How to Play ${meta.title}`,
    steps: [
      { n: 1, title: 'Open the game', body: `${meta.title} plugs into the same Originals shell.` },
      { n: 2, title: 'Set your bet', body: 'Choose a COIN stake, then play the round.' },
      { n: 3, title: 'Read the result', body: 'Wins pay Bet × Multiplier at the active RTP.' },
    ],
    rtpLabel,
    houseEdgeLabel,
    fairness: FAIRNESS,
  }
}
