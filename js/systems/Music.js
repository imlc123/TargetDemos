// The soundtrack: a small sequencer and synthesizer built on the Web Audio API.
// Songs are data (js/data/music.js). Nothing is downloaded.
//
// Each song loops over `bars` bars of 16 steps. Every layer fades in or out with
// the level's "intensity" (0 = everyone locked, 1 = the block is free), so the music
// wakes up with the city. A lowpass "weather" filter muffles everything at low
// intensity and opens up as you free people.

import { SONGS, PHRASES } from '../data/music.js';

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// 'A4', 'C#3', 'Eb2' -> MIDI note number
export function midi(name) {
  if (typeof name === 'number') return name;
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) return 60;
  return NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (parseInt(m[3], 10) + 1) * 12;
}
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => (b <= a ? (v >= a ? 1 : 0) : (() => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); })());

// Small deterministic random numbers, so a song plays the same way every loop.
function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

// Parses 'step:note:len[:vel] step:note:len ...' into note events.
function parseMelody(str) {
  return str.trim().split(/\s+/).filter(Boolean).map((tok) => {
    const [step, note, len, vel] = tok.split(':');
    return { step: +step, notes: note.split('+').map(midi), len: +(len || 1), vel: vel === undefined ? 1 : +vel };
  });
}

// ---------------------------------------------------------------------------
// The engine works with any AudioContext (live, or an OfflineAudioContext for
// rendering previews), sending its output to `dest`.
export class MusicEngine {
  constructor(ctx, dest) {
    this.ctx = ctx;
    this.song = null;
    this.voices = 0;
    this.maxVoices = 42; // offline rendering lifts this (it queues everything up front)
    this.rand = rng(9);
    // output chain: layers -> mix -> weather lowpass -> out -> dest
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.weather = ctx.createBiquadFilter();
    this.weather.type = 'lowpass';
    this.weather.frequency.value = 900;
    this.weather.Q.value = 0.5;
    this.mix = ctx.createGain();
    this.mix.connect(this.weather);
    this.weather.connect(this.out);
    this.out.connect(dest);
    // shared effects
    this.noiseBuf = this.makeNoise();
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(2.8);
    this.reverbIn = ctx.createGain();
    this.reverbIn.connect(this.reverb);
    this.reverb.connect(this.mix);
    this.delay = ctx.createDelay(2);
    this.delayIn = ctx.createGain();
    this.delayFb = ctx.createGain();
    this.delayFb.gain.value = 0.38;
    const dlp = ctx.createBiquadFilter();
    dlp.type = 'lowpass';
    dlp.frequency.value = 2600;
    this.delayIn.connect(this.delay);
    this.delay.connect(dlp);
    dlp.connect(this.delayFb);
    this.delayFb.connect(this.delay);
    dlp.connect(this.mix);
    dlp.connect(this.reverbIn);
    // kick "sidechain": layers marked duck: true go through here
    this.duck = ctx.createGain();
    this.duck.connect(this.mix);
    this.layers = [];
    this.intensityPts = [[0, 0]];
    this.section = null;
    this.shield = false;
    this.paused = false;
  }

  makeNoise() {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    const r = rng(77);
    for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    return b;
  }

