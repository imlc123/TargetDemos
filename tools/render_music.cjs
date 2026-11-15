#!/usr/bin/env node
// Renders the soundtrack to WAV files for previewing, and prints loudness numbers.
// Uses the game's own music engine in headless Chromium (Playwright) with an
// OfflineAudioContext, so the result matches what plays in the game.
//
//   node tools/render_music.cjs [outDir] [songIds,...]
//
// Each song is rendered locked (intensity 0), then halfway, then free (intensity 1).
// The intro plays its night, the crash, then the bloom. The boss runs through its phases.
// Stingers are rendered on their own.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'tools', 'raw', 'music'));
const ONLY = process.argv[3] ? process.argv[3].split(',') : null;

const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  if (req.url === '/__blank') {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<!doctype html><title>render</title>');
    return;
  }
  const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

function wav(channels, rate) {
  const n = channels[0].length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 2; c++) {
      const v = Math.max(-1, Math.min(1, channels[c][i]));
      buf.writeInt16LE(Math.round(v * 32767), 44 + i * 4 + c * 2);
    }
  }
  return buf;
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('pageerror:', e.message));
  await page.goto(`http://localhost:${port}/__blank`);

  const jobs = await page.evaluate(async (only) => {
    const { SONGS, PHRASES } = await import(location.origin + '/js/data/music.js');
    const ids = Object.keys(SONGS).filter((id) => !only || only.includes(id));
    const ph = Object.keys(PHRASES).filter((id) => !only || only.includes(id));
    return { ids, ph };
  }, ONLY);

  const results = [];
  for (const id of jobs.ids) {
    const data = await page.evaluate(async (id) => {
      const { MusicEngine } = await import(location.origin + '/js/systems/Music.js');
      const { SONGS } = await import(location.origin + '/js/data/music.js');
      const song = SONGS[id];
      const rate = 32000;
      const loop = (60 / song.bpm / 4) * 16 * (song.bars || 4);
      // the plan: [time, action]
      let plan;
      if (id === 'intro') {
        plan = [[0, ['section', 'night']], [16, ['cue', 'crash']], [17.5, ['cue', 'bloom']], [22, ['phrase', 'motifBells']], [30, ['end']]];
      } else if (id === 'feed') {
        const L = loop;
        plan = [[0, ['section', 'p0']], [0, ['shield', true]], [L, ['shield', false]], [L, ['phrase', 'open']],
          [2 * L, ['section', 'p1']], [2 * L, ['intensity', 0.34]], [2 * L, ['shield', true]], [3 * L, ['shield', false]],
          [4 * L, ['section', 'p2']], [4 * L, ['intensity', 0.67]], [5 * L, ['shield', false]], [6 * L, ['end']]];
      } else {
        const L = Math.max(loop, 8);
        plan = [[0, ['intensity', 0]], [L, ['intensity', 0.5]], [2 * L, ['intensity', 1]], [3 * L, ['end']]];
      }
      const dur = plan[plan.length - 1][0] + 2.5;
      const ctx = new OfflineAudioContext(2, Math.ceil(rate * dur), rate);
      const e = new MusicEngine(ctx, ctx.destination);
      e.maxVoices = Infinity;
      e.load(song, 0);
      e.intensityPts = [[0, song.startIntensity ?? 0]];
      e.applyMix(0);
      e.vol = song.volume ?? 0.55;
      e.out.gain.setValueAtTime(e.vol, 0);
      for (let i = 0; i < plan.length; i++) {
        const [t, [what, arg]] = plan[i];
        e.scheduleUntil(t);
        if (what === 'intensity') e.setIntensity(arg, t);
        if (what === 'section') e.setSection(arg, t);
        if (what === 'shield') e.setShield(arg, t);
        if (what === 'phrase') e.phrase(arg, t, song.root);
        if (what === 'cue') {
          const c = song.cues[arg];
          if (c.cut) { e.mix.gain.setValueAtTime(1, t); e.mix.gain.linearRampToValueAtTime(0, t + 0.04); }
          if (c.section) e.setSection(c.section, t);
          if (c.intensity !== undefined) e.setIntensity(c.intensity, t);
          if (c.restore) e.mix.gain.setTargetAtTime(1, t, 0.8);
        }
        if (what === 'end') { e.out.gain.setTargetAtTime(0, t, 0.5); }
      }
      const buf = await ctx.startRendering();
      const ch = [buf.getChannelData(0), buf.getChannelData(1)];
      // loudness per section of the plan
      let peak = 0;
      let nan = 0;
      for (const c of ch) for (let i = 0; i < c.length; i++) { const v = c[i]; if (v !== v) nan++; else if (Math.abs(v) > peak) peak = Math.abs(v); }
      const rms = (a, b) => { let s = 0; let n = 0; for (let i = Math.floor(a * rate); i < Math.min(ch[0].length, b * rate); i++) { s += ch[0][i] * ch[0][i]; n++; } return Math.sqrt(s / Math.max(1, n)); };
      const parts = [];
      for (let i = 0; i < plan.length - 1; i++) if (plan[i + 1][0] > plan[i][0]) parts.push([plan[i][1].join(' '), +(20 * Math.log10(rms(plan[i][0], plan[i + 1][0]) + 1e-9)).toFixed(1)]);
      return { rate, ch: ch.map((c) => Array.from(c)), peak, nan, parts, dur };
    }, id);
    fs.writeFileSync(path.join(OUT, `${id}.wav`), wav(data.ch, data.rate));
    const peakDb = (20 * Math.log10(data.peak + 1e-9)).toFixed(1);
    results.push({ id, peakDb, nan: data.nan, parts: data.parts });
    console.log(`${id.padEnd(10)} ${data.dur.toFixed(0)}s  peak ${peakDb} dBFS  nan ${data.nan}  rms: ${data.parts.map(([n, v]) => `${n}=${v}`).join(', ')}`);
  }

  for (const id of jobs.ph) {
    const data = await page.evaluate(async (id) => {
      const { MusicEngine } = await import(location.origin + '/js/systems/Music.js');
      const rate = 32000;
      const ctx = new OfflineAudioContext(2, rate * 9, rate);
      const e = new MusicEngine(ctx, ctx.destination);
      e.maxVoices = Infinity;
      e.out.gain.value = 0.55;
      e.phrase(id, 0.1, 'A3');
      const buf = await ctx.startRendering();
      const ch = [buf.getChannelData(0), buf.getChannelData(1)];
      let peak = 0;
      for (const c of ch) for (const v of c) if (Math.abs(v) > peak) peak = Math.abs(v);
      return { rate, ch: ch.map((c) => Array.from(c)), peak };
    }, id);
    fs.writeFileSync(path.join(OUT, `stinger_${id}.wav`), wav(data.ch, data.rate));
    console.log(`stinger ${id.padEnd(10)} peak ${(20 * Math.log10(data.peak + 1e-9)).toFixed(1)} dBFS`);
  }

  await browser.close();
  server.close();
  console.log('wrote', OUT);
})();
