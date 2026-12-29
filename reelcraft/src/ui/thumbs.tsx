// Live previews: one shared engine draws all preset tiles, a few per frame, so even old phones stay smooth.
import { useEffect, useRef } from 'preact/hooks'
import { Engine, type Frame, type Provider } from '../gl/engine'
import { assets, load } from '../core/media'
import { duration, newClip, newProject, type Clip, type Project } from '../core/model'
import { player } from '../core/player'
import { store } from '../core/store'
import { applyMove, applyStyle, mkFx, mkGen } from '../lib/presets'
import { scene } from '../lib/scenes'
import { textClips } from '../lib/texts'
import { buildTemplate } from '../lib/templates'
import { rnd } from '../core/ease'

interface Tile { cv: HTMLCanvasElement; p: () => Project; made?: Project; from: number; len: number; t0: number; vis: boolean; hot: boolean; drawn: boolean; w: number; h: number; auto: boolean; subj: string }
const tiles = new Set<Tile>()
let engine: Engine | null = null, broken = false, raf = 0, turn = 0, cost = 6
let subject: { key: string; c: HTMLCanvasElement } = { key: 'scene4', c: null! }
const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)')
export function setSubject() {
  // Show presets on the user's own picture when there is one.
  const c = store.sel ?? store.project.clips.find(c => c.kind === 'video' || c.kind === 'image')
  const a = c?.media ? assets.get(c.media) : undefined
  const th = a ? a.thumbs.get(Math.floor(a.thumbs.size / 3)) ?? a.thumbs.get(0) : undefined
  const n = th && !c!.media!.startsWith('slot') ? { key: 'u' + c!.media, c: th } : { key: 'scene4', c: scene(4) }
  if (n.key !== subject.key || !subject.c) {
    subject = n
    for (const t of tiles) t.drawn = false
  }
}
const provider: Provider = {
  frame(c: Clip): Frame | null {
    if (c.media === 'A') { subject.c ||= scene(4); return { key: subject.key, w: subject.c.width, h: subject.c.height, rot: 0, src: () => subject.c } }
    const a = c.media?.startsWith('slot:') || c.media?.startsWith('scene:') ? +c.media.split(':').pop()! : NaN
    if (Number.isNaN(a)) return null
    const s = scene(a)
    return { key: 'S' + a, w: s.width, h: s.height, rot: 0, src: () => s }
  },
  spectrum: (_, t) => Float32Array.from({ length: 32 }, (_, i) => (0.25 + 0.6 * Math.abs(Math.sin(i * 0.7 + t * 3))) * (1 - i / 48) * (0.7 + 0.3 * rnd(Math.floor(t * 12) + i))),
}
function loop() {
  raf = requestAnimationFrame(loop)
  if (document.hidden || player.paused || broken) return
  const busy = player.audio.running
  const list = [...tiles].filter(t => t.vis)
  const need = list.filter(t => !t.drawn)
  const run = busy ? need : need.length ? need : list.filter(t => t.hot || (t.auto && !(still && still.matches)))
  if (!run.length) return
  if (!engine) try { engine = new Engine(document.createElement('canvas'), provider) } catch { broken = true; return }
  if (engine.lost) return
  const t0 = performance.now()
  const n = run.length
  for (let i = 0; i < n; i++) {
    const t = run[(turn + i) % n]
    draw(t, t0)
    if (performance.now() - t0 > (busy ? 3 : cost)) { turn = (turn + i + 1) % n; return }
  }
  turn = 0
}
function draw(t: Tile, now: number) {
  const e = engine!
  t.made ??= t.p()
  const p = t.made
  if (t.cv.width !== t.w) { t.cv.width = t.w; t.cv.height = t.h }
  e.resize(t.w, t.h)
  if (!t.t0) t.t0 = now
  const run = t.hot || (t.auto && !(still && still.matches))
  const at = run ? (((now - t.t0) / 1000) % t.len) : t.from
  try {
    e.render(p, at)
    t.cv.getContext('2d')!.drawImage(e.canvas as HTMLCanvasElement, 0, 0, t.w, t.h)
  } catch (err) { console.warn(err) }
  t.drawn = true
}
const io = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(es => {
  for (const e of es) { const t = [...tiles].find(t => t.cv === e.target); if (t) { t.vis = e.isIntersecting; if (t.vis && t.w !== e.boundingClientRect.width) t.drawn = false } }
}, { rootMargin: '80px' }) : null