  makeImpulse(sec) {
    const n = Math.floor(this.ctx.sampleRate * sec);
    const b = this.ctx.createBuffer(2, n, this.ctx.sampleRate);
    const r = rng(5);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < n; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - i / n, 3.2);
    }
    return b;
  }

  // ---------- loading a song ----------
  load(song, at) {
    const ctx = this.ctx;
    // fade out and drop the old layers
    for (const L of this.layers) {
      L.gain.gain.cancelScheduledValues(at);
      L.gain.gain.setTargetAtTime(0, at, 0.4);
      const g = L.gain;
      setTimeout(() => { try { g.disconnect(); } catch (e) { /* gone */ } }, 4000);
    }
    this.song = song;
    this.stepDur = 60 / song.bpm / 4;
    this.loopSteps = (song.bars || 4) * 16;
    this.step = 0;
    this.nextTime = at + 0.05;
    this.rand = rng(song.seed || 9);
    this.section = song.startSection || null;
    this.delay.delayTime.setValueAtTime(this.stepDur * (song.delaySteps || 3), at);
    this.layers = song.layers.map((def) => {
      const gain = ctx.createGain();
      gain.gain.value = 0;
      gain.connect(def.duck ? this.duck : this.mix);
      if (def.delay) { const s = ctx.createGain(); s.gain.value = def.delay; gain.connect(s); s.connect(this.delayIn); }
      if (def.reverb) { const s = ctx.createGain(); s.gain.value = def.reverb; gain.connect(s); s.connect(this.reverbIn); }
      return {
        def, gain, idx: 0, arpIdx: 0,
        events: def.melody ? parseMelody(def.melody) : null,
        bassBars: def.notes ? def.notes.map((b) => b.trim().split(/\s+/).map(midi)) : null,
        // a layer can follow its own chords (e.g. a major "resolution" over the song's minor ones)
        chords: def.chords ? def.chords.map((c) => c.map(midi)) : null,
      };
    });
    this.chords = (song.chords || []).map((c) => c.map(midi));
  }

  // ---------- intensity, sections, weather ----------
  intensityAt(t) {
    let v = 0;
    for (const [pt, pv] of this.intensityPts) if (pt <= t) v = pv;
    return v;
  }

  setIntensity(v, at) {
    this.intensityPts = this.intensityPts.filter(([t]) => t < at - 5).concat([[at, clamp01(v)]]);
    this.applyMix(at);
  }

  layerLevel(L, inten) {
    const d = L.def;
    if (d.only && !d.only.includes(this.section)) return 0;
    if (d.not && d.not.includes(this.section)) return 0;
    let g = d.from === undefined ? 1 : smooth(d.from, d.to ?? d.from + 0.25, inten);
    if (d.out) g *= 1 - smooth(d.out[0], d.out[1], inten);
    return g * (d.vol ?? 0.5);
  }

  applyMix(at) {
    if (!this.song) return;
    const inten = this.intensityAt(at);
    for (const L of this.layers) L.gain.gain.setTargetAtTime(this.layerLevel(L, inten), at, 0.7);
    const lo = this.song.cutoff || 900;
    let f = lo * Math.pow(16000 / lo, Math.pow(inten, 1.3));
    if (this.shield) f = Math.min(f, 1400);
    if (this.paused) f = Math.min(f, 500);
    this.weather.frequency.setTargetAtTime(f, at, 0.6);
  }

  setSection(name, at) {
    this.section = name;
    this.applyMix(at);
  }

  setShield(on, at) {
    this.shield = on;
    this.applyMix(at);
  }

  setPaused(on, at) {
    this.paused = on;
    this.out.gain.setTargetAtTime(on ? this.vol * 0.45 : this.vol, at, 0.3);
    this.applyMix(at);
  }

  fadeTo(vol, at, time = 1.2) {
    this.vol = vol;
    this.out.gain.cancelScheduledValues(at);
    this.out.gain.setTargetAtTime(this.paused ? vol * 0.45 : vol, at, time / 3);
  }

  // ---------- the sequencer ----------
  // Queues every step that starts before `until` (seconds, in context time).
  scheduleUntil(until, now = null) {
    if (!this.song) return;
    // live play: after a pause (hidden tab), skip ahead instead of playing a burst of old notes
    if (now !== null && this.nextTime < now) this.nextTime = now + 0.05;
    while (this.nextTime < until) {
      this.playStep(this.step, this.nextTime);
      this.step = (this.step + 1) % this.loopSteps;
      this.nextTime += this.stepDur;
    }
  }

  playStep(step, t0) {
    const song = this.song;
    const swing = step % 2 ? (song.swing || 0) * this.stepDur : 0;
    const t = t0 + swing;
    const bar = Math.floor(step / 16);
    const songChord = this.chords.length ? this.chords[bar % this.chords.length] : [midi(song.root)];
    const inten = this.intensityAt(t);
    for (const L of this.layers) {
      const d = L.def;
      const chord = L.chords ? L.chords[bar % L.chords.length] : songChord;
      if (this.layerLevel(L, inten) < 0.002) { L.idx++; continue; }
      if (d.melody) {
        for (const e of L.events) if (e.step === step) this.note(d, t, e.notes, e.len, e.vel);
        continue;
      }
      // patterns repeat every bar (16 steps) or span several bars; a lone 'x' means once per bar
      let pat = d.pattern || 'x';
      if (pat.length < 16) pat = pat.padEnd(16, '.');
      const ch = pat[step % pat.length];
      if (ch === '.' || ch === ' ') continue;
      if (d.prob !== undefined && this.rand() > d.prob) continue;
      const vel = ch === '-' ? 0.5 : ch === 'X' || ch === 'o' ? 1.25 : 1;
      const len = d.len || 1;
      switch (d.type) {
        case 'drum':
          this.drum(d.inst, t, vel, ch === 'o');
          if (d.inst === 'kick' && song.sidechain) this.pump(t);
          break;
        case 'chord': {
          const notes = chord.map((n) => n + 12 * (d.oct || 0));
          this.note(d, t, notes, len, vel);
          break;
        }
        case 'bass': {
          let n;
          if (L.bassBars) {
            const bars = L.bassBars[bar % L.bassBars.length];
            n = bars[L.idx % bars.length];
            L.idx++;
          } else {
            n = chord[0];
            while (n > midi('E2')) n -= 12;
            n += 12 * (d.oct || 0);
          }
          this.note(d, t, [n], len, vel);
          break;
        }
        case 'arp': {
          const span = d.span || 2;
          const tones = [];
          for (let o = 0; o < span; o++) for (const n of chord) tones.push(n + 12 * (o + (d.oct || 0)));
          tones.sort((a, b) => a - b);
          const order = d.order === 'down' ? tones.slice().reverse() : d.order === 'updown' ? tones.concat(tones.slice(1, -1).reverse()) : tones;
          const n = d.order === 'random' ? order[Math.floor(this.rand() * order.length)] : order[L.arpIdx % order.length];
          L.arpIdx++;
          this.note(d, t, [n], len, vel);
          break;
        }
        case 'voice': {
          const base = midi(d.around || song.root);
          const n = base + [0, 2, 3, 5, 7, -2, 0, 3][Math.floor(this.rand() * 8)];
          this.note(d, t, [n], len * (0.6 + this.rand() * 0.8), vel);
          break;
        }
        default:
          break;
      }
    }
  }

  // ---------- instruments ----------
  note(d, t, notes, lenSteps, vel) {
    const dur = lenSteps * this.stepDur;
    const out = this.layerOut(d);
    for (const n of notes) {
      if (this.voices > this.maxVoices) return;
      const f = hz(n);
      switch (d.inst) {
        case 'pad': this.pad(out, t, f, dur, vel, d); break;
        case 'keys': this.keys(out, t, f, dur, vel, d); break;
        case 'bell': this.bell(out, t, f, dur, vel, d); break;
        case 'bass': this.bass(out, t, f, dur, vel, d); break;
        case 'pluck': this.pluck(out, t, f, dur, vel, d); break;
        case 'lead': this.lead(out, t, f, dur, vel, d); break;
        case 'voice': this.voiceBlip(out, t, f, dur, vel, d); break;
        case 'sub': this.sub(out, t, f, dur, vel, d); break;
        default: this.pluck(out, t, f, dur, vel, d);
      }
    }
  }

  layerOut(d) {
    const L = this.layers.find((l) => l.def === d);
    return L ? L.gain : this.mix;
  }

  // counts sounding voices so busy moments can't pile up too many nodes
  track(nodes) {
    this.voices++;
    nodes[0].onended = () => { this.voices--; };
  }

  env(g, t, a, peak, hold, rel) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    if (hold > a) g.gain.setValueAtTime(Math.max(0.0002, peak), t + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(hold, a) + rel);
  }

  osc(type, f, t, end, detune = 0) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.detune.setValueAtTime(detune, t);
    o.start(t);
    o.stop(end);
    return o;
  }

  wobble(o, t, end, depth, rate) {
    if (!depth) return;
    const l = this.osc('sine', rate, t, end);
    const g = this.ctx.createGain();
    g.gain.value = depth;
    l.connect(g);
    g.connect(o.detune);
  }

  pad(out, t, f, dur, vel, d) {
    const ctx = this.ctx;
    const a = d.attack ?? 0.6;
    const rel = d.release ?? 1.2;
    const end = t + dur + rel + 0.1;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(d.cutoff || 1600, t);
    lp.Q.value = 0.6;
    const g = ctx.createGain();
    this.env(g, t, a, 0.12 * vel, dur, rel);
    const dets = d.detune === undefined ? [-9, 9] : [-d.detune, d.detune];
    let first = null;
    for (const dt of dets) {
      const o = this.osc(d.wave || 'sawtooth', f, t, end, dt);
      this.wobble(o, t, end, d.wobble, d.wobbleRate || 0.35);
      o.connect(lp);
      first = first || o;
    }
    lp.connect(g);
    g.connect(out);
    this.track([first], end);
  }

  keys(out, t, f, dur, vel, d) {
    // electric-piano-ish: a sine, its octave and a bright partial that fades fast
    const ctx = this.ctx;
    const rel = d.release ?? 0.9;
    const end = t + dur + rel + 0.1;
    const g = ctx.createGain();
    this.env(g, t, 0.008, 0.16 * vel, Math.min(dur, 0.05), dur + rel);
    const o1 = this.osc('sine', f, t, end);
    const o2 = this.osc('sine', f * 2, t, end, 3);
    const o3 = this.osc('sine', f * 4.01, t, end);
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    const g3 = ctx.createGain();
    g3.gain.setValueAtTime(0.25, t);
    g3.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    this.wobble(o1, t, end, d.wobble, d.wobbleRate || 0.4);
    o1.connect(g); o2.connect(g2); g2.connect(g); o3.connect(g3); g3.connect(g);
    g.connect(out);
    this.track([o1], end);
  }

  bell(out, t, f, dur, vel, d) {
    const ctx = this.ctx;
    const rel = d.release ?? 1.8;
    const end = t + rel + 0.1;
    const g = ctx.createGain();
    this.env(g, t, 0.004, 0.11 * vel, 0.01, rel);
    const o1 = this.osc('sine', f, t, end);
    const o2 = this.osc('sine', f * 2.76, t, end);
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.4, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + rel * 0.5);
    o1.connect(g); o2.connect(g2); g2.connect(g);
    g.connect(out);
    this.track([o1], end);
  }

  bass(out, t, f, dur, vel, d) {
    const ctx = this.ctx;
    const end = t + dur + 0.25;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const c = d.cutoff || 420;
    lp.frequency.setValueAtTime(c * (d.envAmt || 4), t);
    lp.frequency.exponentialRampToValueAtTime(c, t + 0.18);
    lp.Q.value = d.q || 5;
    const g = ctx.createGain();
    this.env(g, t, 0.006, 0.2 * vel, dur * 0.8, 0.12);
    const o = this.osc(d.wave || 'sawtooth', f, t, end);
    const s = this.osc('sine', f, t, end);
    const sg = ctx.createGain(); sg.gain.value = d.subMix ?? 0.8;
    o.connect(lp); lp.connect(g); s.connect(sg); sg.connect(g);
    if (d.chorus) { const o2 = this.osc(d.wave || 'sawtooth', f, t, end, 14); o2.connect(lp); }
    g.connect(out);
    this.track([o], end);
  }

  sub(out, t, f, dur, vel) {
    const ctx = this.ctx;
    const end = t + dur + 0.6;
    const g = ctx.createGain();
    this.env(g, t, 0.05, 0.22 * vel, dur, 0.5);
    const o = this.osc('sine', f, t, end);
    o.connect(g);
    g.connect(out);
    this.track([o], end);
  }

  pluck(out, t, f, dur, vel, d) {
    const ctx = this.ctx;
    const dec = d.decay ?? 0.22;
    const end = t + dec + 0.1;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime((d.cutoff || 2400) * 2, t);
    lp.frequency.exponentialRampToValueAtTime(d.cutoff || 2400, t + dec * 0.5);
    lp.Q.value = d.q || 2;
    const g = ctx.createGain();
    this.env(g, t, 0.003, 0.13 * vel, 0.004, dec);
    const o = this.osc(d.wave || 'square', f, t, end);
    o.connect(lp); lp.connect(g); g.connect(out);
    this.track([o], end);
  }

  lead(out, t, f, dur, vel, d) {
    const ctx = this.ctx;
    const rel = d.release ?? 0.35;
    const end = t + dur + rel + 0.1;
    const g = ctx.createGain();
    this.env(g, t, d.attack ?? 0.03, 0.13 * vel, dur, rel);
    const o = this.osc(d.wave || 'triangle', f, t, end);
    // vibrato that comes in after a moment
    const l = this.osc('sine', 5.2, t, end);
    const lg = ctx.createGain();
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(d.vibrato ?? 14, t + Math.min(0.5, dur));
    l.connect(lg); lg.connect(o.detune);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = d.cutoff || 3200;
    o.connect(lp); lp.connect(g); g.connect(out);
    if (d.glide) { o.frequency.setValueAtTime(f * Math.pow(2, -d.glide / 12), t); o.frequency.exponentialRampToValueAtTime(f, t + 0.08); }
    this.track([o], end);
  }

  // "talking" blips: a buzzy tone through two vowel formants that slide
  voiceBlip(out, t, f, dur, vel) {
    const ctx = this.ctx;
    const end = t + dur + 0.05;
    const vowels = [[730, 1090], [530, 1840], [570, 840], [300, 2200], [440, 1020]];
    const [a, b] = vowels[Math.floor(this.rand() * vowels.length)];
    const [a2, b2] = vowels[Math.floor(this.rand() * vowels.length)];
    const o = this.osc('sawtooth', f, t, end);
    o.frequency.linearRampToValueAtTime(f * (0.94 + this.rand() * 0.12), end);
    const g = ctx.createGain();
    this.env(g, t, 0.01, 0.16 * vel, dur * 0.7, 0.04);
    for (const [s, e] of [[a, a2], [b, b2]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 7;
      bp.frequency.setValueAtTime(s, t);
      bp.frequency.linearRampToValueAtTime(e, end);
      o.connect(bp);
      bp.connect(g);
    }
    g.connect(out);
    this.track([o], end);
  }

  noiseHit(out, t, { type = 'highpass', freq = 7000, q = 0.7, dur = 0.05, vol = 0.1 }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(out);
    const off = this.rand() * 1.5;
    src.start(t, off);
    src.stop(t + dur + 0.02);
    this.track([src], t + dur);
  }

  drum(kind, t, vel, open) {
    const L = this.layers.find((l) => l.def.inst === kind && l.def.type === 'drum');
    const out = L ? L.gain : this.mix;
    const ctx = this.ctx;
    if (this.voices > this.maxVoices) return;
    if (kind === 'kick') {
      const o = this.osc('sine', 150, t, t + 0.45);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.9 * vel, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      o.connect(g); g.connect(out);
      this.track([o], t + 0.45);
      this.noiseHit(out, t, { type: 'lowpass', freq: 1800, dur: 0.012, vol: 0.12 * vel });
    } else if (kind === 'snare') {
      this.noiseHit(out, t, { type: 'bandpass', freq: 1900, q: 0.8, dur: 0.2, vol: 0.32 * vel });
      const o = this.osc('triangle', 190, t, t + 0.14);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.1);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18 * vel, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g); g.connect(out);
      this.track([o], t + 0.14);
    } else if (kind === 'clap') {
      for (const dt of [0, 0.012, 0.026]) this.noiseHit(out, t + dt, { type: 'bandpass', freq: 1300, q: 1.2, dur: dt === 0.026 ? 0.16 : 0.02, vol: 0.26 * vel });
    } else if (kind === 'hat') {
      this.noiseHit(out, t, { type: 'highpass', freq: 7500, dur: open ? 0.26 : 0.045, vol: 0.09 * vel });
    } else if (kind === 'tick') {
      this.noiseHit(out, t, { type: 'bandpass', freq: 3200 + this.rand() * 1800, q: 3, dur: 0.014, vol: 0.16 * vel });
    } else if (kind === 'shaker') {
      this.noiseHit(out, t, { type: 'bandpass', freq: 6000, q: 1.5, dur: 0.07, vol: 0.06 * vel });
    } else if (kind === 'heart') {
      // the intro's heartbeat: two soft low thumps
      for (const [dt, v] of [[0, 1], [0.22, 0.6]]) {
        const o = this.osc('sine', 70, t + dt, t + dt + 0.3);
        o.frequency.exponentialRampToValueAtTime(40, t + dt + 0.2);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.5 * vel * v, t + dt);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.28);
        o.connect(g); g.connect(out);
        this.track([o], t + dt + 0.3);
      }
    } else if (kind === 'riser') {
      const sd = this.stepDur || 0.125;
      const ctxNoise = ctx.createBufferSource();
      ctxNoise.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 2;
      f.frequency.setValueAtTime(400, t);
      f.frequency.exponentialRampToValueAtTime(6000, t + sd * 16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12 * vel, t + sd * 15);
      g.gain.exponentialRampToValueAtTime(0.0001, t + sd * 16);
      ctxNoise.connect(f); f.connect(g); g.connect(out);
      ctxNoise.start(t);
      ctxNoise.stop(t + sd * 16 + 0.05);
      this.track([ctxNoise], t + sd * 16);
    }
  }

  // the "sidechain" dip on pads at every kick
  pump(t) {
    const g = this.duck.gain;
    g.setValueAtTime(1, t);
    g.linearRampToValueAtTime(0.35, t + 0.012);
    g.linearRampToValueAtTime(1, t + Math.min(0.32, this.stepDur * 3.5));
  }

  // ---------- one-shot phrases (stingers, cues) ----------
  // A phrase is a list of [beat, inst, notes (semitones from the song's root), beats, vel].
  phrase(name, at, rootName) {
    const p = PHRASES[name];
    if (!p) return 0;
    const root = midi(rootName || p.root || 'A3');
    const beat = 60 / (p.bpm || this.song?.bpm || 100);
    const dest = this.ctx.createGain();
    dest.gain.value = p.vol ?? 0.9;
    dest.connect(this.phraseOut());
    const rs = this.ctx.createGain(); rs.gain.value = 0.35; dest.connect(rs); rs.connect(this.reverbIn);
    const ds = this.ctx.createGain(); ds.gain.value = p.delay ?? 0.15; dest.connect(ds); ds.connect(this.delayIn);
    let endBeat = 0;
    for (const [b, inst, notes, beats, vel = 1] of p.notes) {
      const t = at + b * beat;
      const d = { inst, ...(p.opts?.[inst] || {}) };
      if (inst === 'kick' || inst === 'snare' || inst === 'hat' || inst === 'riser' || inst === 'clap') {
        this.drumTo(dest, inst, t, vel);
      } else {
        const list = Array.isArray(notes) ? notes : [notes];
        const dur = beats * beat;
        for (const n of list) {
          const f = hz(root + n);
          if (inst === 'pad') this.pad(dest, t, f, dur, vel, d);
          else if (inst === 'keys') this.keys(dest, t, f, dur, vel, d);
          else if (inst === 'bell') this.bell(dest, t, f, dur, vel, d);
          else if (inst === 'lead') this.lead(dest, t, f, dur, vel, d);
          else if (inst === 'bass') this.bass(dest, t, f, dur, vel, d);
          else if (inst === 'sub') this.sub(dest, t, f, dur, vel, d);
          else this.pluck(dest, t, f, dur, vel, d);
        }
      }
      endBeat = Math.max(endBeat, b + (beats || 0));
    }
    return endBeat * beat;
  }

  // phrases bypass the weather filter so they always sound clear
  phraseOut() {
    if (!this.clearBus) {
      this.clearBus = this.ctx.createGain();
      this.clearBus.connect(this.out);
    }
    return this.clearBus;
  }

  drumTo(dest, kind, t, vel) {
    const keep = this.layers;
    this.layers = [];
    const mix = this.mix;
    this.mix = dest;
    this.drum(kind, t, vel, false);
    this.mix = mix;
    this.layers = keep;
  }

  // duck the loop for `sec` seconds (stingers)
  duckLoop(at, sec, level = 0.2) {
    const g = this.mix.gain;
    g.cancelScheduledValues(at);
    g.setTargetAtTime(level, at, 0.08);
    g.setTargetAtTime(1, at + sec, 0.6);
  }
}

