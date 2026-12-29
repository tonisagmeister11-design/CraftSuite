// One mixer for preview and export: what you hear is what gets written to the file.
import { clamp } from './ease'
import { end, isTimed, mediaOf, srcTime, speedAt, val, type Clip, type Project } from './model'
import { assets } from './media'
import { pcmOf, type Pcm } from './pcm'

export const SR = 48000
export const VOICES: [string, string][] = [['', 'Normal'], ['deep', 'Tiefe Stimme'], ['monster', 'Monster'], ['chip', 'Helium'], ['robot', 'Roboter'], ['phone', 'Telefon'], ['muffle', 'Unter Wasser'], ['radio', 'Altes Radio'], ['bass', 'Bass-Boost'], ['echo', 'Echo'], ['hall', 'Halle']]

interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number; z: Float32Array }
function biquad(type: 'lp' | 'hp' | 'ls', f: number, q: number, gain = 0): Biquad {
  const w = (2 * Math.PI * f) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q)
  let b0, b1, b2, a0, a1, a2
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al }
  else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al }
  else {
    const A = 10 ** (gain / 40), r = 2 * Math.sqrt(A) * al
    b0 = A * (A + 1 - (A - 1) * c + r); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - r)
    a0 = A + 1 + (A - 1) * c + r; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - r
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0, z: new Float32Array(4) }
}
function filt(q: Biquad, x: Float32Array, ch: number) {
  let z1 = q.z[ch * 2], z2 = q.z[ch * 2 + 1]
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = q.b0 * v + z1
    z1 = q.b1 * v - q.a1 * y + z2
    z2 = q.b2 * v - q.a2 * y
    x[i] = y
  }
  q.z[ch * 2] = z1
  q.z[ch * 2 + 1] = z2
}
const FILTERS: Record<string, () => Biquad[]> = {
  phone: () => [biquad('hp', 420, 0.8), biquad('hp', 420, 0.8), biquad('lp', 2900, 0.9), biquad('lp', 2900, 0.9)],
  radio: () => [biquad('hp', 600, 1), biquad('lp', 3400, 1.4)],
  muffle: () => [biquad('lp', 520, 0.8), biquad('lp', 700, 0.7)],
  bass: () => [biquad('ls', 130, 0.8, 11)],
}
const PITCH: Record<string, number> = { deep: 0.8, monster: 0.6, chip: 1.55 }
const TAPS: Record<string, [number, number][]> = {
  echo: [[0.24, 0.5], [0.48, 0.28], [0.72, 0.15], [0.96, 0.08]],
  hall: [[0.031, 0.42], [0.053, 0.36], [0.079, 0.33], [0.113, 0.28], [0.151, 0.24], [0.197, 0.2], [0.251, 0.16], [0.313, 0.12], [0.397, 0.09], [0.503, 0.06]],
}

const GR = 0.06, HOPG = GR / 2 // grain length for pitch-true speed changes

