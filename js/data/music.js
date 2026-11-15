// The soundtrack, written as data for js/systems/Music.js.
//
// A song loops over `bars` bars of 16 steps (16th notes) at `bpm`.
// `chords` lists one chord per bar (note names). `root` is the key center that
// stingers are played in.
//
// Each layer:
//   inst     pad | keys | bell | bass | sub | pluck | lead | voice
//            or a drum: kick | snare | clap | hat | tick | shaker | heart | riser
//   type     chord  plays the bar's chord when the pattern hits
//            bass   plays `notes` (one string per bar, cycling) or the chord's root
//            arp    steps through the chord's notes (order: up, down, updown, random)
//            drum   a drum hit
//            voice  "talking" blips around the `around` note
//            (no type + `melody`: 'step:note:length' events across the whole loop;
//             chords inside a melody join notes with +, e.g. 'C4+E4+G4')
//   pattern  16 characters per bar: x hit, X or o accent (o = open hat), - soft, . rest
//   len      note length in steps
//   vol      layer volume
//   from/to  the layer fades in as intensity goes from `from` to `to`
//            (intensity 0 = everyone locked, 1 = the block is free)
//   out      [a, b]: the layer fades out as intensity goes from a to b
//   only/not sections the layer plays in (the boss phases, the intro's moments)
//   delay, reverb  how much goes to the shared echo and room
//   duck     the layer dips at every kick ("sidechain" pumping) when the song has sidechain: true
//
// The "LOOK UP" motif ties the soundtrack together: a rising root, minor third, fourth,
// fifth and minor seventh (A C D E G in A minor). It turns major at the very end.