// ---------------------------------------------------------------------------
// The game's music player. It shares the AudioContext that the sound effects
// create on the first tap or key press.
let audio = null; // () => { ctx, master }
let engine = null;
let timer = null;
let current = null;
let wanted = null;
let musicOn = true;
let muted = false;
let intensity = 0;
let lastId = null; // the song last started, so toggling music back on resumes where it was
let lastSection = null;
const VOLUME = 0.55;

function ready() {
  const a = audio && audio();
  if (!a || !a.ctx || a.ctx.state !== 'running') return null;
  if (!engine || engine.ctx !== a.ctx) {
    engine = new MusicEngine(a.ctx, a.master);
    current = null;
  }
  return engine;
}

function tick() {
  try {
    const e = ready();
    if (!e || document.hidden) return;
    if (wanted !== current) start(wanted);
    e.scheduleUntil(e.ctx.currentTime + 0.18, e.ctx.currentTime);
  } catch (err) {
    /* music must never break the game */
  }
}

function start(id) {
  const e = ready();
  if (!e) return;
  current = id;
  const t = e.ctx.currentTime;
  if (!id || !SONGS[id] || !musicOn || muted) {
    e.fadeTo(0, t, 1);
    e.song = null;
    return;
  }
  const song = SONGS[id];
  const at = t + (e.song ? 0.5 : 0.05);
  const same = id === lastId;
  e.load(song, at);
  if (same && lastSection) e.section = lastSection;
  if (!same) intensity = song.startIntensity ?? 0;
  lastId = id;
  e.intensityPts = [[0, intensity]];
  e.setIntensity(intensity, at);
  e.fadeTo(song.volume ?? VOLUME, at, 1.5);
}

