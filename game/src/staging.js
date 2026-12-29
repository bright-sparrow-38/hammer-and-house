// staging.js — deterministic staging scenes for the entry screenshots. One
// story across all four frames: end six of six, Lanterns leading Frostbite
// 5–4, hammer stone in hand, counting two with a draw for three on. The
// same numbers appear on the scoreboard, the codex ladder and the final
// grid: steals in the third and fourth (hammer retained after a steal),
// 8–4 final.

import { SHEET } from './config.js';
import { makeStone } from './physics.js';
import { newMatch } from './rules.js';

function placed(team, x, y, angle = 0.4) {
  const stone = makeStone(team, x, y);
  stone.angle = angle;
  return stone;
}

// The house as the last end found it: Lanterns counting two, a Frostbite
// stone biting the 4-foot, guards up front on both sides.
function houseStones() {
  const hx = SHEET.houseX;
  const hy = SHEET.houseY;
  return [
    placed(0, hx - 14, hy - 18, 0.7),          // shot stone, biting the button
    placed(0, hx + 48, hy + 42, -0.4),         // second counter
    placed(1, hx + 42, hy - 80, 1.2),          // Frostbite biting the 8-foot
    placed(1, hx - 108, hy + 84, 0.2),         // Frostbite on the 12-foot edge
    placed(0, hx - 176, hy - 104, -0.9),       // Lanterns guard, top side
    placed(1, SHEET.hogX + 64, hy + 8, 0.5),   // Frostbite centre guard (FGZ)
    placed(0, hx - 214, hy + 128, 1.5),        // Lanterns corner guard
    placed(1, hx + 122, hy - 34, -1.1),        // Frostbite back of the house
  ];
}

// Five ends already on the board: 5–4 Lanterns. Frostbite opened with
// hammer and took two; the Lanterns answered, then stole the third AND
// the fourth — a steal leaves hammer with the team that held it, so
// Frostbite kept last stone and kept losing the end. Frostbite finally
// scored in the fifth and handed hammer over for the last end. Every
// hammer dot in the final grid follows from the end before it.
function matchInSixth() {
  const match = newMatch(2);
  match.end = 6;
  match.hammer = 0;
  match.score = [5, 4];
  match.endScores = [
    { points: [0, 2], hammer: 1, blank: false },
    { points: [2, 0], hammer: 0, blank: false },
    { points: [1, 0], hammer: 1, blank: false },  // steal one
    { points: [2, 0], hammer: 1, blank: false },  // steal two, hammer retained
    { points: [0, 2], hammer: 1, blank: false },
  ];
  match.steals = [2, 0];
  match.bestEnd = [2, 2];
  return match;
}

function careerSoFar() {
  return {
    version: 1, ladder: 2, champion: false, matches: 14, wins: 9,
    steals: 6, bestEnd: 4, stonesThrown: 412, takeouts: 37,
    daily: {
      20261226: { won: true, score: [6, 3] },
      20261227: { won: true, score: [5, 4] },
      20261228: { won: false, score: [4, 6] },
      20261229: { won: true, score: [7, 2] },
    },
  };
}

export function stageShot(name) {
  const match = matchInSixth();
  const base = {
    match,
    career: careerSoFar(),
    selectedRival: 2,
    dailyLabel: '29 DEC 2026',
    today: new Date(2026, 11, 29),
    stones: houseStones(),
    brushTrail: [],
    sweepers: [],
    message: '',
    subMessage: '',
    banner: '',
    shotType: 'draw',
    spin: 1,
    weight: 35,
    aimAngle: -0.16,
    deliveredTeam: 0,
    sweeping: false,
    preview: null,
    lastEnd: null,
    hit: [],
  };

  if (name === 'play') {
    // Cover: the hammer stone running, both sweepers scrubbing, brush trail
    // polished into the ice behind it, house and scoreboard in frame.
    // On the exact line the aim preview promised: delivered high at
    // weight 35, swept early for distance, brushes now up so the curl
    // can bring it home. Runner sits on that preview path at x=688.
    const runner = placed(0, 688, 368, 1.1);
    runner.moving = true;
    runner.delivered = true;
    runner.spin = 1;
    runner.vx = 300; runner.vy = 2;
    base.stones.push(runner);
    base.screen = 'play';
    base.phase = 'sliding';
    base.sweeping = false;
    base.match.stonesThrown = 16;  // the hammer stone, last of the end
    base.sweepers = [
      { x: 714, y: 326, side: -1, phase: 0.4 },
      { x: 714, y: 410, side: 1, phase: 1.1 },
    ];
    // The polished trail the early sweeping left, bending with the line.
    for (let i = 0; i < 18; i++) {
      const x = 688 - i * 18;
      const y = 368 + i * 1.1;
      base.brushTrail.push({ x, y: y - 20, angle: 0.03, life: 1 - i / 20 });
      base.brushTrail.push({ x: x - 8, y: y + 22, angle: -0.03, life: 1 - i / 18 });
    }
    base.iceFactor = 1.0;
    base.telemetry = {
      speed: 300, curl: '18.4', travelLeft: 592, sweeping: false, iceFactor: 1.0,
    };
    base.coverLine = true;
    base.message = 'Brushes up — let it curl home for three!';
    return base;
  }

  if (name === 'aim') {
    // Hammer in hand: fifteen stones gone, one red pip left. The preview
    // shows both futures — no sweep curls in for three, swept all the way
    // runs straight into the top guard. The skip's call: let it curl.
    base.screen = 'play';
    base.phase = 'aim';
    base.match.stonesThrown = 15;
    base.message = '';
    return base;
  }

  if (name === 'codex') {
    // Same moment as the aim frame, codex open over the live match.
    base.screen = 'codex';
    base.phase = 'aim';
    base.match.stonesThrown = 15;
    return base;
  }

  // clear: the draw curled in for three; the grid tells the whole match.
  match.endScores.push({ points: [3, 0], hammer: 0, blank: false });
  match.score = [8, 4];
  match.bestEnd = [3, 2];
  match.over = true;
  match.winner = 0;
  match.stonesThrown = 16;
  // The hammer stone where the preview promised: curled in at (976, 417),
  // third counter, house still visible beside the summary panel.
  base.stones.push(placed(0, 976, 417, 2.2));
  base.screen = 'summary';
  base.phase = 'matchOver';
  base.career = { ...careerSoFar(), matches: 15, wins: 10, steals: 8 };
  return base;
}