export const SONGS = {
  // ---------------------------------------------------------------- menu
  menu: {
    bpm: 84, bars: 8, root: 'F3', cutoff: 1100, sidechain: true, startIntensity: 0.25, delaySteps: 3,
    chords: [
      ['F3', 'Ab3', 'C4', 'Eb4'], ['Db3', 'F3', 'Ab3', 'C4'], ['Ab2', 'C3', 'Eb3', 'G3'], ['Eb3', 'G3', 'Bb3', 'Db4'],
      ['F3', 'Ab3', 'C4', 'G4'], ['Db3', 'F3', 'Ab3', 'Eb4'], ['Bb2', 'Db3', 'F3', 'Ab3'], ['C3', 'E3', 'G3', 'Bb3'],
    ],
    layers: [
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 1.4, release: 1.8, cutoff: 1300, vol: 0.55, reverb: 0.45, duck: true },
      { inst: 'bass', type: 'bass', pattern: 'x.......x.....x.', len: 6, wave: 'triangle', cutoff: 320, vol: 0.5 },
      { inst: 'pluck', type: 'arp', pattern: 'x.x.x.x.x.x.x.x.', order: 'updown', oct: 1, wave: 'triangle', decay: 0.4, cutoff: 2600, vol: 0.32, delay: 0.35, from: 0.15, to: 0.4 },
      { inst: 'kick', type: 'drum', pattern: 'x.......x.......', vol: 0.32, from: 0.35, to: 0.55 },
      { inst: 'hat', type: 'drum', pattern: '..-...-...-...-.', vol: 0.3, from: 0.45, to: 0.7 },
      { inst: 'keys', vol: 0.42, from: 0.6, to: 0.85, delay: 0.3, reverb: 0.3,
        melody: '0:F4:3 3:Ab4:3 6:Bb4:2 8:C5:8 24:Eb5:4 28:C5:4 ' +
                '64:F4:3 67:Ab4:3 70:Bb4:2 72:C5:6 78:Bb4:2 80:Ab4:8 88:G4:4 92:F4:4 ' +
                '112:E4:4 116:G4:4 120:Bb4:4 124:C5:4' },
    ],
  },

  // ---------------------------------------------------------------- intro (3:47 AM)
  intro: {
    bpm: 60, bars: 4, root: 'D3', cutoff: 650, startSection: 'night', startIntensity: 0, volume: 0.6,
    chords: [['D2', 'A2', 'D3', 'F3'], ['D2', 'A2', 'D3', 'E3'], ['Bb1', 'F2', 'D3', 'F3'], ['A1', 'E2', 'C#3', 'E3']],
    layers: [
      // a muffled drone, a slow heartbeat and the glassy pings of notifications
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 2.2, release: 2.5, cutoff: 600, detune: 14, wobble: 6, vol: 0.6, only: ['night'] },
      { inst: 'heart', type: 'drum', pattern: 'x...x...x...x...', vol: 0.65, only: ['night'] },
      { inst: 'bell', vol: 0.3, delay: 0.5, reverb: 0.5, only: ['night'],
        melody: '2:A5:1 11:F5:1 21:D6:1 30:A5:1 39:E6:1 44:A5:1 50:C6:1 58:A5:1 61:F5:1' },
      // after the crash: the color comes back
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 2, release: 3, cutoff: 2600, vol: 0.6, reverb: 0.6, only: ['bloom'],
        chords: [['D3', 'A3', 'D4', 'F#4', 'E4'], ['G2', 'D3', 'B3', 'F#4'], ['B2', 'F#3', 'D4', 'A4'], ['A2', 'E3', 'C#4', 'G4']] },
      { inst: 'pluck', type: 'arp', pattern: 'x.x.x.x.x.x.x.x.', order: 'up', oct: 1, wave: 'triangle', decay: 0.5, vol: 0.3, delay: 0.4, only: ['bloom'],
        chords: [['D3', 'F#3', 'A3'], ['G3', 'B3', 'D4'], ['B2', 'D3', 'F#3'], ['A2', 'C#3', 'E3']] },
      { inst: 'sub', type: 'bass', pattern: 'x', len: 16, vol: 0.28, only: ['bloom'],
        notes: ['D2', 'G1', 'B1', 'A1'] },
    ],
    cues: {
      crash: { cut: true, section: 'silence' },
      bloom: { section: 'bloom', intensity: 1, restore: true },
      note: { phrase: 'motifBells' },
    },
  },

  // ---------------------------------------------------------------- 1. The Hustle District
  hustle: {
    bpm: 118, bars: 4, root: 'A3', cutoff: 900, sidechain: true, delaySteps: 3,
    chords: [['A2', 'E3', 'A3', 'C4'], ['F2', 'C3', 'F3', 'A3'], ['G2', 'D3', 'G3', 'B3'], ['A2', 'E3', 'G3', 'C4']],
    layers: [
      // locked: a cold machine pulse and a stock-ticker arpeggio
      { inst: 'kick', type: 'drum', pattern: 'x...x...x...x...', vol: 0.55 },
      { inst: 'pluck', type: 'arp', pattern: 'X.x.x.X.x.x.x.x.x.x.X.x.x.x.x.x.', order: 'up', span: 1, oct: 1, wave: 'square', decay: 0.09, cutoff: 1900, vol: 0.3, out: [0.55, 0.9] },
      { inst: 'pluck', type: 'arp', pattern: 'xxxxxxxxxxxxxxxx', order: 'up', span: 1, oct: 2, wave: 'square', decay: 0.05, cutoff: 3000, vol: 0.12, out: [0.3, 0.6] },
      { inst: 'bass', type: 'bass', pattern: '..x...x...x...x.', len: 2, cutoff: 360, vol: 0.5 },
      { inst: 'clap', type: 'drum', pattern: '....x.......x...', vol: 0.4, from: 0.2, to: 0.4 },
      // freed: warm chords, a walking bass, open hats and the motif
      { inst: 'keys', type: 'chord', pattern: 'x.....x...x.....', len: 4, vol: 0.4, from: 0.35, to: 0.6, reverb: 0.3, duck: true },
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 0.8, cutoff: 1500, vol: 0.3, from: 0.5, to: 0.8, reverb: 0.4, duck: true },
      { inst: 'bass', type: 'bass', pattern: 'x.....x...x...x.', len: 3, wave: 'triangle', cutoff: 600, vol: 0.45, from: 0.5, to: 0.75,
        notes: ['A1 A1 C2 E2', 'F1 F1 A1 C2', 'G1 G1 B1 D2', 'A1 A1 E2 G1'] },
      { inst: 'hat', type: 'drum', pattern: '..o...o...o...o.', vol: 0.28, from: 0.45, to: 0.7 },
      { inst: 'shaker', type: 'drum', pattern: '-x-x-x-x-x-x-x-x', vol: 0.3, from: 0.35, to: 0.6 },
      { inst: 'lead', vol: 0.34, from: 0.72, to: 0.95, delay: 0.3, reverb: 0.3,
        melody: '0:A4:3 3:C5:3 6:D5:2 8:E5:6 14:D5:2 16:C5:8 24:A4:8 32:A4:3 35:C5:3 38:D5:2 40:E5:4 44:G5:4 48:E5:12' },
    ],
  },

  // ---------------------------------------------------------------- 2. Aesthetic Avenue
  aesthetic: {
    bpm: 96, bars: 4, root: 'Eb3', cutoff: 700, swing: 0.16, sidechain: true,
    chords: [['Eb3', 'G3', 'Bb3', 'D4'], ['C3', 'Eb3', 'G3', 'Bb3', 'D4'], ['Ab2', 'C3', 'Eb3', 'G3'], ['Bb2', 'D3', 'F3', 'G3']],
    layers: [
      // locked: a warped, filtered tape loop
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 0.9, cutoff: 1100, wobble: 24, wobbleRate: 0.5, vol: 0.5, out: [0.5, 0.9], reverb: 0.3 },
      { inst: 'kick', type: 'drum', pattern: 'x.........x.....', vol: 0.5 },
      { inst: 'bass', type: 'bass', pattern: 'x.......x..x....', len: 5, wave: 'triangle', cutoff: 300, vol: 0.5 },
      { inst: 'clap', type: 'drum', pattern: '....x.......x...', vol: 0.32, from: 0.15, to: 0.35 },
      // freed: the wobble settles, keys and shimmering bells
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 0.9, cutoff: 1800, wobble: 4, vol: 0.45, from: 0.5, to: 0.85, reverb: 0.4, duck: true },
      { inst: 'keys', type: 'chord', pattern: '..x.....x.....x.', len: 3, wobble: 6, vol: 0.32, from: 0.3, to: 0.55, delay: 0.25 },
      { inst: 'hat', type: 'drum', pattern: '-.-.-.-.-.-.-.-.', vol: 0.3, from: 0.4, to: 0.6 },
      { inst: 'bell', vol: 0.24, from: 0.6, to: 0.85, delay: 0.4, reverb: 0.4,
        melody: '0:G5:2 6:Bb5:2 12:D6:4 20:C6:2 26:G5:2 36:Eb6:2 40:C6:2 44:G5:4 52:F5:2 56:D6:4' },
      { inst: 'lead', vol: 0.26, from: 0.8, to: 1, delay: 0.35, reverb: 0.3,
        melody: '16:C5:3 19:Eb5:3 22:F5:2 24:G5:6 30:Bb5:2 48:Bb4:3 51:D5:3 54:F5:2 56:G5:8' },
    ],
  },

  // ---------------------------------------------------------------- 3. Reply Row
  reply: {
    bpm: 104, bars: 4, root: 'E3', cutoff: 850, sidechain: true,
    chords: [['E2', 'B2', 'E3', 'G3'], ['F2', 'C3', 'F3', 'A3'], ['G2', 'D3', 'G3', 'B3'], ['F2', 'A2', 'C3', 'E3']],
    layers: [
      // locked: an arguing 3+3+2 ostinato and typing clicks
      { inst: 'pluck', type: 'arp', pattern: 'x..x..x.x..x..x.', order: 'updown', span: 1, oct: 1, wave: 'sawtooth', decay: 0.16, cutoff: 1500, q: 4, vol: 0.32, out: [0.6, 0.95] },
      { inst: 'tick', type: 'drum', pattern: 'x.x.xx.x.x.xxx.x', prob: 0.8, vol: 0.4, out: [0.7, 1] },
      { inst: 'bass', type: 'bass', pattern: 'x.......x..x....', len: 3, cutoff: 420, q: 7, vol: 0.5 },
      { inst: 'kick', type: 'drum', pattern: 'x..x..x.....x...', vol: 0.5 },
      { inst: 'clap', type: 'drum', pattern: '....x.......x...', vol: 0.32, from: 0.25, to: 0.45 },
      // freed: the argument resolves to E major, the motif drifts over falling-leaf echoes
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 1, cutoff: 1900, vol: 0.42, from: 0.5, to: 0.8, reverb: 0.5, duck: true,
        chords: [['E3', 'G#3', 'B3', 'D#4'], ['F3', 'A3', 'C4', 'E4'], ['E3', 'G#3', 'B3', 'E4'], ['F3', 'A3', 'C4', 'E4']] },
      { inst: 'pluck', type: 'arp', pattern: 'x.x.x.x.x.x.x.x.', order: 'up', span: 2, oct: 1, wave: 'triangle', decay: 0.3, vol: 0.24, from: 0.4, to: 0.7, delay: 0.4,
        chords: [['E3', 'G#3', 'B3'], ['F3', 'A3', 'C4'], ['E3', 'G#3', 'B3'], ['F3', 'A3', 'C4']] },
      { inst: 'hat', type: 'drum', pattern: '--x---x---x---x-', vol: 0.26, from: 0.45, to: 0.65 },
      { inst: 'lead', vol: 0.3, from: 0.78, to: 1, delay: 0.45, reverb: 0.35,
        melody: '0:E4:3 3:G#4:3 6:A4:2 8:B4:8 32:E4:3 35:G#4:3 38:A4:2 40:B4:4 44:E5:14' },
    ],
  },

  // ---------------------------------------------------------------- 4. The Scroll
  scroll: {
    bpm: 72, bars: 4, root: 'C3', cutoff: 600, swing: 0.08,
    chords: [['C2', 'G2', 'C3', 'Eb3'], ['Ab1', 'Eb2', 'Ab2', 'C3'], ['F1', 'C2', 'F2', 'Ab2'], ['G1', 'D2', 'G2', 'B2']],
    layers: [
      // locked: dark half-time trip-hop under the rain
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 1.6, release: 2, cutoff: 750, detune: 18, wobble: 5, vol: 0.55, reverb: 0.4, oct: 1 },
      { inst: 'bass', type: 'bass', pattern: 'x.........x.....', len: 9, wave: 'triangle', cutoff: 200, subMix: 1.2, vol: 0.55 },
      { inst: 'kick', type: 'drum', pattern: 'x.........x.....', vol: 0.55 },
      { inst: 'snare', type: 'drum', pattern: '........x.......', vol: 0.45, reverb: 0.4 },
      { inst: 'hat', type: 'drum', pattern: '..-...-...-...-.', vol: 0.28, from: 0.25, to: 0.5 },
      // freed: it turns toward E-flat major and a hopeful high melody
      { inst: 'keys', type: 'chord', pattern: 'x...........x...', len: 10, vol: 0.36, from: 0.4, to: 0.7, reverb: 0.4,
        chords: [['Eb3', 'G3', 'Bb3', 'D4'], ['Eb3', 'Ab3', 'C4', 'G4'], ['F3', 'Ab3', 'C4', 'Eb4'], ['D3', 'G3', 'B3', 'F4']] },
      { inst: 'lead', vol: 0.3, from: 0.68, to: 0.95, delay: 0.45, reverb: 0.5, attack: 0.08,
        melody: '0:C5:3 3:Eb5:3 6:F5:2 8:G5:8 16:Ab5:6 22:G5:2 24:Eb5:8 32:F5:4 36:Ab5:4 40:C6:8 48:B5:8 56:D6:8' },
    ],
  },

  // ---------------------------------------------------------------- 5. Podcast Pier
  pier: {
    bpm: 90, bars: 4, root: 'G3', cutoff: 800, sidechain: true, delaySteps: 3,
    chords: [['G2', 'D3', 'G3', 'Bb3'], ['Eb2', 'Bb2', 'Eb3', 'G3'], ['Bb2', 'D3', 'F3', 'Bb3'], ['F2', 'C3', 'F3', 'A3']],
    layers: [
      // locked: endless chatter over a flat drone
      { inst: 'voice', type: 'voice', pattern: 'xx.x.xxx..x.xx.x', len: 1.5, around: 'G3', vol: 0.62, out: [0.5, 0.85] },
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 1.2, cutoff: 900, vol: 0.62, out: [0.6, 1], chords: [['G2', 'D3', 'G3']] },
      { inst: 'kick', type: 'drum', pattern: 'x.........x.....', vol: 0.4, out: [0.3, 0.5] },
      { inst: 'bass', type: 'bass', pattern: 'x.x.x.x.x.x.x.x.', len: 1.5, chorus: true, cutoff: 480, vol: 0.42, from: 0.15, to: 0.35 },
      // freed: a sunset synthwave
      { inst: 'pad', type: 'chord', pattern: 'x.x.x.x.x.x.x.x.', len: 1.6, attack: 0.01, release: 0.12, cutoff: 2200, vol: 0.38, from: 0.35, to: 0.6, reverb: 0.4, duck: true },
      { inst: 'kick', type: 'drum', pattern: 'x.......x.......', vol: 0.5, from: 0.3, to: 0.5 },
      { inst: 'snare', type: 'drum', pattern: '....X.......X...', vol: 0.4, from: 0.45, to: 0.65, reverb: 0.6 },
      { inst: 'hat', type: 'drum', pattern: '-x-x-x-x-x-x-x-x', vol: 0.24, from: 0.5, to: 0.7 },
      { inst: 'lead', wave: 'sawtooth', cutoff: 2400, vol: 0.27, from: 0.7, to: 0.95, delay: 0.45, reverb: 0.3,
        melody: '0:G4:3 3:Bb4:3 6:C5:2 8:D5:8 16:Eb5:4 20:D5:4 24:Bb4:8 32:F5:3 35:D5:3 38:Bb4:2 40:D5:8 48:C5:4 52:A4:4 56:F4:8' },
    ],
  },

  // ---------------------------------------------------------------- 6. The Feed (boss)
  feed: {
    bpm: 128, bars: 4, root: 'Bb2', cutoff: 1500, sidechain: true, startSection: 'p0',
    chords: [['Bb2', 'F3', 'Bb3', 'Db4'], ['Gb2', 'Db3', 'Gb3', 'Bb3'], ['Eb2', 'Bb2', 'Eb3', 'Gb3'], ['F2', 'C3', 'F3', 'A3']],
    layers: [
      { inst: 'kick', type: 'drum', pattern: 'x...x...x...x...', vol: 0.6, only: ['p0', 'p1'] },
      { inst: 'kick', type: 'drum', pattern: 'x.........x.....', vol: 0.6, only: ['p2'] },
      { inst: 'snare', type: 'drum', pattern: '....x.......x...', vol: 0.4, only: ['p0', 'p1'] },
      { inst: 'snare', type: 'drum', pattern: '........x.......', vol: 0.45, only: ['p2'], reverb: 0.4 },
      { inst: 'hat', type: 'drum', pattern: '-x-x-x-x-x-x-x-x', vol: 0.24 },
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 0.5, cutoff: 1200, vol: 0.3, duck: true, reverb: 0.3 },
      // phase 1, Grindset: an octave-pumping bass and the ticker
      { inst: 'bass', type: 'bass', pattern: 'x.x.x.x.x.x.x.x.', len: 1.5, cutoff: 500, vol: 0.45, only: ['p0'],
        notes: ['Bb1 Bb2', 'Gb1 Gb2', 'Eb1 Eb2', 'F1 F2'] },
      { inst: 'pluck', type: 'arp', pattern: 'xxxxxxxxxxxxxxxx', order: 'up', span: 1, oct: 1, wave: 'square', decay: 0.07, cutoff: 2000, vol: 0.2, only: ['p0'] },
      // phase 2, Influencer: warped chords
      { inst: 'pad', type: 'chord', pattern: 'x.......x.......', len: 7, attack: 0.05, cutoff: 1800, wobble: 26, wobbleRate: 0.7, vol: 0.4, only: ['p1'], duck: true },
      { inst: 'bass', type: 'bass', pattern: 'x..x..x...x..x..', len: 2, cutoff: 600, q: 8, vol: 0.45, only: ['p1'] },
      // phase 3, Doom: half-time, a deep drone and the Reply Row argument
      { inst: 'pad', type: 'chord', pattern: 'x', len: 16, attack: 1, cutoff: 700, detune: 20, wobble: 8, vol: 0.45, only: ['p2'], oct: -1 },
      { inst: 'pluck', type: 'arp', pattern: 'x..x..x.x..x..x.', order: 'updown', span: 1, oct: 1, wave: 'sawtooth', decay: 0.15, cutoff: 1400, q: 4, vol: 0.28, only: ['p2'] },
      { inst: 'sub', type: 'bass', pattern: 'x', len: 16, vol: 0.45, only: ['p2'] },
      // every crack in its phone lets more light in: the motif, then a riser
      { inst: 'lead', wave: 'sawtooth', cutoff: 2600, vol: 0.26, from: 0.6, to: 0.8, delay: 0.3,
        melody: '0:Bb4:3 3:Db5:3 6:Eb5:2 8:F5:8 32:Bb4:3 35:Db5:3 38:Eb5:2 40:F5:4 44:Ab5:4 48:A5:12' },
    ],
  },
};

