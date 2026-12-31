# Test report — Hammer & House

Clean-checkout acceptance, run from a fresh clone of the public
repository (no local files, no dependencies to install; Node standard
library only).

```text
Repository: https://github.com/bright-sparrow-38/hammer-and-house
Base commit: 470ee17 (the decider/takeout/brush-plan checks land in
             the commit that updates this report)
Node version: v24.22.1 (Node 22+ required)
Commands:
  node tests/ledger.mjs
  node tests/physics-rules.mjs
  node tests/save-daily.mjs
  node tests/ai-batch.mjs
  node tests/match-integration.mjs
Test files: tests/ledger.mjs (41), tests/physics-rules.mjs (50),
            tests/save-daily.mjs (31), tests/ai-batch.mjs (27),
            tests/match-integration.mjs (12)
Total tests: 161
Passed: 161
Failed: 0
Skipped: 0
Duration: ~19 s for all five files
Exit codes: 0 for every file (any failure exits non-zero)
```

The hand-in program is verified the same way from the clean clone,
twice into the same output directory (the directory itself is never
removed; both runs exit 0 and write a byte-identical dossier):

```text
MAKEFUN_OUTPUT_DIR=out node main.ts   # exit 0, writes dossier.json
MAKEFUN_OUTPUT_DIR=out node main.ts   # exit 0, identical dossier.json
```

Screenshot evidence: `screenshots/1-play.jpg`, `2-aim.jpg`,
`3-takeout.jpg`, `4-clear.jpg` are four distinct 1280×800 images
(distinct SHA-256), each at most 262144 bytes, generated from the
deterministic staging replays in `game/src/staging.js` (`?shot=play`,
`aim`, `takeout`, `clear`); the cover telemetry (SPEED 212 / CURL 25.1
/ EST. TRAVEL 296) is read off the simulated stone and asserted by
`tests/ledger.mjs`. A normal-entry browser smoke (menu → codex in/out
→ match → aim → brush-plan cycle → deliver → sweep → AI reply) passes
alongside the headless suite.

Anchors covered above: free-guard legal displacement vs knock-out
with whole-field rollback and hog-line protection inheritance; AI
candidates scored after the formal rulings (fifth stone avoids the
violation, sixth may clear); searched and executed AI sweeping replay
the identical policy at ice 0.96/1.00/1.04 (rest within 2px, equal
swept substeps); first contact reported apart from final rest;
landing range sampled at five weights with contact-risk flag; takeout
consequence against a sitting two reads 2 → 1.

Decider anchors: the staged last end starts 5–6 down with hammer and
one counting, and `finalStoneStakes` derives "2 to win" from that
state alone (null earlier in the end, null when already ahead, null
before the last end). The same aim replayed under three sweeping
policies through the formal rulings leaves counting at one with no
sweep (6–6, extra end) and with sweep-all (own guard contacted), and
counts two only under the selected mid-sheet brush plan (7–6); the
planned preview rest equals the simulated plan rest. The third
screenshot is a replayed end-three takeout whose single ShotResult —
before/after fields, first contact on the shot stone, target removed
out of play, thrown stone counting — flips FRO 2 → LAN 1 by
`currentScore` on its own fields, deterministically across stagings.