export class Mixer {
  private state = new Map<string, { next: number; f: Biquad[] }>()
  /** Mix n samples starting at sample index s0 of the timeline. */
  async mix(p: Project, s0: number, n: number): Promise<[Float32Array, Float32Array]> {
    const L = new Float32Array(n), R = new Float32Array(n)
    const t0 = s0 / SR, t1 = (s0 + n) / SR
    for (const c of p.clips) {
      if (!isTimed(c) || c.mute || c.start >= t1 || end(c) <= t0 || c.speed === 0) continue
      const tr = p.tracks.find(x => x.id === c.track)
      if (!tr || tr.mute) continue
      const m = mediaOf(p, c), a = c.media ? assets.get(c.media) : undefined
      if (!m?.hasAudio || !a || a.missing) continue
      try { await this.clip(c, await pcmOf(a, m.dur), s0, n, L, R) } catch (e) { console.warn('audio', c.name, e) }
    }
    // Soft limiter: linear up to 0.8, then bends smoothly towards 1.
    for (const b of [L, R]) for (let i = 0; i < n; i++) {
      const x = b[i], y = Math.abs(x)
      if (y > 0.8) b[i] = Math.sign(x) * (0.8 + 0.2 * Math.tanh((y - 0.8) / 0.2))
    }
    return [L, R]
  }
  private async clip(c: Clip, pcm: Pcm, s0: number, n: number, L: Float32Array, R: Float32Array) {
    const cs = Math.round(c.start * SR), ce = Math.round(end(c) * SR)
    const a = Math.max(0, cs - s0), b = Math.min(n, ce - s0)
    if (b <= a) return
    const len = b - a
    const pitch = PITCH[c.afx ?? ''] ?? 1
    const u0 = (s0 + a - cs) / SR, u1 = (s0 + b - cs) / SR
    const taps = TAPS[c.afx ?? '']
    const grains = pitch !== 1 || (!!c.keepPitch && (Math.abs(c.speed - 1) > 1e-3 || !!c.curve))
    // Load every chunk this block touches.
    const back = (taps ? taps[taps.length - 1][0] : 0) + (grains ? 26 * HOPG : 0)
    const ts = [srcTime(c, u0 - back), srcTime(c, u1 + (grains ? GR : 0))]
    const pad = grains ? GR * 2 : 0.01
    const i0 = Math.max(0, Math.floor(((Math.min(...ts) - pad) * pcm.rate) / pcm.size))
    const i1 = Math.max(0, Math.floor(((Math.max(...ts) + pad) * pcm.rate) / pcm.size))
    const chunks = new Map<number, Float32Array[]>()
    await Promise.all(Array.from({ length: Math.min(40, i1 - i0 + 1) }, async (_, k) => { chunks.set(i0 + k, (await pcm.chunk(i0 + k)).ch) }))
    const size = pcm.size, rate = pcm.rate
    let ck = -1, cd: Float32Array[] | undefined
    const at = (ch: number, i: number) => {
      if (i < 0) return 0
      const k = Math.floor(i / size)
      if (k !== ck) { ck = k; cd = chunks.get(k) }
      const d = cd && (cd[ch] ?? cd[0])
      return d ? d[i - k * size] ?? 0 : 0
    }
    const read = (ch: number, t: number) => { // 4 point Hermite
      const x = t * rate, i = Math.floor(x), f = x - i
      const y0 = at(ch, i - 1), y1 = at(ch, i), y2 = at(ch, i + 1), y3 = at(ch, i + 2)
      const c1 = 0.5 * (y2 - y0), c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3, c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2)
      return ((c3 * f + c2) * f + c1) * f + y1
    }
    const out = [new Float32Array(len), new Float32Array(len)]
    if (grains) {
      const g0 = Math.floor(u0 / HOPG) - 1, g1 = Math.ceil(u1 / HOPG)
      // Align each grain to where the one before would continue; chains restart every 24 grains so any block computes the same.
      const off = new Map<number, number>()
      const pos = (g: number) => srcTime(c, g * HOPG)
      const head = Math.floor(g0 / 24) * 24
      let prev = 0
      for (let g = head; g <= g1; g++) {
        let d = 0
        if (g % 24 !== 0) {
          const target = pos(g - 1) + prev + HOPG * pitch, here = pos(g)
          let best = -Infinity
          for (let q = -0.009; q <= 0.009; q += 0.00035) {
            let s = 0, e = 1e-6
            for (let k = 0; k < 40; k++) {
              const v = read(0, here + q + k * 0.0003)
              s += v * read(0, target + k * 0.0003)
              e += v * v
            }
            s /= Math.sqrt(e)
            if (s > best) { best = s; d = q }
          }
        }
        off.set(g, d)
        prev = d
      }
      for (let g = g0; g <= g1; g++) {
        const gs = g * HOPG, src = pos(g) + (off.get(g) ?? 0)
        const from = Math.max(0, Math.ceil((gs - u0) * SR)), to = Math.min(len, Math.ceil((gs + GR - u0) * SR))
        for (let i = from; i < to; i++) {
          const x = u0 + i / SR - gs
          const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * x) / GR)
          out[0][i] += w * read(0, src + x * pitch)
          out[1][i] += w * read(1, src + x * pitch)
        }
      }
    } else {
      const STEP = 128
      for (let i = 0; i < len; i += STEP) {
        const q0 = srcTime(c, u0 + i / SR), q1 = srcTime(c, u0 + (i + STEP) / SR), d = (q1 - q0) / STEP
        for (let k = 0; k < STEP && i + k < len; k++) {
          out[0][i + k] = read(0, q0 + d * k)
          out[1][i + k] = read(1, q0 + d * k)
        }
        if (taps) for (const [dl, g] of taps) {
          const sp = speedAt(c, u0 + i / SR) * (c.reverse ? -1 : 1)
          if (u0 + i / SR < dl) continue
          for (let k = 0; k < STEP && i + k < len; k++) {
            out[0][i + k] += g * read(1, q0 + d * k - dl * sp)
            out[1][i + k] += g * read(0, q0 + d * k - dl * sp)
          }
        }
      }
    }
    const fx = FILTERS[c.afx ?? '']
    if (fx) {
      const key = c.id + c.afx
      let st = this.state.get(key)
      if (!st || st.next !== s0 + a) st = { next: 0, f: fx() }
      for (const q of st.f) { filt(q, out[0], 0); filt(q, out[1], 1) }
      st.next = s0 + b
      this.state.set(key, st)
    }
    if (c.afx === 'robot') for (let i = 0; i < len; i++) {
      const m = Math.sin(2 * Math.PI * 62 * (u0 + i / SR))
      const g = 0.35 + 1.1 * m
      out[0][i] *= g
      out[1][i] *= g
    }
    if (c.afx === 'radio') for (const o of out) for (let i = 0; i < len; i++) o[i] = Math.tanh(o[i] * 4) * 0.5
    const STEP = 64
    const gain = (u: number) => {
      let g = val(c, 'vol', u)
      if (c.fadeIn > 0) g *= clamp(u / c.fadeIn)
      if (c.fadeOut > 0) g *= clamp((c.dur - u) / c.fadeOut)
      return g * clamp(u / 0.003) * clamp((c.dur - u) / 0.003)
    }
    let g0 = gain(u0)
    for (let i = 0; i < len; i += STEP) {
      const g1 = gain(Math.min(c.dur, u0 + (i + STEP) / SR)), pan = clamp(val(c, 'pan', u0 + i / SR), -1, 1)
      const pl = Math.min(1, 1 - pan), pr = Math.min(1, 1 + pan)
      for (let k = 0; k < STEP && i + k < len; k++) {
        const g = g0 + ((g1 - g0) * k) / STEP
        L[a + i + k] += out[0][i + k] * g * pl
        R[a + i + k] += out[1][i + k] * g * pr
      }
      g0 = g1
    }
  }
}

