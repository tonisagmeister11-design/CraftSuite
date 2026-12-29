// Built-in music and sound effects, generated in code: free to use, nothing to download.
import { rnd } from './ease'

const SR = 48000
const TAU = Math.PI * 2
type Stereo = [Float32Array, Float32Array]
const note = (n: number) => 440 * 2 ** ((n - 69) / 12)
const buf = (s: number) => new Float32Array(Math.ceil(s * SR))
let seed = 1
const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }

function make(sec: number, f: (t: number, i: number) => number) {
  const b = buf(sec)
  for (let i = 0; i < b.length; i++) b[i] = f(i / SR, i)
  const n = Math.min(240, b.length) // short fade out against clicks
  for (let i = 0; i < n; i++) b[b.length - 1 - i] *= i / n
  return b
}
const sat = (x: number, d: number) => Math.tanh(x * d) / Math.tanh(d)
/** One pole low/high pass, applied in place. */
function lp(b: Float32Array, fc: number | ((t: number) => number), high = false) {
  let y = 0
  for (let i = 0; i < b.length; i++) {
    const f = typeof fc === 'number' ? fc : fc(i / SR)
    y += (1 - Math.exp((-TAU * f) / SR)) * (b[i] - y)
    b[i] = high ? b[i] - y : y
  }
  return b
}
const hp = (b: Float32Array, f: number) => lp(b, f, true)
const sweep = (f0: number, f1: number, k: number) => {
  let ph = 0
  return (t: number) => { ph += (f1 + (f0 - f1) * Math.exp(-t * k)) / SR; return Math.sin(ph * TAU) }
}

// ---------- drums ----------
const kick = (len = 0.4, f = 48, drive = 1.6) => { const s = sweep(210, f, 34); return make(len, t => sat(s(t) * Math.exp(-t * (3.2 / len)) + noise() * 0.25 * Math.exp(-t * 380), drive)) }
const snare = () => { const n = hp(make(0.24, t => noise() * Math.exp(-t * 19)), 1400); const s = sweep(320, 178, 40); return make(0.24, (t, i) => sat(n[i] * 0.9 + s(t) * 0.7 * Math.exp(-t * 26), 1.5)) }
const clap = () => hp(make(0.28, t => { let e = 0; for (const d of [0, 0.011, 0.023]) if (t >= d) e += Math.exp(-(t - d) * 130); return noise() * (e * 0.7 + (t > 0.03 ? 0.6 * Math.exp(-(t - 0.03) * 20) : 0)) }), 900)
const hat = (len = 0.05) => hp(hp(make(len, t => noise() * Math.exp((-t * 5) / len)), 7000), 5000)
const perc = (f: number, len = 0.12) => { const s = sweep(f * 1.5, f, 60); return make(len, t => s(t) * Math.exp((-t * 6) / len)) }
const crash = () => hp(make(1.8, t => noise() * Math.exp(-t * 2.4)), 4500)
const cowbell = (n: number, len = 0.3) => { const f = note(n); const sq = (x: number) => (x % 1 < 0.5 ? 1 : -1); return hp(make(len, t => sat((sq(t * f) + sq(t * f * 1.504)) * 0.4 * (Math.exp(-t * 28) * 0.8 + Math.exp((-t * 5) / len) * 0.5), 2.2)), 420) }
const b808 = (n: number, len: number, drive = 2.4) => { const s = sweep(note(n) * 2.6, note(n), 48); return make(len, t => sat(s(t) * Math.min(1, t * 400) * Math.exp((-t * 2.1) / len), drive)) }