export function Live({ make, len = 2, from = 0.6, auto = false, ratio = 1.25, width = 120 }: { make: () => Project; len?: number; from?: number; auto?: boolean; ratio?: number; width?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!, w = Math.round((width * Math.min(2, devicePixelRatio)) / 2) * 2
    const t: Tile = { cv, p: make, from, len, t0: 0, vis: !io, hot: false, drawn: false, w, h: Math.round((w * ratio) / 2) * 2, auto, subj: '' }
    tiles.add(t)
    io?.observe(cv)
    if (!raf) raf = requestAnimationFrame(loop)
    const box = cv.parentElement!
    const on = () => { t.hot = true; t.t0 = 0 }, off = () => { t.hot = false; t.drawn = false }
    box.addEventListener('pointerenter', on)
    box.addEventListener('pointerleave', off)
    return () => {
      tiles.delete(t)
      io?.unobserve(cv)
      box.removeEventListener('pointerenter', on)
      box.removeEventListener('pointerleave', off)
      if (!tiles.size) { cancelAnimationFrame(raf); raf = 0 }
    }
  }, [])
  return <canvas ref={ref} class="live" style={{ aspectRatio: `1 / ${ratio}` }} />
}

// ---------- preview projects ----------
const W = 480, H = 600
const one = (f: (c: Clip, p: Project) => void, dur = 2): (() => Project) => () => {
  const p = newProject(W, H)
  p.bg = '#2b2728'
  const c = newClip('image', 'v1', 0, dur, { media: 'A' })
  p.clips.push(c)
  f(c, p)
  return p
}
export const demo = {
  fx: (id: string) => one(c => { if (['neon', 'outline', 'shadow'].includes(id)) c.p = { scale: 0.6, round: 0.08 }; c.fx = [mkFx(id)] }, 60),
  style: (id: string) => one(c => applyStyle(c, id), 60),
  look: (id: string) => one(c => { c.look = { id, amt: 1 } }),
  move: (id: string) => one(c => applyMove(c, id)),
  anim: (id: string, k: 'ain' | 'aout' | 'aloop') => one(c => { c.p = { scale: 0.62, round: 0.08 }; c[k] = { id, dur: k === 'aloop' ? 1 : 0.9 } }, k === 'aloop' ? 60 : 1.8),
  tanim: (id: string, k: 'tin' | 'tout' | 'tloop') => () => { const p = newProject(480, 300); p.bg = '#2b2728'; const c = newClip('text', 'v1', 0, k === 'tloop' ? 4 : 2, { [k]: { id, dur: 1 } }); c.text!.s = 'Hallo du'; c.text!.size = 0.32; p.clips.push(c); return p },
  trans: (id: string) => () => { const p = newProject(W, H); p.clips.push(newClip('image', 'v1', 0, 1, { media: 'A' }), newClip('image', 'v1', 1, 1, { media: 'scene:2', trans: { id, dur: 1 } })); return p },
  gen: (id: string, blend?: string) => one((c, p) => { if (blend && blend !== 'normal' || ['snow', 'rain', 'confetti', 'hearts', 'smoke', 'dust', 'speed'].includes(id)) p.clips.push(newClip('gen', 'v2', 0, 60, { gen: mkGen(id), blend: blend ?? 'normal' })); else { p.clips = [newClip('gen', 'v1', 0, 60, { gen: mkGen(id) })] } }, 60),
  shape: (id: string) => () => { const p = newProject(W, W); p.bg = '#2b2728'; const c = newClip('shape', 'v1', 0, 2); Object.assign(c.shape!, { type: id, fill: '#ffc83d', stroke: '#ffc83d', strokeW: 0.02, w: 0.6, h: 0.5 }); c.kf.draw = [{ t: 0, v: 0 }, { t: 1, v: 1 }]; if (id === 'bar') c.shape!.h = 0.1; p.clips.push(c); return p },
  text: (id: string) => () => { const p = newProject(480, 480); p.bg = '#39343a'; textClips(id, 0, 3).forEach((c, i) => { const t = 'q' + i; p.tracks.push({ id: t, kind: 'video', name: '' }); c.track = t; const k = 0.5; if (Math.abs(c.p.y ?? 0) > 0.15) c.p.y = (c.p.y ?? 0) * k; p.clips.push(c) }); return p },
}
const tplCache = new Map<string, Project>()
export const templateProject = (id: string) => () => { let p = tplCache.get(id); if (!p) { p = buildTemplate(id); tplCache.set(id, p) } return p }
export const templateLen = (id: string) => duration(templateProject(id)())
export { load }
