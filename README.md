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
the same seeded ice, on the UTC calendar, so the whole world plays the
same day at the same moment.

The physics is a deterministic curling-inspired model — constant
friction, speed-dependent curl, sweeping that reduces both, equal-mass
disc collisions at a fixed 1/240 s timestep — shared verbatim by the
live stone, the aim preview and the AI's shot search. It is a playable
model of the sport's decisions, not a full simulation of granite and
pebble.

## How to play

- **Aim** with the mouse. The bold dotted PLAN line is your selected
  brush plan — sweep inside its window, brushes up after — simulated
  with the same physics step as the delivered stone, curl and all,
  and priced with the count it leaves. The faint lines either side
  are the never-swept and always-swept extremes. A ring marks where
  the stone promises to stop, a cross where it first makes contact.
  The PLAN button (or T) moves the window early, mid-sheet or late.
- **Weight** with the wheel, the meter, or W/S. The meter is honest:
  draw weight stops in the house, hit weight arrives with authority.
- **Turn** with Q/E or the IN/OUT buttons. The stone bends most as it
  slows — aim wide and let the curl bring it home.
- **Deliver** with a click or SPACE, then **hold to sweep**: sweeping
  reduces friction and curl in this simulation, so the stone runs
  farther and straighter, brushes polishing a visible trail into the ice.
- Call the shot first — **Draw, Guard, Takeout, Freeze, Raise** — each
  presets its weight and explains itself in the codex.

## The rules, as played here

Closest stone scores, one point per stone nearer the button than the
opponent's best. Stones dead level at the measure (within half a pixel)
are a **measured tie**: nobody counts and the hammer stays. The hammer
(last stone) passes to the team that did not score; a blank end keeps
it; scoring without it is a **steal**. A stone that stops short of the
hog line untouched is removed. For the first five stones of an end, an
opponent guard in the **free guard zone** (hog line to tee line, outside
the house) cannot be knocked out of play — the whole pre-delivery field
is restored and the thrown stone is removed. Legal displacement is fair:
pushing the guard into the house, or ticking it back over the hog line
while it stays in play, is no violation. This is a simplified four-player
rule set: the centre-line no-tick rule is not simulated. Tied after six
ends? Extra ends until somebody scores.

The opposing skip reads the house and calls her own game: guards her
counters, freezes to yours, peels when you sit two. She solves each
delivery by searching candidate angles, weights and sweeping over the
real simulated trajectories, puts every candidate through the same
formal rulings the live game applies, and executes the shared sweeping
policy her search simulated — then adds aim error that shrinks as you
climb the ladder. She sweeps her own stones, too.

## Run it

```
node serve.ts            # play at http://localhost:8080
MAKEFUN_OUTPUT_DIR=out node main.ts   # rehearse the hand-in locally
```

Plain static files, no build step, no network requests, sound synthesized
with WebAudio. Screenshot staging scenes live at
`?shot=play|aim|takeout|clear` (plus `?shot=codex`) and are
deterministic replays of one match: 5–6 down in the last end, counting
one, hammer in hand — the mid-sheet brush plan draws for the two that
win it 7–6, no sweep ties it, sweep-all finds your own guard. The
third frame replays the end-three takeout that flipped FRO 2 to LAN 1
and started a steal. The cover's running stone, brush trail and
telemetry, the takeout's before/contact/after marks and count change,
and the final frame's score all come from actually delivering stones
through the physics step under fixed inputs and settling them with
the rules, not from posed numbers.

## Architecture

One authoritative match state in `main.js`; every other module is a pure
function of it or a drawing of it. Physics never reads the HUD, scoring
never draws, and the AI only decides — it cannot touch the rules. Ice
condition travels in one explicit physics context, so preview, AI and
live stones always read the same ice.

| Module | Single responsibility |
|---|---|
| `config.js` | Sheet geometry, ice constants, weight dial |
| `physics.js` | Stone motion: friction, curl, sweeping, collisions, fixed-step context |
| `preview.js` | Aim ghost + full shot simulation on a cloned sheet (contact vs final rest kept apart) |
| `sweeping-policy.js` | The one AI sweeping decision, replayed by search and execution alike; the player's brush-plan windows |
| `rules.js` | Scoring (incl. measured tie), hammer, hog line, free guard zone, match state, final-stone stakes |
| `shot-result.js` | One delivery remembered whole: before/after fields, contact, removals, counts |
| `ai.js` | Opposing skip: situational call choice + trajectory-search delivery solving |
| `calls.js` | The five shot calls and their suggested weights |
| `teams.js` | Teams, rivals, boards |
| `match-controller.js` | Turn order, delivery, rulings, settlement, per-frame update |
| `render.js` | Scene composer: what is on screen, in what order |
| `hud.js` | Scoreboard, control bar, aim-preview lines |
| `screens.js` | Menu, shot codex, shot replay, end and match summaries |
| `ice.js` / `stone-art.js` / `draw-utils.js` | Sheet texture, stones/sweepers/trail, shared drawing vocabulary |
| `main.js` | Shell: state, clock, input, button routing |
| `staging.js` | Deterministic screenshot replays (fixture, never read by live logic) |
| `save.js` / `rng.js` / `audio.js` | Versioned career save, seeded RNG + UTC daily, synthesized sound |

The numbers on screen are the numbers in the simulation: live telemetry
(speed, curl, travel left), the ice factor per end, and a predicted-vs-
actual marker pair after every delivery.

## Tests

```
node tests/ledger.mjs            # screenshot replay arithmetic + consistency
node tests/physics-rules.mjs     # physics, collisions, FGZ, tie, frame-rate
node tests/save-daily.mjs        # save versions/schema, UTC daily, streaks
node tests/ai-batch.mjs          # AI situations + fixed-seed difficulty batch
node tests/match-integration.mjs # full fixed-seed matches, hammer chain, career
```
