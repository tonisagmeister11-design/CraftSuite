// One pass over the audio: waveform peaks, a 32 band spectrum at 30 Hz and beat tracking.
import type { Pcm } from './pcm'

export interface Analysis { peaks: Uint8Array; bands: Uint8Array; beats?: number[]; bpm?: number }
export const PEAKS = 100, BANDS = 32, BAND_FPS = 30

const N = 1024
const cosT = new Float32Array(N / 2), sinT = new Float32Array(N / 2), win = new Float32Array(N)
for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos((2 * Math.PI * i) / N); sinT[i] = Math.sin((2 * Math.PI * i) / N) }
for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)
function fft(re: Float32Array, im: Float32Array) {
  for (let i = 1, j = 0; i < N; i++) {
    let b = N >> 1
    for (; j & b; b >>= 1) j ^= b
    j ^= b
    if (i < j) { const a = re[i]; re[i] = re[j]; re[j] = a; const c = im[i]; im[i] = im[j]; im[j] = c }
  }
  for (let len = 2; len <= N; len <<= 1) {
    const h = len >> 1, s = N / len
    for (let i = 0; i < N; i += len) for (let k = 0; k < h; k++) {
      const c = cosT[k * s], d = -sinT[k * s], a = i + k, b = a + h
      const xr = re[b] * c - im[b] * d, xi = re[b] * d + im[b] * c
      re[b] = re[a] - xr; im[b] = im[a] - xi
      re[a] += xr; im[a] += xi
    }
  }
}

export async function analyse(src: Promise<Pcm>, dur: number, findBeats: boolean): Promise<Analysis> {
  const p = await src
  const peaks = new Uint8Array(Math.ceil(dur * PEAKS) + 1)
  const frames = Math.ceil(dur * BAND_FPS) + 1
  const raw = new Float32Array(frames * BANDS)
  const HOP = 0.01
  const flux = new Float32Array(Math.ceil(dur / HOP) + 1)
  const total = Math.floor(dur * p.rate)
  const mono = new Float32Array(p.size + N)
  const re = new Float32Array(N), im = new Float32Array(N)
  const prev = new Float32Array(N / 2)
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => Math.max(1, Math.round((40 * (14000 / 40) ** (i / BANDS) * N) / p.rate)))
  for (let i = 1; i <= BANDS; i++) if (edges[i] <= edges[i - 1]) edges[i] = edges[i - 1] + 1
  let nextBand = 0, nextFlux = 0, last = performance.now()
  for (let k = 0; k * p.size < total; k++) {
    const c = await p.chunk(k)
    mono.copyWithin(0, p.size) // last N samples of the previous chunk
    const a = c.ch[0], b = c.ch[1] ?? a, n = c.n
    const pr = p.rate / PEAKS
    for (let i = 0; i < p.size; i++) {
      const v = i < n ? (a[i] + b[i]) * 0.5 : 0
      mono[N + i] = v
      const q = Math.floor((k * p.size + i) / pr), m = Math.min(255, Math.abs(v) * 255)
      if (q < peaks.length && m > peaks[q]) peaks[q] = m
    }
    const base = k * p.size - N // time of mono[0] in samples
    const spec = (at: number) => { // window ends at sample `at`
      const o = at - base - N
      for (let i = 0; i < N; i++) { re[i] = (mono[o + i] ?? 0) * win[i]; im[i] = 0 }
      fft(re, im)
    }
    const lim = (k + 1) * p.size
    while (nextBand < frames && Math.round((nextBand / BAND_FPS) * p.rate) + N / 2 <= lim) {
      spec(Math.max(Math.round((nextBand / BAND_FPS) * p.rate) + N / 2, base + N))
      for (let q = 0; q < BANDS; q++) {
        let m = 0
        for (let i = edges[q]; i < Math.min(edges[q + 1], N / 2); i++) m = Math.max(m, Math.hypot(re[i], im[i]))
        raw[nextBand * BANDS + q] = Math.log10(1 + m * 0.35) * (0.75 + (q / BANDS) * 0.8)
      }
      nextBand++
    }
    if (findBeats) while (nextFlux < flux.length && Math.round(nextFlux * HOP * p.rate) <= lim) {
      spec(Math.max(Math.round(nextFlux * HOP * p.rate), base + N))
      let f = 0
      for (let i = 1; i < N / 2; i++) {
        const m = Math.log1p(Math.hypot(re[i], im[i]) * 4)
        if (m > prev[i]) f += (m - prev[i]) * (i < 8 ? 3 : 1)
        prev[i] = m
      }
      flux[nextFlux++] = f
    }
    if (performance.now() - last > 14) {
      await new Promise(r => setTimeout(r))
      last = performance.now()
    }
  }
  let max = 1e-6
  for (const v of raw) if (v > max) max = v
  const bands = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bands[i] = Math.min(255, (raw[i] / max) * 255)
  return { peaks, bands, ...(findBeats ? trackBeats(flux, HOP) : {}) }
}