let ctx: AudioContext | null = null
export let meter: AnalyserNode | null = null
export function audioCtx(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ sampleRate: SR, latencyHint: 'interactive' })
    // iPhone: play sound even when the ringer switch is off, like other video apps.
    try { (navigator as any).audioSession && ((navigator as any).audioSession.type = 'playback') } catch { /* optional */ }
    meter = ctx.createAnalyser()
    meter.fftSize = 1024
    meter.connect(ctx.destination)
    // iPhone: play even when the ring switch is set to silent.
    try { (navigator as any).audioSession.type = 'playback' } catch { /* not supported */ }
  }
  return ctx
}

/** Schedules mixed blocks sample-exactly; the audio clock drives the picture. */
export class Playback {
  private mixer = new Mixer()
  private stopFn: (() => void) | null = null
  private base = 0
  private from = 0
  running = false
  get time() { return ctx ? this.from + Math.max(0, ctx.currentTime - this.base) : this.from }
  start(get: () => Project, from: number) {
    this.stop()
    const c = audioCtx()
    void c.resume()
    this.running = true
    this.from = from
    this.base = c.currentTime + 0.12
    const out = c.createGain()
    out.connect(meter!)
    const nodes = new Set<AudioBufferSourceNode>()
    let alive = true, pos = Math.round(from * SR)
    const origin = pos, BLOCK = SR / 5
    this.stopFn = () => {
      alive = false
      const now = c.currentTime
      out.gain.setValueAtTime(1, now)
      out.gain.linearRampToValueAtTime(0, now + 0.015)
      setTimeout(() => {
        for (const n of nodes) try { n.stop() } catch { /* ended */ }
        out.disconnect()
      }, 40)
    }
    const loop = async () => {
      while (alive) {
        const ahead = (pos - origin) / SR + this.base - c.currentTime
        if (ahead > 0.9 || c.state !== 'running') {
          await new Promise(r => setTimeout(r, 60))
          // While the browser holds audio back (no gesture yet) keep the start point at now.
          if (c.state !== 'running' && pos === origin) this.base = c.currentTime + 0.12
          continue
        }
        const s = pos
        pos += BLOCK
        const [l, r] = await this.mixer.mix(get(), s, BLOCK)
        if (!alive) return
        const b = c.createBuffer(2, BLOCK, SR)
        b.copyToChannel(l as Float32Array<ArrayBuffer>, 0)
        b.copyToChannel(r as Float32Array<ArrayBuffer>, 1)
        const when = this.base + (s - origin) / SR
        const late = c.currentTime - when
        if (late >= BLOCK / SR) continue
        const node = c.createBufferSource()
        node.buffer = b
        node.connect(out)
        node.onended = () => nodes.delete(node)
        nodes.add(node)
        if (late > 0) node.start(c.currentTime, late)
        else node.start(when)
      }
    }
    void loop()
  }
  stop() {
    this.running = false
    this.stopFn?.()
    this.stopFn = null
  }
}
/** Play a sound once, for listening in the library. */
let probe: AudioBufferSourceNode | null = null
export function preview(ch: Float32Array[] | null) {
  try { probe?.stop() } catch { /* ended */ }
  probe = null
  if (!ch) return
  const c = audioCtx()
  void c.resume()
  const b = c.createBuffer(2, ch[0].length, SR)
  b.copyToChannel(ch[0] as Float32Array<ArrayBuffer>, 0)
  b.copyToChannel((ch[1] ?? ch[0]) as Float32Array<ArrayBuffer>, 1)
  probe = c.createBufferSource()
  probe.buffer = b
  probe.connect(meter!)
  probe.start()
}
