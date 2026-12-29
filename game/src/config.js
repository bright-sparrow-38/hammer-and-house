// config.js — sheet geometry, ice physics and the weight dial: every
// number the match is tuned by. Teams and rivals live in teams.js, the
// shot catalogue in calls.js. Nothing here changes while a match runs;
// the other modules read it and never write it.

export const VIEW = { width: 1280, height: 800 };

// The sheet, seen from above, hack on the left and the house on the right.
// Coordinates are logical pixels in the 1280x800 view; physics runs in the
// same space so what the player sees is exactly what the simulation does.
export const SHEET = {
  left: 46, right: 1234, top: 168, bottom: 676, // playable ice inside the boards
  hackX: 158,               // where every stone is delivered from
  centerY: 422,             // the centre line
  houseX: 1032, houseY: 422,
  houseR: 162,              // the 12-foot ring
  ring8: 108, ring4: 54, buttonR: 18,
  hogX: 768,                // far hog line: a stone must fully cross it
  backX: 1196,              // back line: past it a stone is out
  teeX: 1032,
  stoneR: 19,
};

// Ice physics. Friction is a constant deceleration, so stopping distance is
// v^2 / (2a) and the weight meter can promise an honest landing spot.
// Curl is a lateral acceleration that grows as the stone slows, which is
// why a curling stone bends most near the end of its travel. Sweeping
// multiplies friction by 0.7 (+43% travel) and curl by 0.42 (−58% bend).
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
  speedToStopAt(distance, iceFactor = 1) {
    return Math.sqrt(2 * ICE.friction * iceFactor * Math.max(0, distance));
  },
  labelFor(weight) {
    if (weight < 33) return 'GUARD WEIGHT';
    if (weight < 46) return 'DRAW WEIGHT';
    if (weight < 58) return 'HACK WEIGHT';
    if (weight < 76) return 'HIT WEIGHT';
    return 'PEEL WEIGHT';
  },
  bandFor(weight) {
    if (weight < 33) return '0–32';
    if (weight < 46) return '33–45';
    if (weight < 58) return '46–57';
    if (weight < 76) return '58–75';
    return '76–100';
  },
};
