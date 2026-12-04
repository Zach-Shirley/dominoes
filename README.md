# Dominoes

**Status: Finished (v1.0, December 2026).** Playable on desktop and phones, installable, plays offline.

Double-six dominoes in a dark, glossy style. **Block** and **Draw** variants, 2 to 4 players (you plus bots), three bot levels, and a match to 50, 100 or 150 points.

**Play:** https://zach-shirley.github.io/dominoes/ · also in the [Foundry Arcade](https://foundry-arcade.vercel.app)

![Dominoes on a phone](docs/screenshot.png)

## Rules

- 28 tiles, 7 dealt to each player. The highest double (or highest tile) opens and is played automatically.
- Play a tile matching either open end. If a tile fits both ends, tap it, then tap the glowing end.
- **Draw:** with nothing to play you draw from the boneyard until something fits (with 4 players all 28 tiles are dealt, so nothing is left to draw). **Block:** you pass.
- Go out to win the round and score all the pips left in the other hands. If everyone is stuck, the lowest hand wins the difference. First to the target wins the match.

## Two humans, one device

With 2 players choose "Friend (pass the device)": a cover screen hides each hand until the next player taps to reveal theirs.

## Bots

- **Easy:** random legal play.
- **Medium:** heavy tiles and doubles first, with a little noise.
- **Hard:** the same, plus it keeps the suits it holds many of and tracks which numbers each opponent has passed on, then leaves those numbers open for them.

## Controls

Tap a glowing tile; arrow keys pick a tile, Enter plays, `L`/`R` choose an end, `D` draws, `P` or Esc closes the menu.

## Run it locally

```
npm install
npm run dev        # http://127.0.0.1:5621
npm test
npm run build      # base "/"
BASE_PATH=/play/dominoes/ npm run build
```

On Git Bash for Windows, set `MSYS_NO_PATHCONV=1` before passing `BASE_PATH`. The service worker uses relative URLs, so the same build works at `/` and under `/play/dominoes/` (how the Foundry Arcade hub hosts it). Music and sounds are synthesised in the browser: no audio files.

## Tech

Vite + TypeScript, no runtime dependencies. `src/engine.ts` is pure and tested (deal, legal plays, drawing, passing, scoring, whole games for every player count, variant and bot level, and hard beating easy).

## License

All rights reserved; source is public to read.
