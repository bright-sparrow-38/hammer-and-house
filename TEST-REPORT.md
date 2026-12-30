# Test report — Hammer & House

Clean-checkout acceptance, run from a fresh clone of the public
repository (no local files, no dependencies to install; Node standard
library only).

```text
Repository: https://github.com/bright-sparrow-38/hammer-and-house
Base commit: 8b6d06f (this report and the preview-consistency checks
             land in the commit that adds this file)
Node version: v24.22.1 (Node 22+ required)
Commands:
  node tests/ledger.mjs
  node tests/physics-rules.mjs
  node tests/save-daily.mjs
  node tests/ai-batch.mjs
  node tests/match-integration.mjs
Test files: tests/ledger.mjs (27), tests/physics-rules.mjs (44),
            tests/save-daily.mjs (31), tests/ai-batch.mjs (21),
            tests/match-integration.mjs (12)
Total tests: 135
Passed: 135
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
(SPEED 212 / CURL 25.1 / TRAVEL 296) is read off the simulated stone
and asserted by `tests/ledger.mjs`.
