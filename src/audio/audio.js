// Every sound is synthesised live: swell and surf, the hum and chimes of the city, the
// closed-in hush below, humpback song, rising turbulence, the breach, and a spare score.
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../core/math.js';

export function createAudio() {
  let ctx = null, master, comp, verb, verbIn, airLP, airBus, underBus, whaleBus, fxBus, musicBus;
  let ocean, shore, cityHum, drone, turb, hiss;
  let muted = false, volume = 0.75, lastP = null, nextCall = 6, nextChime = 2, nextBubble = 1, nextPing = 2, chordAt = 0, chordI = 0, lastFilm = null, lastEvent = 0;
  const right = new THREE.Vector3();
  const L = { cam: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, -1), y: 5 };

  const noiseBuf = (secs, kind) => {
    const b = ctx.createBuffer(2, ctx.sampleRate * secs, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c); let l = 0, b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < d.length; i++) {
        const w = Math.random() * 2 - 1;
        if (kind === 'brown') { l = (l + 0.021 * w) / 1.02; d[i] = l * 3.4; }
        else if (kind === 'pink') { b0 = 0.997 * b0 + 0.029 * w; b1 = 0.985 * b1 + 0.041 * w; b2 = 0.95 * b2 + 0.073 * w; d[i] = (b0 + b1 + b2 + w * 0.05) * 0.9; }
        else d[i] = w;
      }
      const f = Math.floor(ctx.sampleRate * 0.4);
      for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[d.length - f + i] * (1 - k); }
    }
    return b;
  };
  let white, brown, pink;
  const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const F = (type, freq, q, to) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; if (to) f.connect(to); return f; };
  const loop = (buf, rate, to) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = buf.duration - 0.4; s.playbackRate.value = rate; s.connect(to); s.start(0, Math.random() * 2); return s; };
  const bed = (buf, type, freq, q, bus, rate = 1) => { const g = G(0, bus), f = F(type, freq, q, g); loop(buf, rate, f); return { g, f }; };
  const set = (param, v, tc = 0.25) => param.setTargetAtTime(v, ctx.currentTime, tc);

  function start() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 18; comp.ratio.value = 4; comp.attack.value = 0.006; comp.release.value = 0.35; comp.connect(ctx.destination);
    master = G(0, comp); set(master.gain, muted ? 0 : volume, 0.8);
    verb = ctx.createConvolver();
    { const n = ctx.sampleRate * 4.2, b = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let l = 0; for (let i = 0; i < n; i++) { const t = i / n; l += ((Math.random() * 2 - 1) - l) * (0.6 - t * 0.45); d[i] = l * Math.pow(1 - t, 2.6) * (i < 600 ? i / 600 : 1); } } verb.buffer = b; }
    verbIn = G(0.62, verb); verb.connect(master);
    airLP = F('lowpass', 18000, 0.4, master);
    airBus = G(1, airLP); underBus = G(1, master); whaleBus = G(0.9, master); fxBus = G(1, master); musicBus = G(0.5, master);
    whaleBus.connect(verbIn); musicBus.connect(verbIn); fxBus.connect(G(0.35, verbIn));
    white = noiseBuf(5, 'white'); brown = noiseBuf(7, 'brown'); pink = noiseBuf(6, 'pink');
    ocean = bed(brown, 'lowpass', 420, 0.5, airBus, 0.9);
    hiss = bed(pink, 'highpass', 2600, 0.4, airBus, 1.0);
    shore = bed(pink, 'bandpass', 900, 0.55, airBus, 0.82);
    drone = bed(brown, 'lowpass', 150, 1.4, underBus, 0.55);
    turb = bed(brown, 'lowpass', 90, 3.2, fxBus, 0.7);
    cityHum = { g: G(0, airBus) }; cityHum.g.connect(G(0.5, verbIn));
    for (const [fq, a] of [[110, 0.5], [164.8, 0.28], [220.4, 0.16], [329.1, 0.07]]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fq; const g = G(a * 0.12, cityHum.g); o.connect(g); const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07 + Math.random() * 0.2; const lg = G(a * 0.06); lfo.connect(lg); lg.connect(g.gain); o.start(); lfo.start(); }
    chordAt = ctx.currentTime + 0.4;
  }

  const spatial = (pos, ref, bus) => {
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const d = pos ? L.cam.distanceTo(pos) : 0;
    let pan = 0;
    if (pos) { right.crossVectors(L.fwd, THREE.Object3D.DEFAULT_UP).normalize(); pan = clamp((pos.x - L.cam.x) * right.x / (d + 8) + (pos.z - L.cam.z) * right.z / (d + 8), -0.85, 0.85); }
    const g = G(ref / (ref + d));
    if (p) { p.pan.value = pan; g.connect(p); p.connect(bus); } else g.connect(bus);
    return g;
  };
  const env = (g, t, a, peak, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const osc = (type, t, dur) => { const o = ctx.createOscillator(); o.type = type; o.start(t); o.stop(t + dur + 0.1); return o; };
  const burst = (buf, t, dur, to) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(t, Math.random() * 3); s.stop(t + dur + 0.1); return s; };

  // humpback phrases: sliding, throaty tones with formants, answered by long reverberation
  function song(pos, strength = 1, delay = 0) {
    if (!ctx) return;
    const out = spatial(pos, 90, whaleBus);
    let t = ctx.currentTime + 0.05 + delay;
    const n = 2 + (Math.random() * 3 | 0);
    for (let i = 0; i < n; i++) {
      const kind = Math.random(), dur = kind < 0.4 ? 1.8 + Math.random() * 1.8 : 0.7 + Math.random() * 1.1;
      const base = kind < 0.4 ? 72 + Math.random() * 60 : 180 + Math.random() * 260;
      const g = G(0), f = F('bandpass', base * 2.6, 1.8, g), f2 = F('lowpass', 1500, 0.7, g);
      g.connect(out); env(g, t, dur * 0.3, 0.34 * strength, dur * 0.7);
      for (const [type, mul, amp] of [['sawtooth', 1, 0.34], ['sine', 1.003, 0.95], ['triangle', 2.01, 0.28]]) {
        const o = osc(type, t, dur), a = G(amp); o.connect(a); a.connect(type === 'sawtooth' ? f : f2);
        o.frequency.setValueAtTime(base * mul, t);
        o.frequency.exponentialRampToValueAtTime(base * mul * (0.7 + Math.random() * 0.9), t + dur * 0.45);
        o.frequency.exponentialRampToValueAtTime(base * mul * (0.6 + Math.random() * 0.7), t + dur);
        const v = osc('sine', t, dur), vg = G(base * mul * 0.028); v.frequency.value = 4 + Math.random() * 3.5; v.connect(vg); vg.connect(o.frequency);
      }
      f.frequency.setValueAtTime(base * 2, t); f.frequency.linearRampToValueAtTime(base * (3 + Math.random() * 2), t + dur);
      t += dur * (0.75 + Math.random() * 0.5);
    }
  }
  function splash(pos, power) {
    if (!ctx) return;
    const t = ctx.currentTime + 0.01, out = spatial(pos, 120, fxBus);
    // body of water: broadband roar closing down over time
    const g = G(0, out), f = F('lowpass', 6000, 0.3, g); burst(pink, t, 5.5 * power + 1, f); env(g, t, 0.05, 1.5 * power, 4.4 * power + 0.8);
    f.frequency.setValueAtTime(7500, t); f.frequency.exponentialRampToValueAtTime(380, t + 4);
    // weight
    const bg = G(0, out), o = osc('sine', t, 2.6); o.connect(bg); o.frequency.setValueAtTime(92, t); o.frequency.exponentialRampToValueAtTime(27, t + 1.5); env(bg, t, 0.02, 1.35 * power * power + 0.1, 2.2);
    const rg = G(0, out), rf = F('lowpass', 170, 1.1, rg); burst(brown, t, 3, rf); env(rg, t, 0.03, 1.7 * power, 2.4);
    // the long rain afterwards
    const hg = G(0, out), hf = F('highpass', 3200, 0.5, hg); burst(white, t + 0.5, 6, hf); env(hg, t + 0.45, 0.7, 0.16 * power, 4.6);
    for (let i = 0; i < 70 * power; i++) {
      const at = t + 0.4 + Math.pow(Math.random(), 1.4) * 4.2, dg = G(0, out), df = F('bandpass', 900 + Math.random() * 4200, 9, dg);
      burst(white, at, 0.08, df); env(dg, at, 0.004, 0.1 + Math.random() * 0.22, 0.05 + Math.random() * 0.08);
    }
  }
  function blow(pos) {
    if (!ctx) return;
    const t = ctx.currentTime + 0.01, g = G(0, spatial(pos, 70, fxBus)), f = F('bandpass', 1500, 0.7, g);
    burst(pink, t, 1.8, f); env(g, t, 0.09, 0.75, 1.5); f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(2400, t + 0.3); f.frequency.exponentialRampToValueAtTime(600, t + 1.5);
  }
  function chime(strength, under) {
    const t = ctx.currentTime + 0.02, notes = [587.3, 659.3, 880, 987.8, 1174.7, 1318.5, 1760];
    const fq = notes[Math.random() * notes.length | 0] * (under ? 0.5 : 1);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const g = G(0);
    if (pan) { pan.pan.value = Math.random() * 1.4 - 0.7; g.connect(pan); pan.connect(airBus); pan.connect(verbIn); } else { g.connect(airBus); g.connect(verbIn); }
    for (const [m, a] of [[1, 1], [2.76, 0.22], [5.4, 0.07]]) { const o = osc('sine', t, 2.8); o.frequency.value = fq * m; const ag = G(a); o.connect(ag); ag.connect(g); }
    env(g, t, 0.012, 0.045 * strength, 2.4);
  }
  function bubble() {
    const t = ctx.currentTime + 0.01, g = G(0, underBus), o = osc('sine', t, 0.2), f0 = 260 + Math.random() * 700;
    o.connect(g); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 2.1, t + 0.09); env(g, t, 0.006, 0.025 + Math.random() * 0.04, 0.1);
  }
  function ping() {
    const t = ctx.currentTime + 0.01, g = G(0, underBus), o = osc('sine', t, 1.6); o.frequency.value = 1240; o.connect(g); g.connect(verbIn); env(g, t, 0.005, 0.12, 1.2);
  }

  // the score: slow suspended chords that open up when the whale does
  const CHORDS = [[73.42, 146.8, 220, 293.7, 329.6], [58.27, 116.5, 233.1, 293.7, 349.2], [87.31, 174.6, 261.6, 329.6, 392], [65.41, 130.8, 196, 293.7, 329.6]];
  function pad(notes, dur, level, bright) {
    const t = ctx.currentTime + 0.05;
    notes.forEach((fq, i) => {
      const g = G(0, musicBus), f = F('lowpass', 420 + bright * 1900 + i * 90, 0.6, g);
      for (const det of [-6, 7]) { const o = osc(i < 2 ? 'sine' : 'sawtooth', t, dur + 4); o.frequency.value = fq; o.detune.value = det + Math.random() * 3; o.connect(f); }
      const peak = level * (i < 2 ? 0.1 : 0.028);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + dur * 0.45); g.gain.linearRampToValueAtTime(peak * 0.8, t + dur * 0.8); g.gain.linearRampToValueAtTime(0.0001, t + dur + 3.5);
    });
  }
  function swell(power) {
    const t = ctx.currentTime + 0.05;
    [146.8, 220, 293.7, 440, 587.3, 880].forEach((fq, i) => {
      const g = G(0, musicBus), f = F('lowpass', 300, 0.8, g);
      for (const det of [-9, 0, 8]) { const o = osc('sawtooth', t, 13); o.frequency.value = fq; o.detune.value = det; o.connect(f); }
      f.frequency.setValueAtTime(260, t); f.frequency.exponentialRampToValueAtTime(2600 + i * 200, t + 4.6); f.frequency.exponentialRampToValueAtTime(500, t + 12);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.036 * power / (1 + i * 0.22), t + 4.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 12.5);
    });
  }

  function update(s) {
    L.cam.copy(s.cam.position); L.fwd.copy(s.fwd); L.y = s.y;
    if (!ctx || ctx.state !== 'running') { lastP = s.p; return; }
    const under = smooth(0.25, -0.5, s.y), depth = smooth(0, -70, s.y);
    const quiet = s.paused ? 0.25 : 1;
    const t = s.time, now = ctx.currentTime;
    const coast = Math.exp(-Math.pow(Math.max(0, Math.abs(s.ground + 1) - 1) / 9, 2));
    const cityD = Math.hypot(L.cam.x - 30, L.cam.z + 520, L.cam.y * 0.6);
    const high = smooth(60, 330, s.y);
    set(airLP.frequency, lerp(18000, 330, under), 0.07);
    set(airBus.gain, lerp(1, 0.42, under) * quiet);
    set(ocean.g.gain, (0.3 + 0.1 * Math.sin(t * 0.37) + 0.06 * Math.sin(t * 0.91)) * (1 - high * 0.55));
    set(ocean.f.frequency, 360 + 130 * Math.sin(t * 0.23) + high * 200);
    set(hiss.g.gain, 0.014 + high * 0.03);
    const wave = Math.pow(0.5 + 0.5 * Math.sin(t * 0.74), 3) + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.49 + 2), 4);
    set(shore.g.gain, coast * (0.035 + wave * 0.24) * (1 - high), 0.18);
    set(shore.f.frequency, 620 + wave * 900, 0.2);
    set(cityHum.g.gain, clamp(1 - cityD / 560, 0, 1) * 0.85 * (1 - under * 0.4), 0.6);
    set(drone.g.gain, under * (0.55 + depth * 0.35) * quiet);
    const rise = s.p === null ? 0 : smooth(-7.5, -1.4, s.p) * smooth(1.2, -0.9, s.p);
    set(turb.g.gain, rise * 1.5 * quiet, 0.2); set(turb.f.frequency, 70 + rise * 380, 0.2);

    if (now > nextChime) { const k = clamp(1 - cityD / 480, 0, 1); if (k > 0.02) chime(k, under > 0.5); nextChime = now + 0.35 + Math.random() * 1.7; }
    if (under > 0.5 && now > nextBubble) { bubble(); nextBubble = now + 0.08 + Math.random() * 0.8; }
    if (s.sub && now > nextPing) { ping(); nextPing = now + 4.2; }
    if (s.film === null) { if (!s.paused && now > nextCall && s.p === null) { song(s.whale, under > 0.5 ? 1 : 0.65); nextCall = now + 13 + Math.random() * 16; } }
    else if (lastFilm !== null && s.film > lastFilm && s.film - lastFilm < 1) for (const [at, k] of [[19.6, 0.55], [26.2, 1], [31.2, 0.9], [53.6, 0.85]]) if (lastFilm < at && s.film >= at) song(s.whale, k);
    lastFilm = s.film;
    if (now > chordAt) { const hush = s.film !== null && s.film > 24.5 && s.film < 31 ? 0.45 : 1; pad(CHORDS[chordI++ % CHORDS.length], 8.5, 0.85 * hush, s.film !== null && s.film > 51 ? 0.55 : 0.15); chordAt = now + 8.2; }

    if (s.p !== null && lastP !== null && s.p > lastP && s.p - lastP < 0.9 && !s.paused) {
      const hit = (at) => lastP < at && s.p >= at;
      const at = (x, z) => new THREE.Vector3(x, 0, z);
      if (hit(-5.6)) swell(1);
      if (hit(-3.2)) song(s.whale, 0.75);
      if (hit(-0.25)) splash(at(3, -126.2), 0.72);
      if (hit(7.38)) splash(at(-19.5, -118.6), 1.0);
      if (hit(8.74)) splash(at(-19.5, -118.6), 0.55);
      if (hit(9.23)) splash(at(5, -127.5), 0.4);
      if (hit(BLOW)) blow(s.whale);
    }
    lastP = s.p;
  }
  const BLOW = 19.7;

  let tap = null;
  return {
    start, update,
    stream() { if (!ctx) return null; if (!tap) { tap = ctx.createMediaStreamDestination(); comp.connect(tap); } return tap.stream; },
    event(name, pos) {
      if (!ctx || ctx.state !== 'running') return;
      if (ctx.currentTime - lastEvent < 0.5) return; lastEvent = ctx.currentTime;
      if (name === 'blow') blow(pos);
      else if (name === 'surface') { const t = ctx.currentTime + 0.01, g = G(0, fxBus), f = F('bandpass', 700, 0.6, g); burst(pink, t, 0.9, f); env(g, t, 0.04, 0.34, 0.65); f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(240, t + 0.6); }
    },
    setVolume(v) { volume = clamp(v, 0, 1); if (ctx && !muted) set(master.gain, volume, 0.08); },
    toggleMute() { muted = !muted; if (ctx) set(master.gain, muted ? 0 : volume, 0.08); return muted; },
    visible(v) { if (!ctx) return; if (v) ctx.resume(); else ctx.suspend(); },
  };
}