export const Music = {
  // `getAudio` returns { ctx, master } once the sound effects have unlocked audio.
  init(getAudio, { on = true, mute = false } = {}) {
    audio = getAudio;
    musicOn = on;
    muted = mute;
    if (!timer) timer = setInterval(tick, 25);
  },
  play(id) {
    wanted = id;
    tick();
  },
  stop() {
    wanted = null;
    tick();
  },
  get playing() {
    return current;
  },
  setIntensity(v) {
    intensity = clamp01(v);
    const e = ready();
    if (e && e.song) e.setIntensity(intensity, e.ctx.currentTime);
  },
  get intensity() {
    return intensity;
  },
  setSection(name) {
    lastSection = name;
    const e = ready();
    if (e && e.song) e.setSection(name, e.ctx.currentTime);
  },
  setShield(on) {
    const e = ready();
    if (e && e.song) e.setShield(on, e.ctx.currentTime);
  },
  setPaused(on) {
    const e = ready();
    if (e && e.song) e.setPaused(on, e.ctx.currentTime);
  },
  // A short musical phrase over the loop (the loop ducks under it).
  // Returns false when nothing played (music off or audio locked), so callers can fall back.
  stinger(name, { stopAfter = false } = {}) {
    const e = ready();
    if (!e || !musicOn || muted) return false;
    try {
      const t = e.ctx.currentTime + 0.05;
      const root = e.song?.root;
      const len = e.phrase(name, t, PHRASES[name]?.absolute ? null : root);
      if (e.song) {
        if (stopAfter) { e.fadeTo(0, t, 0.5); wanted = null; current = null; e.song = null; }
        else e.duckLoop(t, len + 0.2);
      }
      return true;
    } catch (err) {
      return false;
    }
  },
  // Intro moments.
  cue(name) {
    const e = ready();
    if (!e || !e.song || !e.song.cues) return;
    const c = e.song.cues[name];
    if (!c) return;
    const t = e.ctx.currentTime;
    if (c.cut) { e.mix.gain.cancelScheduledValues(t); e.mix.gain.setValueAtTime(e.mix.gain.value, t); e.mix.gain.linearRampToValueAtTime(0, t + 0.04); }
    if (c.section !== undefined) e.setSection(c.section, t);
    if (c.intensity !== undefined) e.setIntensity(c.intensity, t);
    if (c.restore) { e.mix.gain.cancelScheduledValues(t); e.mix.gain.setTargetAtTime(1, t, 0.8); }
    if (c.phrase) e.phrase(c.phrase, t + 0.05, e.song.root);
  },
  setMusicOn(on) {
    musicOn = on;
    current = null; // restart (or silence) on the next tick
    tick();
  },
  setMuted(m) {
    muted = m;
    current = null;
    tick();
  },
  get on() {
    return musicOn;
  },
};