// ---------- tones ----------
type Wave = 'saw' | 'sq' | 'sin' | 'tri'
const osc = (w: Wave, x: number) => { x -= Math.floor(x); return w === 'saw' ? 2 * x - 1 : w === 'sq' ? (x < 0.5 ? 1 : -1) : w === 'tri' ? 4 * Math.abs(x - 0.5) - 1 : Math.sin(x * TAU) }
function tone(ns: number[], len: number, o: { w?: Wave; a?: number; d?: number; det?: number; cut?: number; env?: number; vib?: number } = {}) {
  const w = o.w ?? 'saw', a = o.a ?? 0.005, d = o.d ?? 3, det = o.det ?? 0
  const vs = det ? [-det, 0, det] : [0]
  const fs = ns.flatMap(n => vs.map(v => [note(n + v), rnd(n + v * 7)]))
  const b = make(len, t => {
    let s = 0
    const v = o.vib ? o.vib * 0.004 * Math.sin(t * 34) : 0
    for (const [f, p] of fs) s += osc(w, t * f * (1 + v) + p)
    return (s / Math.sqrt(fs.length)) * Math.min(1, t / a) * Math.exp((-t * d) / len) * 0.5
  })
  const c = o.cut ?? 3000, e = o.env ?? 0
  return lp(lp(b, t => c + e * Math.exp(-t * 14)), t => c * 1.5 + e * Math.exp(-t * 14))
}

class Song {
  L: Float32Array; R: Float32Array; step: number; duck: number[] = []
  constructor(public bpm: number, public bars: number, tail = 1.2) {
    this.step = 60 / bpm / 4
    const n = Math.ceil((bars * 16 * this.step + tail) * SR)
    this.L = new Float32Array(n)
    this.R = new Float32Array(n)
  }
  add(b: Float32Array, step: number, g = 1, pan = 0) {
    const o = Math.round(step * this.step * SR)
    const l = g * Math.min(1, 1 - pan), r = g * Math.min(1, 1 + pan)
    for (let i = 0; i < b.length && o + i < this.L.length; i++) {
      if (o + i < 0) continue
      this.L[o + i] += b[i] * l
      this.R[o + i] += b[i] * r
    }
  }
  /** Pattern string: x = hit, o = quiet hit, one character per 16th. */
  pat(p: string, b: Float32Array, g = 1, pan = 0, from = 0, to = this.bars) {
    p = p.replace(/\s/g, '')
    for (let s = from * 16; s < to * 16; s++) {
      const c = p[s % p.length]
      if (c === 'x') this.add(b, s, g, pan)
      else if (c === 'o') this.add(b, s, g * 0.45, pan)
    }
  }
  each(from: number, to: number, f: (bar: number, s: number) => void) { for (let b = from; b < to; b++) f(b, b * 16) }
  /** Side-chain: dip the mix so far on every hit of the pattern. */
  pump(p: string, depth = 0.6, from = 0, to = this.bars) {
    const len = Math.round(this.step * 3.6 * SR)
    for (let s = from * 16; s < to * 16; s++) if (p[s % p.length] === 'x') {
      const o = Math.round(s * this.step * SR)
      for (let i = 0; i < len && o + i < this.L.length; i++) {
        const g = 1 - depth * (1 - i / len) ** 1.6
        this.L[o + i] *= g
        this.R[o + i] *= g
      }
    }
  }
  echo(steps: number, fb = 0.35) {
    const d = Math.round(steps * this.step * SR)
    for (let i = d; i < this.L.length; i++) {
      this.L[i] += this.R[i - d] * fb
      this.R[i] += this.L[i - d] * fb * 0.9
    }
  }
  room(g = 0.25) {
    const ds = [1423, 2311, 3187, 4519, 6101].map(x => x)
    const l = this.L.slice(), r = this.R.slice()
    ds.forEach((d, k) => {
      const q = g * 0.6 ** k
      for (let i = d; i < this.L.length; i++) { this.L[i] += r[i - d] * q; this.R[i] += l[i - d] * q }
    })
  }
  done(drive = 1.1, vol = 0.85): Stereo {
    let m = 0
    for (const c of [this.L, this.R]) for (let i = 0; i < c.length; i++) m = Math.max(m, Math.abs(c[i]))
    const k = m ? 1 / m : 1
    const n = Math.round(0.6 * SR)
    for (const c of [this.L, this.R]) for (let i = 0; i < c.length; i++) c[i] = sat(c[i] * k * 1.6, drive) * vol * Math.min(1, (c.length - i) / n)
    return [this.L, this.R]
  }
}

