import { ease, lerp, type Ease } from './ease'

export interface KF { t: number; v: number; e?: Ease }
export interface Fx { id: string; type: string; on: boolean; p: Record<string, number> }
export type Kind = 'video' | 'image' | 'text' | 'shape' | 'gen' | 'audio' | 'adjust'
export type Fit = 'cover' | 'contain'

export interface TextStyle {
  s: string; font: string; size: number; color: string; color2: string
  stroke: string; strokeW: number; shadow: string; shadowB: number; shadowX: number; shadowY: number
  bg: string; bgPad: number; bgR: number; align: 'left' | 'center' | 'right'
  spacing: number; lh: number; upper: boolean; italic: boolean; hl: string; hlMode: 'none' | 'word' | 'box'
}
export interface ShapeStyle { type: string; fill: string; stroke: string; strokeW: number; radius: number; w: number; h: number }
export interface Anim { id: string; dur: number }
export interface Clip {
  id: string; track: string; kind: Kind; name: string
  start: number; dur: number
  media?: string; in: number; speed: number; curve?: [number, number][]; curveId?: string
  reverse?: boolean; keepPitch?: boolean
  fit: Fit; flipX?: boolean; flipY?: boolean
  p: Record<string, number>; kf: Record<string, KF[]>
  fx: Fx[]; blend: string; look?: { id: string; amt: number }
  mask?: { type: string; x: number; y: number; w: number; h: number; soft: number; inv?: boolean }
  ain?: Anim; aout?: Anim; aloop?: Anim
  tin?: Anim; tout?: Anim; tloop?: Anim
  trans?: { id: string; dur: number }
  text?: TextStyle; shape?: ShapeStyle; gen?: { type: string; p: Record<string, number> }
  blur?: number // motion blur amount 0..1
  fadeIn: number; fadeOut: number; mute?: boolean; afx?: string
  slot?: number // template placeholder number
}
export interface Track { id: string; kind: 'video' | 'audio'; name: string; main?: boolean; mute?: boolean; hide?: boolean; lock?: boolean }
export interface MediaRef {
  id: string; name: string; type: 'video' | 'image' | 'audio'
  w: number; h: number; dur: number; hasAudio: boolean; size: number
  synth?: string // built-in music or sound effect, rendered on demand
  bpm?: number; beats?: number[]
}
export interface Marker { t: number; c: string; n?: string }
export interface Project {
  id: string; name: string; w: number; h: number; fps: number; bg: string
  tracks: Track[] // bottom to top, audio tracks last
  clips: Clip[]; media: MediaRef[]; markers: Marker[]
  created: number; updated: number; v: 1
}

let counter = 0
export const uid = () => Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 6)
export const EPS = 1e-4

export const DEF_P: Record<string, number> = { x: 0, y: 0, scale: 1, sx: 1, sy: 1, rot: 0, rx: 0, ry: 0, op: 1, cl: 0, cr: 0, ct: 0, cb: 0, round: 0, vol: 1, pan: 0, draw: 1 }
export const GRADE_KEYS = ['exp', 'con', 'sat', 'vib', 'temp', 'tint', 'hi', 'sh', 'fade', 'hue', 'sharp', 'vig', 'grain'] as const

export const DEF_TEXT: TextStyle = {
  s: 'Dein Text', font: 'Anton', size: 0.12, color: '#ffffff', color2: '', stroke: '#000000', strokeW: 0,
  shadow: '#000000', shadowB: 0, shadowX: 0, shadowY: 0, bg: '', bgPad: 0.25, bgR: 0.15, align: 'center',
  spacing: 0, lh: 1.05, upper: false, italic: false, hl: '#ffd23f', hlMode: 'none',
}
export const DEF_SHAPE: ShapeStyle = { type: 'rect', fill: '#ff4a1c', stroke: '#ffffff', strokeW: 0, radius: 0.1, w: 0.4, h: 0.4 }

export function newClip(kind: Kind, track: string, start: number, dur: number, o: Partial<Clip> = {}): Clip {
  return {
    id: uid(), track, kind, name: '', start, dur, in: 0, speed: 1, fit: 'cover',
    p: {}, kf: {}, fx: [], blend: 'normal', fadeIn: 0, fadeOut: 0,
    ...(kind === 'text' ? { text: { ...DEF_TEXT } } : {}),
    ...(kind === 'shape' ? { shape: { ...DEF_SHAPE } } : {}),
    ...o,
  }
}

