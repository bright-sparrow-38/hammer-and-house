// audio.js — rink sounds synthesized with WebAudio, no assets: the low rumble
// of granite on pebbled ice, the crack of a takeout, brush scrub while
// sweeping, and a small crowd swell when an end is stolen. Everything is
// created lazily on the first user gesture, as browsers require.

let ctx = null;
let master = null;
let rumble = null;   // {source, gain, filter} while a stone slides
let scrub = null;    // brush noise while sweeping

export function unlockAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
}

function noiseBuffer(seconds = 2) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

function loopedNoise(filterType, frequency, q = 0.8) {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer();
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  source.connect(filter).connect(gain).connect(master);
  source.start();
  return { source, gain, filter };
}

// Called every frame with the fastest stone's speed; the rumble tracks it.
export function slideSound(speed) {
  if (!ctx) return;
  if (!rumble) rumble = loopedNoise('lowpass', 320);
  const level = Math.min(0.34, speed / 1400);
  rumble.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.08);
  rumble.filter.frequency.setTargetAtTime(180 + speed * 0.9, ctx.currentTime, 0.1);
}

export function sweepSound(on) {
  if (!ctx) return;
  if (!scrub) scrub = loopedNoise('bandpass', 2400, 0.6);
  // Scrubbing pulses like real brush strokes.
  const t = ctx.currentTime;
  scrub.gain.gain.cancelScheduledValues(t);
  if (on) {
    for (let i = 0; i < 6; i++) {
      scrub.gain.gain.setValueAtTime(0.16, t + i * 0.16);
      scrub.gain.gain.linearRampToValueAtTime(0.05, t + i * 0.16 + 0.12);
    }
  } else {
    scrub.gain.gain.setTargetAtTime(0, t, 0.05);
  }
}

// Granite on granite: a short bright crack plus a low thock, scaled by how
// hard the stones met.
export function collisionSound(impact) {
  if (!ctx) return;
  const strength = Math.min(1, impact / 320);
  if (strength < 0.04) return;
  const t = ctx.currentTime;
  const crack = ctx.createBufferSource();
  crack.buffer = noiseBuffer(0.12);
  const crackFilter = ctx.createBiquadFilter();
  crackFilter.type = 'highpass';
  crackFilter.frequency.value = 1800;
  const crackGain = ctx.createGain();
  crackGain.gain.setValueAtTime(0.5 * strength, t);
  crackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
  crack.connect(crackFilter).connect(crackGain).connect(master);
  crack.start(t);

  const thock = ctx.createOscillator();
  thock.type = 'sine';
  thock.frequency.setValueAtTime(210, t);
  thock.frequency.exponentialRampToValueAtTime(90, t + 0.14);
  const thockGain = ctx.createGain();
  thockGain.gain.setValueAtTime(0.4 * strength, t);
  thockGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
  thock.connect(thockGain).connect(master);
  thock.start(t);
  thock.stop(t + 0.18);
}

export function releaseSound() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(520, t);
  osc.frequency.exponentialRampToValueAtTime(340, t + 0.12);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.08, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + 0.16);
}

// A little arena swell for a steal or a win; a soft sigh for the opposite.
export function crowdSound(happy) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const swell = loopedNoise('bandpass', happy ? 900 : 500, 0.4);
  swell.gain.gain.setValueAtTime(0, t);
  swell.gain.gain.linearRampToValueAtTime(happy ? 0.22 : 0.1, t + 0.35);
  swell.gain.gain.linearRampToValueAtTime(0, t + 1.6);
  setTimeout(() => { try { swell.source.stop(); } catch { /* already done */ } }, 1800);
  if (happy) {
    [523, 659, 784].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.09, t + i * 0.12 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.12 + 0.5);
      osc.connect(gain).connect(master);
      osc.start(t + i * 0.12);
      osc.stop(t + i * 0.12 + 0.55);
    });
  }
}

export function uiClick() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.value = 880;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.03, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + 0.06);
}
