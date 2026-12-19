# Originals arenas

## Dice

All four arenas are live. Default: **Obsidian Pit**.

- `dice-arena-pit.webp` — Obsidian Pit
- `dice-arena-ward.webp` — Pain Ward
- `dice-arena-vault.webp` — High-Roller Vault
- `dice-arena-biohazard.webp` — Biohazard Lab

## Limbo

All four locations are live. Default: **Shock Bay**.

- `limbo-arena-shockbay.webp` — Shock Bay
- `limbo-arena-silo.webp` — Launch Silo
- `limbo-arena-reactor.webp` — Reactor Core
- `limbo-arena-vault.webp` — High-Voltage Vault

Players switch arenas from the stage top-right pill or Settings. The choice is stored per game in `localStorage`. Dice defaults to Pain Ward and Limbo defaults to Shock Bay when no preference is saved.

Looping plates live in `public/arenas/`:
- `dice-arena-ward.mp4` — Pain Ward
- `limbo-arena-shockbay.mp4` — Shock Bay

Each arena config supports `imageSrc` and optional `videoSrc`. The still plate is the video poster and fallback.
