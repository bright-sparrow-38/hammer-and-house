// Hammer & House — entry hand-in program (Node 22+, standard library only).
//
// The game is the game/ folder beside this file: plain static files a
// desktop browser loads offline. This program copies game/ and
// screenshots/ into the output directory and writes dossier.json there
// with the vendored make.fun library, which is the summary the judge reads.
//
//   node main.ts                                  (writes to /output)
//   MAKEFUN_OUTPUT_DIR=out node main.ts           (local rehearsal)
//   node serve.ts                                 (play it at localhost:8080)

import {
  cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps: only text_max_bytes shapes the dossier bytes; the rest
// refuse an entry the scorer would refuse anyway (a fifth screenshot, one
// over 256 KiB, an oversized game tree), so failing here beats failing there.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });

// Clear the previous hand-in one entry at a time. The output directory
// itself is never removed: in the grader it is a mount point, and deleting
// a mount point is how an entry dies before it is read. Each removal is
// guarded so one stubborn file cannot sink the whole copy.
for (const name of readdirSync(out)) {
  try {
    rmSync(join(out, name), { recursive: true, force: true });
  } catch (err) {
    console.error(`main.ts: could not clear ${name}: ${(err as Error).message}`);
  }
}

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`main.ts: dossier.json written (${dossier.length} bytes) to ${out}`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
