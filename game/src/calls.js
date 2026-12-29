// calls.js — the five calls a skip can make. Choosing one sets a suggested
// weight and tells the player what the shot is trying to do; aim and turn
// stay theirs. The codex diagrams and the delivery bar both read this list.

export const SHOT_TYPES = [
  {
    id: 'draw', name: 'DRAW', weight: 37,
    blurb: 'Slide into the house and stop on the button.',
    detail: 'Draw weight, gentle turn. Sweep late to hold the line.',
  },
  {
    id: 'guard', name: 'GUARD', weight: 30,
    blurb: 'Park in front of the house to protect a counter.',
    detail: 'Stops in the free guard zone, where it cannot be removed early.',
  },
  {
    id: 'takeout', name: 'TAKEOUT', weight: 66,
    blurb: 'Hit their counting stone and roll clear.',
    detail: 'Hit weight. Aim at the stone, let the curl bring you onto it.',
  },
  {
    id: 'freeze', name: 'FREEZE', weight: 36,
    blurb: 'Rest touching their stone, hard to remove cleanly.',
    detail: 'Draw weight with a target: stop frozen against their counter.',
  },
  {
    id: 'raise', name: 'RAISE', weight: 55,
    blurb: 'Tap your own guard forward into the house.',
    detail: 'Firm weight into your front stone; it promotes, yours stays.',
  },
];
