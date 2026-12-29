# Hammer & House

![make.fun](https://make.fun/badge/best-curling-game-20261228-2125.svg)
![rank](https://make.fun/badge/best-curling-game-20261228-2125/bright-sparrow-38/hammer-and-house/rank.svg)
![reward](https://make.fun/badge/best-curling-game-20261228-2125/bright-sparrow-38/hammer-and-house/reward.svg)

Entered in the make.fun bounty
[Make the best curling game](https://make.fun/bounty/best-curling-game-20261228-2125).


A complete curling match in the browser: six ends, eight stones a side,
the hammer changing hands, steals, blanks, extra ends — seen from above
on a bright arena sheet, hack on the left, house on the right.

You skip the **Lanterns** (red) against four original rivals on a
tournament ladder, from Pippa "Pebble" Okafor on club night to the Hammer
of Åre in the world final. Win to climb; your career — wins, steals, best
end, takeouts — is saved between visits. A daily challenge deals everyone
the same seeded ice.

## How to play

- **Aim** with the mouse. The dotted ghost line is simulated with the real
  physics, curl and all; a ring marks where the stone promises to stop,
  a cross where it first makes contact.
- **Weight** with the wheel, the meter, or W/S. The meter is honest:
  draw weight stops in the house, hit weight arrives with authority.
- **Turn** with Q/E or the IN/OUT buttons. The stone bends most as it
  slows — aim wide and let the curl bring it home.
- **Deliver** with a click or SPACE, then **hold to sweep**: sweeping
  melts the pebble, so the stone runs farther and straighter, brushes
  polishing a visible trail into the ice.
- Call the shot first — **Draw, Guard, Takeout, Freeze, Raise** — each
  presets its weight and explains itself in the codex.

## The rules, as played here

Closest stone scores, one point per stone nearer the button than the
opponent's best. The hammer (last stone) passes to the team that did not
score; a blank end keeps it; scoring without it is a **steal**. A stone
that stops short of the hog line untouched is removed. For the first five
stones of an end, a guard in the **free guard zone** (hog line to tee
line, outside the house) cannot be knocked out — it is replaced and the
thrown stone is removed. Tied after six ends? Extra ends until somebody
scores.

The opposing skip reads the house and calls her own game: guards her
counters, freezes to yours, peels when you sit two — with aim error that
shrinks as you climb the ladder. She sweeps her own stones, too.

## Run it

```
node serve.ts            # play at http://localhost:8080
MAKEFUN_OUTPUT_DIR=out node main.ts   # rehearse the hand-in locally
```

Plain static files, no build step, no network requests, sound synthesized
with WebAudio. Screenshot staging scenes live at `?shot=play|aim|codex|clear`.

## Architecture

One authoritative match state in `main.js`; every other module is a pure
function of it or a drawing of it. Physics never reads the HUD, scoring
never draws, and the AI only decides — it cannot touch the rules.

| Module | Single responsibility |
|---|---|
| `config.js` | Sheet geometry, ice constants, weight dial |
| `physics.js` | Stone motion: friction, curl, sweeping, collisions, ice condition |
| `preview.js` | Aim ghost — the real physics step on a cloned sheet |
| `rules.js` | Scoring, hammer, hog line, free guard zone, match state |
| `ai.js` | Opposing skip: situational call choice + delivery planning |
| `calls.js` | The five shot calls and their suggested weights |
| `teams.js` | Teams, rivals, boards |
| `render.js` | Every pixel: sheet, stones, HUD, codex, summary |
| `main.js` | Match director: state, clock, input, turn order |
| `staging.js` | Deterministic screenshot scenes |
| `save.js` / `rng.js` / `audio.js` | Career save, seeded RNG, synthesized sound |

The numbers on screen are the numbers in the simulation: live telemetry
(speed, curl, travel left), the ice factor per end, and a predicted-vs-
actual marker pair after every delivery.

## Tests

```
node tests/ledger.mjs          # screenshot story arithmetic
node tests/physics-rules.mjs   # physics parameters + rules boundaries
```