// Short phrases: [beat, instrument, semitones above the song's root (or a list), beats, velocity].
// `absolute` phrases use their own `root` instead of the current song's.
export const PHRASES = {
  // a block is free: the motif, rising, in major
  clear: {
    bpm: 112, delay: 0.25,
    notes: [
      [0, 'pad', [0, 4, 7, 11], 3.5, 0.8], [0, 'sub', -12, 3.5, 0.9],
      [0, 'bell', 12, 0.5], [0.5, 'bell', 16, 0.5], [1, 'bell', 17, 0.5], [1.5, 'bell', 19, 0.5], [2, 'bell', 23, 0.5], [2.5, 'bell', 24, 2],
    ],
  },
  // the algorithm got you: a detuned slide down
  fail: {
    bpm: 90, delay: 0.1,
    opts: { lead: { wave: 'sawtooth', vibrato: 45, cutoff: 1400 } },
    notes: [
      [0, 'pad', [0, 6], 2.5, 0.7], [0, 'lead', 7, 0.45], [0.5, 'lead', 6, 0.45], [1, 'lead', 5, 0.45], [1.5, 'lead', 0, 2, 0.9],
      [0, 'sub', -12, 3],
    ],
  },
  // a new boss phase: a quick rise into a hit
  phase: {
    bpm: 128,
    notes: [[0, 'riser', 0, 4, 1], [4, 'kick', 0, 0.5], [4, 'pad', [0, 7, 12], 1, 0.6]],
  },
  // the shield breaks: a snare roll
  open: {
    bpm: 128,
    notes: [0, 0.25, 0.5, 0.75, 1, 1.125, 1.25, 1.375, 1.5, 1.625, 1.75, 1.875].map((b, i) => [b, 'snare', 0, 0.1, 0.4 + i * 0.05]).concat([[2, 'kick', 0, 0.5]]),
  },
  // the boss is free: silence, then the motif in major and a resolving chord
  ending: {
    bpm: 84, delay: 0.3,
    notes: [
      [0.5, 'pad', [0, 4, 7, 11], 7, 0.8], [0.5, 'sub', -12, 7, 0.9],
      [0.5, 'keys', 12, 0.75], [1.25, 'keys', 16, 0.75], [2, 'keys', 17, 0.5], [2.5, 'keys', 19, 1.5], [4, 'keys', 23, 0.5],
      [4.5, 'keys', [24, 28, 31], 4], [4.5, 'bell', 36, 3],
    ],
  },
  // the intro's note: the motif on bells
  motifBells: {
    bpm: 70, absolute: true, root: 'D5', delay: 0.4,
    notes: [[0, 'bell', 0, 0.75], [0.75, 'bell', 3, 0.75], [1.5, 'bell', 5, 0.5], [2, 'bell', 7, 1.5], [3.5, 'bell', 10, 2]],
  },
};
