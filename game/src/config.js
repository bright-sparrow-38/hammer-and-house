// config.js — every constant the match is tuned by: sheet geometry, ice physics,
// the two teams, the shot catalogue and the tournament ladder. Nothing here
// changes while a match runs; the other modules read it and never write it.

export const VIEW = { width: 1280, height: 800 };

// The sheet, seen from above, hack on the left and the house on the right.
// Coordinates are logical pixels in the 1280x800 view; physics runs in the
// same space so what the player sees is exactly what the simulation does.
export const SHEET = {
  left: 46, right: 1234, top: 168, bottom: 676, // playable ice inside the boards
  hackX: 158,               // where every stone is delivered from
  centerY: 422,             // the centre line
  houseX: 1032, houseY: 422,
  houseR: 148,              // the 12-foot ring
  ring8: 99, ring4: 50, buttonR: 17,
  hogX: 796,                // far hog line: a stone must fully cross it
  backX: 1196,              // back line: past it a stone is out
  teeX: 1032,
  stoneR: 17,
};

// Ice physics. Friction is a constant deceleration, so stopping distance is
// v^2 / (2a) and the weight meter can promise an honest landing spot.
// Curl is a lateral acceleration that grows as the stone slows, which is
// why a curling stone bends most near the end of its travel.
export const ICE = {
  friction: 76,             // px/s^2 of sliding deceleration
  sweepFriction: 0.7,       // sweeping multiplies friction by this
  curl: 30,                 // peak lateral acceleration, px/s^2
  sweepCurl: 0.42,          // sweeping multiplies curl by this: the line straightens
  restitution: 0.93,        // stone-on-stone bounciness (granite is lively)
  stopSpeed: 4,             // below this a stone is at rest
  spinRate: 1.9,            // visual handle rotation, rad/s at delivery
};

export const MATCH = {
  ends: 6,                  // regulation ends; a tie plays extra ends
  stonesPerEnd: 8,          // per team, thrown alternately
  fgzStones: 5,             // free-guard-zone protection for the first five stones
};

// Weight is the player's power dial, 0..100. It maps linearly to release
// speed; the meter is labelled with what each band is for.
export const WEIGHT = {
  minSpeed: 170,
  maxSpeed: 700,
  speedFor(weight) {
    return this.minSpeed + (this.maxSpeed - this.minSpeed) * (weight / 100);
  },
  weightFor(speed) {
    return ((speed - this.minSpeed) / (this.maxSpeed - this.minSpeed)) * 100;
  },
  // Speed that stops a stone after travelling `distance` unswept.
  speedToStopAt(distance) {
    return Math.sqrt(2 * ICE.friction * Math.max(0, distance));
  },
  labelFor(weight) {
    if (weight < 33) return 'GUARD WEIGHT';
    if (weight < 46) return 'DRAW WEIGHT';
    if (weight < 58) return 'HACK WEIGHT';
    if (weight < 76) return 'HIT WEIGHT';
    return 'PEEL WEIGHT';
  },
};

export const TEAMS = [
  {
    id: 'lanterns', name: 'LANTERNS', short: 'LAN',
    stone: '#d7263d', stoneDark: '#8f1224', handle: '#ff5a6e',
    kit: '#d7263d', text: '#ffffff',
  },
  {
    id: 'frostbite', name: 'FROSTBITE', short: 'FRO',
    stone: '#f2b705', stoneDark: '#9c7300', handle: '#ffd94d',
    kit: '#f2b705', text: '#3a2c00',
  },
];

// The five calls a skip can make. Choosing one sets a suggested weight and
// tells the player what the shot is trying to do; aim and turn stay theirs.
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

// Tournament ladder: four original skips, rising aim error down, strategy up.
// `error` is the standard deviation of their aim point in pixels; `smarts`
// is how often they pick the tactically right call instead of a plain draw.
export const RIVALS = [
  {
    name: 'Pippa “Pebble” Okafor', team: 'PEBBLE CLUB', tier: 'CLUB NIGHT',
    error: 26, weightError: 7, smarts: 0.35, record: 'W 3 · L 9',
    line: 'First season on the ice. Friendly, fearless, frequently long.',
  },
  {
    name: 'Marcus Vale', team: 'VALE & SONS', tier: 'REGIONAL',
    error: 17, weightError: 4.5, smarts: 0.6, record: 'W 11 · L 6',
    line: 'A draw machine. Leave the house open and he will move in.',
  },
  {
    name: 'Ingrid Solberg', team: 'SOLBERG FOUR', tier: 'NATIONAL',
    error: 10, weightError: 2.6, smarts: 0.85, record: 'W 24 · L 5',
    line: 'Freezes to your counter, then dares you to move it.',
  },
  {
    name: 'The Hammer of Åre', team: 'ÅRE ELITE', tier: 'WORLD FINAL',
    error: 5.5, weightError: 1.4, smarts: 1, record: 'W 41 · L 2',
    line: 'Nobody knows her name. Everybody knows the last stone.',
  },
];

export const DIFFICULTY_LABEL = ['CLUB', 'REGIONAL', 'NATIONAL', 'WORLD'];

// Boards around the sheet: original sponsors for an original rink.
export const BOARDS = [
  'LANTERN ICE CLUB', 'PEBBLE & SONS GRANITE', 'SWEEP HARDER',
  'FROSTBITE BREWING', 'HOUSE OF CURL', 'BUTTON UP!',
];