/** Dynamic programming beat tracker (after Ellis 2007). */
export function trackBeats(flux: Float32Array, hop: number): { beats?: number[]; bpm?: number } {
  const n = flux.length
  if (n * hop < 3) return {}
  // Local mean removal and normalisation.
  const o = new Float32Array(n), W = Math.round(0.5 / hop)
  let sum = 0
  for (let i = 0; i < Math.min(W, n); i++) sum += flux[i]
  let dev = 0
  for (let i = 0; i < n; i++) {
    if (i + W < n) sum += flux[i + W]
    if (i - W - 1 >= 0) sum -= flux[i - W - 1]
    const cnt = Math.min(n - 1, i + W) - Math.max(0, i - W) + 1
    o[i] = Math.max(0, flux[i] - sum / cnt)
    dev += o[i] * o[i]
  }
  dev = Math.sqrt(dev / n)
  if (dev < 1e-4) return {}
  for (let i = 0; i < n; i++) o[i] /= dev
  // Tempo: autocorrelation weighted towards 120 BPM.
  let best = 0, lag = 0
  const lo = Math.round(60 / 200 / hop), hi = Math.round(60 / 65 / hop)
  const ac = (l: number) => { let s = 0; for (let i = l; i < n; i++) s += o[i] * o[i - l]; return s / (n - l) }
  for (let l = lo; l <= hi && l < n / 2; l++) {
    const bpm = 60 / (l * hop)
    const w = Math.exp(-0.5 * (Math.log2(bpm / 122) / 0.9) ** 2)
    const v = (ac(l) + 0.5 * (2 * l < n / 2 ? Math.max(ac(2 * l - 1), ac(2 * l), ac(2 * l + 1)) : 0)) * w
    if (v > best) { best = v; lag = l }
  }
  if (!lag) return {}
  const score = new Float32Array(n), from = new Int32Array(n).fill(-1)
  const tight = 120
  for (let i = 0; i < n; i++) {
    let b = -Infinity, k = -1
    for (let j = Math.max(0, i - lag * 2); j <= i - Math.floor(lag / 2); j++) {
      const v = score[j] - tight * Math.log((i - j) / lag) ** 2
      if (v > b) { b = v; k = j }
    }
    score[i] = o[i] + (k >= 0 && b > 0 ? b : 0)
    from[i] = k >= 0 && b > 0 ? k : -1
  }
  let e = n - 1
  for (let i = Math.max(0, n - lag * 2); i < n; i++) if (score[i] > score[e]) e = i
  const beats: number[] = []
  while (e >= 0) { beats.push(e * hop); e = from[e] }
  beats.reverse()
  const gaps = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b)
  const g = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : lag * hop
  return { beats: beats.map(b => Math.round(b * 1000) / 1000), bpm: Math.round((60 / g) * 10) / 10 }
}
