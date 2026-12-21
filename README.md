# Pain.bet Core Originals

Lobby hub plus the live Originals built so far: **Operation**, **Dice**, **Limbo**, **Plinko**, **CODE RED**, **My Sick Buffalo**, **Muay Thai**, **Coin Flip**, and **Crash**. `/` opens the hub. `?game=operation`, `?game=dice`, `?game=limbo`, `?game=plinko`, `?game=code-red`, `?game=my-sick-buffalo`, `?game=muay-thai`, `?game=coin-flip`, and `?game=crash` deep-link straight into a game.

The remaining titles (Wheel, Mines, HiLo, Keno, Baccarat) appear as Coming Soon cards and can plug into the same repo as they ship.

## Stack

- Vite + TypeScript
- Demo RGS with Web Crypto HMAC-SHA256 provably fair rolls
- Optional live adapter via `VITE_RGS_URL`

## Scripts

```bash
npm install
npm test
npm run dev
npm run build
```

## Dice math

- Rolls are `0.00–99.99` (10,000 outcomes)
- Roll Under wins when `roll < target`
- Roll Over wins when `roll > target`
- Target range `2.00–98.00`
- Multiplier: `Math.floor((rtp / winChance) * 10000) / 10000`
- RTP presets: 96 / 97 / 98 / 99 (default 99)

## Limbo math

- Result: `floor((rtp/100) / float01 * 100) / 100`, clamped `1.00×` … `1,000,000×`
- Target range `1.01×` … `1,000,000×` (default `2.00×`)
- Win chance: `rtp / target` (99% RTP at 2.00× → 49.50%)
- Win when `result >= target`; payout `bet × target`
- RTP presets: 96 / 97 / 98 / 99 (default 99)

## Plinko math

- Rows `8–16` (default 16), risk `Low` / `Medium` / `High`
- Each row is one HMAC-SHA256 float: `0` = left when float `< 0.5`, `1` = right otherwise
- Bucket index = number of right steps (`0..rows`)
- Symmetric multiplier tables are calibrated so `sum(P(k) * mult[k])` matches the active RTP preset
- RTP presets: 96 / 97 / 98 / 99 (default 99)

## Crash math

- Crash point: `floor(100 * (rtp/100) / (1 - U)) / 100` from HMAC-SHA256 float `U`, clamped `1.00×` … `1,000,000×`
- Instant 1.00× bust probability equals the house edge
- Dual bets with optional auto cash-out; payout `Bet × Cashout` up to 100,000 COIN
- RTP presets: 96 / 97 / 98 / 99 (default 99)

## Stage art

Dice arenas live in `public/assets/stages/`: Obsidian Pit, Pain Ward, High-Roller Vault, and Biohazard Lab. The default is Pain Ward, which plays a looping `public/arenas/dice-arena-ward.mp4` plate over the still fallback.

Limbo locations: Shock Bay (default), Launch Silo, Reactor Core, and High-Voltage Vault. Shock Bay plays `public/arenas/limbo-arena-shockbay.mp4` over its still plate. Players switch arenas from the stage pill or Settings; each game persists its choice in `localStorage`. Arena configs accept `imageSrc` and optional `videoSrc` for looping plates. Video fades in on `canplay` and falls back to the still plus ambient FX when playback fails or `prefers-reduced-motion` is set.

Plinko arenas live in `public/arenas/`: Trauma Drop (default, looping `plinko-arena-trauma.mp4`), Hazard Shaft, Obsidian Vault, and Neon Alley. The peg pyramid is a transparent 60fps canvas over the dark center wall so the arena architecture stays visible.

Dice rules sit on the arena: drag the green/red Win/Lose bar, read the live `WIN IF ROLL` badge under the die, and open `?` in the top bar for the How to Play guide. Limbo centers a radial reactor ring behind the climbing multiplier: the outer ring is the target threshold, the inner energy ring surges toward it, and the result lands as a `WIN` or `BUST` pill. The control cockpit is fused to the bottom of the stage. Switch games from the top-bar pill, the hub cards, or `?game=limbo` / `#limbo`. The Pain.bet logo and `← HUB` return to the lobby. Wins trigger the shared celebration system: standard spark bursts under 5×, plus skippable BIG WIN / MEGA WIN overlays at 5× and 20×.

## Architecture

- `src/rgs/` — adapter contract, demo engine, HTTP adapter, provably fair
- `src/shell/` — top bar, 100dvh mobile shell, bet/autobet, history, settings, audio
- `src/games/dice/` — Dice math + stage plugin
- `src/games/limbo/` — Limbo math + stage plugin
- `src/games/plinko/` — Plinko math + canvas stage plugin
- `src/games/crash/` — Crash math, 60fps canvas, arenas, and procedural audio
- Multi-step games share `startRound` / `stepRound` / `cashOut` with a hard Step 0 cashout lock
