# Test report — Hammer & House

Clean-checkout acceptance, run from a fresh clone of the public
repository (no local files, no dependencies to install; Node standard
library only).

```text
Repository: https://github.com/bright-sparrow-38/hammer-and-house
Base commit: f65f5a0 (the R2 rules/AI-consistency checks land in the
             commit that updates this report)
Node version: v24.22.1 (Node 22+ required)
Commands:
  node tests/ledger.mjs
  node tests/physics-rules.mjs
  node tests/save-daily.mjs
  node tests/ai-batch.mjs
  node tests/match-integration.mjs
Test files: tests/ledger.mjs (27), tests/physics-rules.mjs (50),
            tests/save-daily.mjs (31), tests/ai-batch.mjs (27),
            tests/match-integration.mjs (12)
Total tests: 147
Passed: 147
Failed: 0
Skipped: 0
Duration: ~19 s for all five files
Exit codes: 0 for every file (any failure exits non-zero)
```

The hand-in program is verified the same way from the clean clone:

```text
MAKEFUN_OUTPUT_DIR=out node main.ts   # exit 0, writes dossier.json
```

Screenshot evidence: `screenshots/1-play.jpg`, `2-aim.jpg`,
`3-codex.jpg`, `4-clear.jpg` are four distinct images (distinct
SHA-256), each at most 262144 bytes, generated from the deterministic
staging replays in `game/src/staging.js`; the cover telemetry
(SPEED 212 / CURL 25.1 / EST. TRAVEL 296) is read off the simulated stone
and asserted by `tests/ledger.mjs`.

R2 consistency anchors covered above: free-guard legal displacement vs
knock-out with whole-field rollback and hog-line protection inheritance;
AI candidates scored after the formal rulings (fifth stone avoids the
violation, sixth may clear); searched and executed AI sweeping replay
the identical policy at ice 0.96/1.00/1.04 (rest within 2px, equal swept
substeps); first contact reported apart from final rest; landing range
sampled at five weights with contact-risk flag; takeout consequence
against a sitting two reads 2 → 1.
