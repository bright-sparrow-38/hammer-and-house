// shots.js — deterministic staging scenes for the entry screenshots. One
// story across all four frames: end six of six, Lanterns leading Frostbite
// 5–4, hammer with the Lanterns, and a house worth fighting over. The same
// numbers appear on the scoreboard, the codex ladder and the final grid.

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
    placed(0, hx + 44, hy + 38, -0.4),         // second counter
    placed(1, hx + 38, hy - 72, 1.2),          // Frostbite biting the 8-foot
    placed(1, hx - 96, hy + 74, 0.2),          // Frostbite on the 12-foot edge
    placed(0, hx - 150, hy - 96, -0.9),        // Lanterns guard, top side
    placed(1, SHEET.hogX + 92, hy + 8, 0.5),   // Frostbite centre guard (FGZ)
    placed(0, hx - 196, hy + 118, 1.5),        // Lanterns corner guard
    placed(1, hx + 108, hy - 30, -1.1),        // Frostbite back of the house
  ];
}

// Five ends already on the board: 5–4 Lanterns, hammer back with them
// because Frostbite took a single in the fifth.
function matchInSixth() {
  const match = newMatch(2);
  match.end = 6;
  match.hammer = 0;
  match.score = [5, 4];
  match.endScores = [
    { points: [0, 2], hammer: 1, blank: false },
    { points: [2, 0], hammer: 0, blank: false },
    { points: [0, 1], hammer: 1, blank: false },
    { points: [3, 0], hammer: 0, blank: false },
    { points: [0, 1], hammer: 1, blank: false },
  ];
  match.steals = [1, 0];
  match.bestEnd = [3, 2];
  return match;
}

function careerSoFar() {
  return {
    version: 1, ladder: 2, champion: false, matches: 14, wins: 9,
    steals: 6, bestEnd: 4, stonesThrown: 412, takeouts: 37, daily: {},
  };
}

export function stageShot(name) {
  const match = matchInSixth();
  const base = {
    match,
    career: careerSoFar(),
    selectedRival: 2,
    dailyLabel: '29 DEC 2026',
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
    const runner = placed(0, 612, SHEET.centerY - 26, 1.1);
    runner.moving = true;
    runner.delivered = true;
    runner.spin = 1;
    runner.vx = 210; runner.vy = 6;
    base.stones.push(runner);
    base.screen = 'play';
    base.phase = 'sliding';
    base.sweeping = true;
    base.match.stonesThrown = 14;
    base.sweepers = [
      { x: 646, y: SHEET.centerY - 66, side: -1, phase: 0.4 },
      { x: 646, y: SHEET.centerY + 16, side: 1, phase: 1.1 },
    ];
    for (let i = 0; i < 16; i++) {
      const x = 612 - i * 17;
      const y = SHEET.centerY - 26 - i * 1.6;
      base.brushTrail.push({ x, y: y - 20, angle: 0.05, life: 1 - i / 18 });
      base.brushTrail.push({ x: x - 8, y: y + 22, angle: -0.04, life: 1 - i / 16 });
    }
    base.coverLine = true;
    base.message = 'Hammer stone running — sweepers are on it!';
    return base;
  }

  if (name === 'aim') {
    base.screen = 'play';
    base.phase = 'aim';
    base.match.stonesThrown = 13;
    base.message = '';
    return base;
  }

  if (name === 'codex') {
    base.screen = 'codex';
    base.phase = 'aim';
    return base;
  }

  // clear: the sixth end went for two; the grid tells the whole match.
  match.endScores.push({ points: [2, 0], hammer: 0, blank: false });
  match.score = [7, 4];
  match.over = true;
  match.winner = 0;
  match.stonesThrown = 16;
  base.screen = 'summary';
  base.phase = 'matchOver';
  base.career = { ...careerSoFar(), matches: 15, wins: 10, steals: 7 };
  return base;
}