export interface MusicDef { id: string; n: string; mood: string; bpm: number; bars: number; make: () => Stereo }
const M = (id: string, n: string, mood: string, bpm: number, bars: number, f: (s: Song) => void, drive = 1.2): MusicDef =>
  ({ id, n, mood, bpm, bars, make: () => { seed = 7; const s = new Song(bpm, bars); f(s); return s.done(drive) } })
const minor = [0, 2, 3, 5, 7, 8, 10]
const deg = (root: number, d: number) => root + minor[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7)

export const MUSIC: MusicDef[] = [
  M('phonk', 'Mitternachts-Drift', 'Phonk', 138, 20, s => {
    const mel = [0, 0, 3, 0, 5, 3, 0, -2, 0, 0, 3, 5, 7, 5, 3, 1]
    s.each(0, 20, (b, q) => { for (let i = 0; i < 16; i += 2) if (b >= 2 || i % 4 === 0) s.add(cowbell(deg(64, mel[(i / 2 + (b % 2) * 8) % 16]), 0.22), q + i, 0.42, i % 4 ? 0.2 : -0.2) })
    s.each(4, 20, (b, q) => { const n = [28, 28, 31, 26][b % 4]; for (const i of [0, 6, 10]) s.add(b808(n, s.step * 4.2, 4), q + i, 0.75) })
    s.pump('x...x...x...x...', 0.5, 4)
    s.pat('x...x...x...x...', kick(0.34, 50, 3), 0.95, 0, 4)
    s.pat('....x.......x...', clap(), 0.55, 0, 4)
    s.pat('x.x.x.xxx.x.x.xx', hat(0.05), 0.25, 0.3, 2)
    s.add(crash(), 64, 0.4); s.add(crash(), 192, 0.4)
  }, 2.2),
  M('montagem', 'Montagem Rio', 'Funk', 130, 20, s => {
    const k = kick(0.26, 58, 3), t1 = perc(210), t2 = perc(330), t3 = perc(160, 0.16)
    s.each(0, 20, (b, q) => { const m = [0, 0, 5, 3]; const n = deg(57, m[b % 4]); for (const i of [0, 3, 6, 10, 12]) s.add(tone([n, n + 12], s.step * 1.6, { w: 'sq', cut: 1600, env: 3000, d: 5 }), q + i, b < 2 ? 0.3 : 0.42, i % 2 ? 0.25 : -0.25) })
    s.each(2, 20, (b, q) => { for (const i of [0, 6, 12]) s.add(b808([33, 33, 38, 36][b % 4], s.step * 3, 4), q + i, 0.6) })
    s.pat('x..x..x...x.x...', k, 0.95, 0, 2)
    s.pat('...x..x....x..x.', t1, 0.5, -0.3, 2)
    s.pat('......x.x.....xx', t2, 0.42, 0.35, 2)
    s.pat('..x.....x..x....', t3, 0.5, 0, 6)
    s.pat('....x.......x...', clap(), 0.5, 0, 4)
    s.pat('x.xxx.xxx.xxx.xx', hat(0.03), 0.2, 0.2, 4)
  }, 2),
  M('house', 'Rooftop', 'House', 124, 20, s => {
    const ch = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [52, 55, 59, 62]]
    s.each(0, 20, (b, q) => { for (const i of [2, 5, 8, 11, 14]) s.add(tone(ch[b % 4], s.step * 2.2, { det: 0.08, cut: 900 + b * 90, env: 2200, d: 4 }), q + i, 0.35, i % 4 ? 0.15 : -0.15) })
    s.each(4, 20, (b, q) => { const n = [33, 29, 31, 28][b % 4]; for (let i = 2; i < 16; i += 4) s.add(tone([n], s.step * 1.8, { w: 'sq', cut: 420, d: 3 }), q + i, 0.6) })
    s.pump('x...', 0.55, 2); s.pat('x...', kick(0.36, 50, 1.6), 0.95, 0, 2)
    s.pat('....x.......x...', clap(), 0.45, 0, 4); s.pat('..x.', hat(0.12), 0.3, 0.1, 4); s.pat('xoxo', hat(0.03), 0.14, -0.3, 8); s.room(0.12)
  }),
  M('techno', 'Bunker', 'Techno', 134, 20, s => {
    s.each(0, 20, (b, q) => { for (let i = 0; i < 16; i++) s.add(tone([33 + (i % 8 === 6 ? 3 : 0)], s.step * 0.9, { cut: 260 + 700 * Math.abs(Math.sin((b * 16 + i) * 0.03)), env: 900, d: 4 }), q + i, i % 4 ? 0.42 : 0.15) })
    s.each(8, 20, (b, q) => { for (const i of [0, 3, 6, 9, 12]) s.add(tone([69, 72], s.step * 1.4, { w: 'sq', cut: 1800, env: 2500, d: 6 }), q + i, 0.16, i % 2 ? 0.4 : -0.4) })
    s.echo(3, 0.3); s.pump('x...', 0.6); s.pat('x...', kick(0.38, 46, 3), 1); s.pat('..x.', hat(0.09), 0.26, 0, 4); s.pat('....x.......x...', clap(), 0.3, 0, 8); s.add(crash(), 128, 0.4)
  }, 1.8),
  M('trap', 'Nachtfahrt', 'Trap', 142, 20, s => {
    const mel = [7, 5, 3, 0, 3, 2, 0, -3]
    s.each(0, 20, (b, q) => { s.add(tone([deg(64, mel[b % 8]), deg(64, mel[b % 8]) + 12], s.step * 7, { w: 'tri', cut: 2600, d: 3, vib: 1 }), q, 0.35, -0.2); s.add(tone([deg(64, mel[(b + 3) % 8])], s.step * 5, { w: 'tri', cut: 2600, d: 3 }), q + 10, 0.25, 0.3) })
    s.echo(6, 0.32)
    s.each(4, 20, (b, q) => { const n = [28, 28, 24, 26][b % 4]; for (const [i, l] of [[0, 7], [7, 3], [10, 6]]) s.add(b808(n, s.step * l, 2.6), q + i, 0.8) })
    s.pat('x......x..x.....', kick(0.3, 52, 2), 0.8, 0, 4); s.pat('........x.......', snare(), 0.6, 0, 4)
    s.pat('x.x.x.x.x.xxx.x.', hat(0.04), 0.28, 0.15, 2)
    s.each(4, 20, (b, q) => { if (b % 2) for (let i = 0; i < 6; i++) s.add(hat(0.03), q + 12 + i / 1.5, 0.22, -0.3) })
  }, 1.7),
  M('lofi', 'Regenfenster', 'Lo-Fi', 82, 12, s => {
    const ch = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [55, 59, 62, 65]]
    s.each(0, 12, (b, q) => { ch[b % 4].forEach((n, i) => s.add(tone([n], s.step * 15, { w: 'tri', a: 0.02, cut: 900, d: 2.2, vib: 2 }), q + i * 0.12, 0.4, (i - 1.5) * 0.2)); s.add(tone([ch[b % 4][0] - 24], s.step * 7, { w: 'sin', cut: 400, d: 2 }), q, 0.75); s.add(tone([ch[b % 4][0] - 24], s.step * 5, { w: 'sin', cut: 400, d: 2 }), q + 10, 0.6)
      const m = [76, 74, 72, 69, 67, 72]; if (b > 1) for (const i of [2, 6, 11]) s.add(tone([m[(b * 3 + i) % 6]], s.step * 4, { w: 'tri', cut: 1800, d: 4 }), q + i, 0.2, 0.25) })
    s.echo(3, 0.22); s.pat('x.....x...x.....', lp(kick(0.3, 55, 1.2), 1800), 0.8); s.pat('....x.......x..o', lp(snare(), 3800), 0.42); s.pat('x.ox.ox.x.ox.oxo', lp(hat(0.05), 9000), 0.22, 0.2)
    for (let i = 0; i < s.L.length; i++) { const c = rnd(i * 0.37) > 0.99985 ? noise() * 0.3 : 0, n = noise() * 0.006; s.L[i] += n + c; s.R[i] += n - c }
  }, 1.1),
  M('synthwave', 'Neon Highway', 'Synthwave', 104, 16, s => {
    const r = [45, 41, 48, 43], ch = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]]
    s.each(0, 16, (b, q) => { s.add(tone(ch[b % 4], s.step * 16, { det: 0.12, a: 0.15, cut: 1400, d: 0.6 }), q, 0.42); for (let i = 0; i < 16; i += 2) s.add(tone([r[b % 4] - (i % 4 ? 0 : 12)], s.step * 1.7, { cut: 500, env: 1600, d: 3 }), q + i, 0.5)
      const a = [...ch[b % 4], ch[b % 4][1] + 12]; if (b >= 4) for (let i = 0; i < 16; i++) s.add(tone([a[i % 4] + 12], s.step * 1.2, { w: 'sq', cut: 2400, env: 1500, d: 5 }), q + i, 0.13, i % 2 ? 0.4 : -0.4) })
    s.echo(3, 0.25); s.pump('x...', 0.35, 2); s.pat('x...x...', kick(0.32, 50, 1.6), 0.85, 0, 2); s.pat('....x...', snare(), 0.6, 0, 4); s.pat('..x.', hat(0.06), 0.2, 0.1, 4); s.room(0.18)
  }),
  M('epic', 'Aufstieg', 'Cinematic', 90, 16, s => {
    const r = [38, 34, 41, 36], ch = [[62, 65, 69], [58, 62, 65], [65, 69, 72], [60, 64, 67]]
    s.each(0, 16, (b, q) => { const g = 0.25 + b * 0.02; s.add(tone(ch[b % 4], s.step * 17, { det: 0.1, a: 0.25, cut: 700 + b * 160, d: 0.5 }), q, g); s.add(tone([r[b % 4], r[b % 4] - 12], s.step * 17, { det: 0.07, a: 0.08, cut: 500, d: 0.7 }), q, 0.5)
      if (b >= 4) for (let i = 0; i < 16; i++) s.add(tone([ch[b % 4][i % 3] + (i % 6 > 2 ? 12 : 0)], s.step * 1.1, { cut: 1500, env: 1200, d: 4 }), q + i, 0.2, i % 2 ? 0.3 : -0.3) })
    const boom = kick(1.1, 36, 1.4); s.pat('x...............', boom, 1, 0, 2); s.pat('x.....x...x.x...', kick(0.5, 44, 1.6), 0.6, 0, 8); s.pat('....x.......x...', snare(), 0.35, 0, 12); s.add(crash(), 128, 0.5); s.add(crash(), 192, 0.5); s.room(0.4)
  }, 1.3),
  M('dnb', 'Tiefflug', 'Drum & Bass', 172, 24, s => {
    const n = [33, 33, 36, 31]
    s.each(0, 24, (b, q) => { if (b % 2 === 0) s.add(tone([57, 60, 64, 67], s.step * 30, { det: 0.1, a: 0.3, cut: 1100, d: 0.7 }), q, 0.35); if (b >= 4) for (const [i, l] of [[0, 5], [6, 3], [10, 5]]) s.add(tone([n[b % 4]], s.step * l, { det: 0.18, cut: 500, env: 900, d: 1.6 }), q + i, 0.65) })
    s.pump('x.........x.....', 0.4, 4); s.pat('x.........x.....', kick(0.26, 54, 2), 0.95, 0, 4); s.pat('....x.......x...', snare(), 0.75, 0, 4); s.pat('x.x.x.x.x.x.x.x.', hat(0.04), 0.24, 0.2, 2); s.pat('.......o.o.....o', snare(), 0.3, -0.2, 8); s.add(crash(), 64, 0.4); s.room(0.12)
  }, 1.6),
  M('jersey', 'Jersey Sprung', 'Club', 140, 20, s => {
    const ch = [[60, 63, 67], [58, 62, 65], [56, 60, 63], [55, 58, 62]]
    s.each(0, 20, (b, q) => { for (const i of [0, 3, 6, 8, 11, 14]) s.add(tone(ch[b % 4].map(x => x + 12), s.step * 1.4, { w: 'sq', cut: 1500, env: 2600, d: 5 }), q + i, 0.2, i % 2 ? 0.3 : -0.3); if (b >= 2) s.add(b808([36, 34, 32, 31][b % 4], s.step * 8, 1.8), q, 0.6) })
    s.echo(3, 0.2); s.pat('x...x...x..x..x.', kick(0.24, 56, 2.2), 0.9, 0, 2); s.pat('....x.......x...', clap(), 0.5, 0, 4); s.pat('..x...x...x...x.', perc(720, 0.07), 0.3, 0.3, 4); s.pat('xoxoxoxo', hat(0.03), 0.16, 0, 6)
  }, 1.6),
  M('chip', 'Level 1', '8-Bit', 150, 20, s => {
    const m = [0, 2, 4, 7, 4, 2, 4, 9, 7, 4, 2, 0, 2, 4, 2, -1], r = [48, 45, 41, 43]
    s.each(0, 20, (b, q) => { for (let i = 0; i < 8; i++) s.add(tone([72 + [0, 2, 4, 5, 7, 9, 11][((m[(i + b * 8) % 16] % 7) + 7) % 7]], s.step * 1.7, { w: 'sq', cut: 6000, d: 2 }), q + i * 2, 0.24, 0.1); for (let i = 0; i < 16; i += 2) s.add(tone([r[b % 4] + (i % 4 ? 12 : 0)], s.step * 1.5, { w: 'tri', cut: 5000, d: 1 }), q + i, 0.42) })
    s.pat('x...', kick(0.12, 80, 2), 0.6, 0, 2); s.pat('....x...', hp(snare(), 1500), 0.4, 0, 2); s.pat('..x.', hat(0.03), 0.25, 0, 4)
  }, 1.4),
  M('ambient', 'Schwerelos', 'Ruhig', 70, 10, s => {
    const ch = [[57, 60, 64, 71], [53, 57, 60, 67], [48, 55, 60, 64], [55, 59, 62, 69]]
    s.each(0, 10, (b, q) => { s.add(tone(ch[b % 4], s.step * 22, { det: 0.09, a: 1.1, cut: 1000, d: 0.8 }), q, 0.5); s.add(tone([ch[b % 4][0] - 24], s.step * 18, { w: 'sin', a: 0.5, cut: 300, d: 0.8 }), q, 0.6); for (const i of [3, 7, 12]) s.add(tone([ch[b % 4][i % 4] + 12], s.step * 7, { w: 'sin', cut: 3000, d: 5 }), q + i, 0.2, i % 2 ? 0.4 : -0.4) })
    s.echo(6, 0.4); s.room(0.45)
  }, 1),
  M('hyper', 'Zuckerschock', 'Hyperpop', 160, 24, s => {
    const ch = [[65, 69, 72], [67, 71, 74], [69, 72, 76], [64, 67, 71]], m = [12, 7, 9, 12, 14, 12, 9, 7]
    s.each(0, 24, (b, q) => { for (const i of [0, 3, 6, 10, 12]) s.add(tone(ch[b % 4], s.step * 2, { det: 0.16, cut: 3500, env: 3000, d: 2.5 }), q + i, 0.3); if (b >= 4) for (let i = 0; i < 8; i++) s.add(tone([65 + m[(i + b) % 8]], s.step * 1.4, { w: 'sq', cut: 5000, d: 4 }), q + i * 2, 0.17, i % 2 ? 0.35 : -0.35); if (b >= 4) s.add(b808([29, 31, 33, 28][b % 4], s.step * 12, 5), q, 0.6) })
    s.pump('x...', 0.5, 4); s.pat('x...', kick(0.28, 54, 3), 0.95, 0, 4); s.pat('....x...', clap(), 0.6, 0, 4); s.pat('xxxx', hat(0.02), 0.15, 0.2, 8); s.add(crash(), 64, 0.45)
  }, 2),
]
export const MUSICMAP = Object.fromEntries(MUSIC.map(m => [m.id, m]))