export function newProject(w = 1080, h = 1920, fps = 30, name = 'Neues Video'): Project {
  return {
    id: uid(), name, w, h, fps, bg: '#000000', v: 1,
    tracks: [
      { id: 'v1', kind: 'video', name: 'Hauptspur', main: true },
      { id: 'v2', kind: 'video', name: 'Ebene 2' },
      { id: 'a1', kind: 'audio', name: 'Ton 1' },
    ],
    clips: [], media: [], markers: [], created: Date.now(), updated: Date.now(),
  }
}

export const end = (c: Clip) => c.start + c.dur
export const duration = (p: Project) => p.clips.reduce((m, c) => Math.max(m, end(c)), 0)
export const trackClips = (p: Project, id: string) => p.clips.filter(c => c.track === id).sort((a, b) => a.start - b.start)
export const isTimed = (c: Clip) => c.kind === 'video' || c.kind === 'audio'
export const isVisual = (c: Clip) => c.kind !== 'audio'
export const mediaOf = (p: Project, c: Clip) => (c.media ? p.media.find(m => m.id === c.media) : undefined)

// ---------- keyframes ----------
export function kfAt(k: KF[], t: number): number {
  if (t <= k[0].t) return k[0].v
  const l = k[k.length - 1]
  if (t >= l.t) return l.v
  let i = 0
  while (k[i + 1].t < t) i++
  const a = k[i], b = k[i + 1]
  const d = b.t - a.t
  return d < 1e-9 ? b.v : lerp(a.v, b.v, ease(a.e ?? 'smooth', (t - a.t) / d))
}
export function val(c: Clip, key: string, t: number): number {
  const k = c.kf[key]
  if (k && k.length) return kfAt(k, t)
  return base(c, key)
}
/** Static value of a property; "fx:<id>:<param>" and "gen:<param>" address nested ones. */
export function base(c: Clip, key: string): number {
  if (key.startsWith('fx:')) {
    const [, id, k] = key.split(':')
    return c.fx.find(f => f.id === id)?.p[k] ?? 0
  }
  if (key.startsWith('gen:')) return c.gen?.p[key.slice(4)] ?? 0
  return c.p[key] ?? DEF_P[key] ?? 0
}
export function setBase(c: Clip, key: string, v: number) {
  if (key.startsWith('fx:')) {
    const [, id, k] = key.split(':')
    const f = c.fx.find(f => f.id === id)
    if (f) f.p[k] = v
  } else if (key.startsWith('gen:')) {
    if (c.gen) c.gen.p[key.slice(4)] = v
  } else c.p[key] = v
}
/** Write a value: into the keyframe at t when the property is animated, else as the static value. */
export function setVal(c: Clip, key: string, t: number, v: number) {
  if (c.kf[key]?.length) putKf(c, key, t, v)
  else setBase(c, key, v)
}
export function putKf(c: Clip, key: string, t: number, v: number, e?: Ease) {
  const k = (c.kf[key] ??= [])
  const hit = k.find(q => Math.abs(q.t - t) < 0.02)
  if (hit) {
    hit.v = v
    if (e) hit.e = e
  } else {
    k.push({ t, v, e: e ?? k[0]?.e ?? 'smooth' })
    k.sort((a, b) => a.t - b.t)
  }
}
export function dropKf(c: Clip, key: string, t: number) {
  const k = c.kf[key]
  if (!k) return
  const i = k.findIndex(q => Math.abs(q.t - t) < 0.02)
  if (i < 0) return
  if (k.length === 1) {
    setBase(c, key, k[0].v)
    delete c.kf[key]
  } else k.splice(i, 1)
}

// ---------- time mapping (speed, speed curves, reverse) ----------
/** Integral of the piecewise linear speed curve from 0 to u. */
export function curveInt(curve: [number, number][], u: number): number {
  let s = 0
  for (let i = 0; i < curve.length - 1; i++) {
    const [u0, v0] = curve[i], [u1, v1] = curve[i + 1]
    if (u <= u0) break
    const x = Math.min(u, u1), d = u1 - u0
    if (d < 1e-9) continue
    const vx = v0 + ((v1 - v0) * (x - u0)) / d
    s += ((v0 + vx) / 2) * (x - u0)
  }
  return s
}
export const curveAt = (curve: [number, number][], u: number) => {
  for (let i = 0; i < curve.length - 1; i++) {
    const [u0, v0] = curve[i], [u1, v1] = curve[i + 1]
    if (u <= u1) return u1 - u0 < 1e-9 ? v1 : v0 + ((v1 - v0) * Math.max(0, u - u0)) / (u1 - u0)
  }
  return curve[curve.length - 1][1]
}
/** Seconds of source material the clip uses. */
export const srcSpan = (c: Clip) => c.dur * c.speed * (c.curve ? curveInt(c.curve, 1) : 1)
/** Source time for a clip-local time (may lie outside the clip during transitions). */
export function srcTime(c: Clip, t: number): number {
  let s: number
  if (c.curve && t > 0 && t < c.dur) s = c.dur * c.speed * curveInt(c.curve, t / c.dur)
  else if (c.curve && t >= c.dur) s = srcSpan(c) + (t - c.dur) * c.speed * c.curve[c.curve.length - 1][1]
  else if (c.curve) s = t * c.speed * c.curve[0][1]
  else s = t * c.speed
  return c.reverse ? c.in + srcSpan(c) - s : c.in + s
}
export const speedAt = (c: Clip, t: number) => c.speed * (c.curve ? curveAt(c.curve, Math.min(1, Math.max(0, t / c.dur))) : 1)

function sliceCurve(cu: [number, number][], a: number, b: number): [number, number][] {
  const out: [number, number][] = [[0, curveAt(cu, a)]]
  for (const [u, v] of cu) if (u > a + 1e-6 && u < b - 1e-6) out.push([(u - a) / (b - a), v])
  out.push([1, curveAt(cu, b)])
  return out
}
/** Keep only the clip-local range a..b of a clip (used by split and trim). Extends when outside. */
export function sliceClip(c: Clip, a: number, b: number) {
  const nd = b - a
  if (isTimed(c)) {
    const s0 = srcTime(c, a), s1 = srcTime(c, b)
    c.in = Math.max(0, Math.min(s0, s1))
    if (c.curve) {
      if (a >= -EPS && b <= c.dur + EPS) c.curve = sliceCurve(c.curve, Math.max(0, a / c.dur), Math.min(1, b / c.dur))
      else {
        const want = Math.abs(s1 - s0)
        const now = nd * c.speed * curveInt(c.curve, 1)
        if (now > 1e-6) c.curve = c.curve.map(([u, v]) => [u, (v * want) / now])
      }
    }
  }
  for (const k in c.kf) {
    const list = c.kf[k]
    const va = kfAt(list, a), vb = kfAt(list, b)
    const inside = list.filter(q => q.t > a + 1e-3 && q.t < b - 1e-3).map(q => ({ ...q, t: q.t - a }))
    const cutL = list.some(q => q.t < a - 1e-3), cutR = list.some(q => q.t > b + 1e-3)
    const before = [...list].reverse().find(q => q.t <= a + 1e-3)
    const res: KF[] = []
    if (cutL || Math.abs((before?.t ?? -9) - a) <= 1e-3) res.push({ t: 0, v: va, e: before?.e })
    res.push(...inside)
    const at = list.find(q => Math.abs(q.t - b) <= 1e-3)
    if (cutR || at) res.push({ t: nd, v: vb, e: at?.e })
    if (res.length) c.kf[k] = res
    else {
      setBase(c, k, va)
      delete c.kf[k]
    }
  }
  c.start += a
  c.dur = nd
}
/** How far a clip can grow to the left/right before the source material ends. */
export function room(p: Project, c: Clip): { l: number; r: number } {
  if (!isTimed(c) || c.speed === 0) return { l: Infinity, r: Infinity }
  const m = mediaOf(p, c)
  const len = m?.dur ?? Infinity
  const before = Math.max(0, c.in), after = Math.max(0, len - c.in - srcSpan(c))
  const s0 = Math.max(0.01, speedAt(c, 0)), s1 = Math.max(0.01, speedAt(c, c.dur))
  return c.reverse ? { l: after / s0, r: before / s1 } : { l: before / s0, r: after / s1 }
}

/** Beats of the project in timeline seconds, from beat-analysed audio clips. */
export function projectBeats(p: Project): number[] {
  const out: number[] = []
  for (const c of p.clips) {
    const m = mediaOf(p, c)
    if (!m?.beats || c.mute || !(c.kind === 'audio')) continue
    const span = srcSpan(c)
    for (const b of m.beats) {
      const s = b - c.in
      if (s < -EPS || s > span) continue
      const t = c.curve || c.reverse ? NaN : s / c.speed
      if (!isNaN(t)) out.push(c.start + t)
    }
  }
  return out.sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 0.08)
}