export interface SfxDef { id: string; n: string; make: () => Float32Array }
const S = (id: string, n: string, f: () => Float32Array): SfxDef => ({ id, n, make: () => { seed = 11; return norm(f()) } })
const norm = (b: Float32Array) => { let m = 0; for (const x of b) m = Math.max(m, Math.abs(x)); if (m) for (let i = 0; i < b.length; i++) b[i] *= 0.9 / m; return b }
const band = (len: number, f: (t: number) => number, env: (t: number) => number, q = 1) => { const a = make(len, t => noise() * env(t)); const b = a.slice(); lp(lp(a, t => f(t) * (1 + q)), t => f(t) * (1 + q)); lp(b, t => f(t) / (1 + q)); return make(len, (_, i) => a[i] - b[i]) }
export const SFX: SfxDef[] = [
  S('whoosh', 'Whoosh', () => band(0.55, t => 400 + 3800 * Math.sin(Math.min(1, t / 0.55) * Math.PI) ** 2, t => Math.sin(Math.min(1, t / 0.55) * Math.PI) ** 2)),
  S('swish', 'Swish kurz', () => band(0.24, t => 1500 + 6000 * (t / 0.24), t => Math.sin((t / 0.24) * Math.PI) ** 1.5)),
  S('whooshlow', 'Whoosh tief', () => band(0.9, t => 150 + 1200 * Math.sin((t / 0.9) * Math.PI) ** 2, t => Math.sin((t / 0.9) * Math.PI) ** 2)),
  S('impact', 'Einschlag', () => { const s = sweep(170, 34, 13); const n = lp(make(1.3, t => noise() * Math.exp(-t * 11)), 2600); return make(1.3, (t, i) => sat(s(t) * Math.exp(-t * 3.2) + n[i], 2)) }),
  S('boom', 'Film-Boom', () => { const s = sweep(90, 27, 5); return make(2.6, t => sat(s(t) * Math.exp(-t * 1.6) * Math.min(1, t * 90), 2.6)) }),
  S('drop', 'Bass-Drop', () => { const s = sweep(320, 30, 2.4); return make(1.8, t => sat(s(t) * Math.exp(-t * 0.9), 3)) }),
  S('riser', 'Riser', () => { let ph = 0; const n = band(2, t => 400 + 7000 * (t / 2) ** 2, t => (t / 2) ** 2); return make(2, (t, i) => { ph += (110 + 900 * (t / 2) ** 2) / SR; return n[i] * 1.4 + osc('saw', ph) * 0.18 * (t / 2) ** 1.5 }) }),
  S('reverse', 'Reverse-Becken', () => crash().reverse()),
  S('click', 'Klick', () => make(0.04, t => Math.sin(t * TAU * 2400) * Math.exp(-t * 260) + noise() * 0.5 * Math.exp(-t * 700))),
  S('pop', 'Plopp', () => { const s = sweep(240, 900, -9); return make(0.09, t => s(t) * Math.exp(-t * 40)) }),
  S('ding', 'Ding', () => make(1.4, t => (Math.sin(t * TAU * 1318) + 0.5 * Math.sin(t * TAU * 2637) + 0.25 * Math.sin(t * TAU * 5920) * Math.exp(-t * 9)) * Math.exp(-t * 4))),
  S('success', 'Erfolg', () => make(0.9, t => { let s = 0; [[0, 784], [0.09, 988], [0.18, 1175], [0.27, 1568]].forEach(([d, f]) => { if (t > d) s += Math.sin((t - d) * TAU * f) * Math.exp(-(t - d) * 7) }); return s })),
  S('error', 'Fehler', () => make(0.5, t => osc('sq', t * (t < 0.2 ? 196 : 147)) * (t < 0.17 || t > 0.2 ? 0.5 : 0))),
  S('coin', 'Münze', () => make(0.6, t => osc('sq', t * (t < 0.08 ? 988 : 1319)) * Math.exp(-Math.max(0, t - 0.08) * 6))),
  S('laser', 'Laser', () => { const s = sweep(3200, 160, 11); return make(0.4, t => sat(s(t) * Math.exp(-t * 7), 3)) }),
  S('glitch', 'Glitch', () => make(0.45, t => { const q = Math.floor(t * 38); return rnd(q) > 0.4 ? osc('sq', t * (120 + rnd(q + 9) * 2600)) * rnd(q + 4) + noise() * 0.4 * (rnd(q + 2) > 0.6 ? 1 : 0) : 0 })),
  S('shutter', 'Kamera', () => hp(make(0.2, t => noise() * (Math.exp(-t * 150) + (t > 0.09 ? 0.8 * Math.exp(-(t - 0.09) * 120) : 0))), 1200)),
  S('scratch', 'Scratch', () => band(0.42, t => 700 + 2600 * Math.abs(Math.sin(t * 19)), t => Math.abs(Math.sin(t * 19)) * Math.exp(-t * 1.5), 0.4)),
  S('key', 'Tastatur', () => { const b = buf(1); for (let k = 0; k < 9; k++) { const o = Math.floor((k * 0.105 + rnd(k) * 0.03) * SR); for (let i = 0; i < 1600 && o + i < b.length; i++) b[o + i] += noise() * Math.exp(-i / 160) * (0.5 + rnd(k + 3) * 0.5) } return hp(b, 1800) }),
  S('heart', 'Herzschlag', () => { const a = sweep(110, 42, 30), c = sweep(100, 38, 30); return make(0.9, t => a(t) * Math.exp(-t * 16) + (t > 0.24 ? c(t - 0.24) * 0.8 * Math.exp(-(t - 0.24) * 16) : 0)) }),
  S('static', 'Rauschen', () => make(0.8, t => noise() * (rnd(Math.floor(t * 50)) > 0.2 ? 0.7 : 0.2))),
  S('clock', 'Uhr', () => { const b = buf(2); for (let k = 0; k < 4; k++) { const o = Math.floor(k * 0.5 * SR); for (let i = 0; i < 2400; i++) b[o + i] += Math.sin((i / SR) * TAU * (k % 2 ? 1900 : 2500)) * Math.exp(-i / 200) } return b }),
  S('clapS', 'Klatschen', () => clap()),
  S('sub', 'Sub-Puls', () => make(0.7, t => Math.sin(t * TAU * 44) * Math.sin(Math.min(1, t / 0.7) * Math.PI))),
]
export const SFXMAP = Object.fromEntries(SFX.map(m => [m.id, m]))

/** synth id is "m:<music>" or "s:<sound>". */
export function renderSynth(id: string): Stereo {
  if (id.startsWith('m:')) return MUSICMAP[id.slice(2)].make()
  const b = SFXMAP[id.slice(2)].make()
  return [b, b]
}
export const synthInfo = (id: string) => {
  if (id.startsWith('m:')) {
    const m = MUSICMAP[id.slice(2)]
    const dur = (m.bars * 4 * 60) / m.bpm
    return { name: m.n, dur, bpm: m.bpm, beats: Array.from({ length: m.bars * 4 }, (_, i) => (i * 60) / m.bpm) }
  }
  const s = SFXMAP[id.slice(2)]
  return { name: s.n, dur: s.make().length / SR, bpm: undefined, beats: undefined }
}
