import { useEffect, useRef, useState } from 'preact/hooks'
import { duration, end, isVisual, setVal, val, type Clip } from '../core/model'
import { player } from '../core/player'
import { store, useStore } from '../core/store'
import { importFiles } from '../core/session'

/** Preview canvas with handles to move, scale and rotate layers directly in the picture. */
export function Stage() {
  useStore()
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), ov = useRef<HTMLCanvasElement>(null)
  const [size, set] = useState({ w: 300, h: 300 })
  const [err, setErr] = useState('')
  const p = store.project
  useEffect(() => {
    player.attach(cv.current!)
    setErr(player.error)
    const c = cv.current!, lost = () => setErr('Die Grafikkarte macht kurz Pause …'), back = () => { setErr(''); player.dirty = true }
    c.addEventListener('webglcontextlost', lost); c.addEventListener('webglcontextrestored', back)
    return () => { c.removeEventListener('webglcontextlost', lost); c.removeEventListener('webglcontextrestored', back); player.detach() }
  }, [])
  useEffect(() => {
    const el = box.current!, f = () => { const r = el.getBoundingClientRect(), s = getComputedStyle(el), W = r.width - parseFloat(s.paddingLeft) * 2, H = r.height - parseFloat(s.paddingTop) * 2, k = Math.min(W / p.w, H / p.h); set({ w: Math.max(40, Math.floor(p.w * k)), h: Math.max(40, Math.floor(p.h * k)) }) }
    const ro = new ResizeObserver(f)
    ro.observe(el); f()
    return () => ro.disconnect()
  }, [p.w, p.h])
  useEffect(() => {
    let raf = 0
    const run = () => { raf = requestAnimationFrame(run); overlay(ov.current!, size) }
    run()
    return () => cancelAnimationFrame(raf)
  }, [size])
  useEffect(() => gestures(ov.current!), [])
  return <div class="stage" ref={box} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer?.files.length) void importFiles([...e.dataTransfer.files]) }}>
    <div class="frame" style={{ width: size.w + 'px', height: size.h + 'px' }}><canvas ref={cv} class="view" /><canvas ref={ov} class="over" aria-label="Vorschau. Elemente lassen sich ziehen." />{err && <p class="stage-err">{err}</p>}</div>
  </div>
}
const guide = { x: false, y: false, active: false, hover: '' }
const local = (c: Clip) => Math.min(c.dur - 1e-3, Math.max(0, store.time - c.start))
const visible = (c: Clip) => isVisual(c) && c.kind !== 'adjust' && store.time >= c.start - 1e-6 && (store.time < end(c) || (store.time >= duration(store.project) - 1e-6 && Math.abs(end(c) - duration(store.project)) < 1e-3)) && !store.track(c.track)?.hide
interface Box { cx: number; cy: number; w: number; h: number; rot: number }
/** Outline of a clip in fractions of the overlay size, in pixels of width w. */
function boxOf(c: Clip, W: number, H: number): Box | null {
  const e = player.engine
  if (!e || !visible(c)) return null
  const b = e.place(c, local(c))
  if (!b) return null
  return { cx: b.cx * W, cy: b.cy * H, w: b.w * W, h: b.h * H, rot: (b.rot * Math.PI) / 180 }
}
let painted = false
function overlay(cv: HTMLCanvasElement, s: { w: number; h: number }) {
  if (!cv) return
  const d = Math.min(3, devicePixelRatio)
  if (cv.width !== Math.round(s.w * d) || cv.height !== Math.round(s.h * d)) { cv.width = Math.round(s.w * d); cv.height = Math.round(s.h * d) }
  const g = cv.getContext('2d')!
  // Some browsers do not show a frame that only clears, so reset the canvas once when it becomes empty.
  const busy = !player.audio.running && (guide.active || !!store.sel || !!guide.hover)
  if (!busy) { if (painted) { painted = false; cv.width = cv.width } return }
  if (painted && store.sel && !visible(store.sel) && !guide.hover) { painted = false; cv.width = cv.width; return }
  painted = true
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.setTransform(d, 0, 0, d, 0, 0)
  if (guide.active) { g.fillStyle = '#ffc83d'; if (guide.x) g.fillRect(s.w / 2 - 0.5, 0, 1, s.h); if (guide.y) g.fillRect(0, s.h / 2 - 0.5, s.w, 1) }
  const c = store.sel, hov = guide.hover && guide.hover !== c?.id ? store.clip(guide.hover) : undefined
  if (hov) { const b = boxOf(hov, s.w, s.h); if (b) { g.save(); g.translate(b.cx, b.cy); g.rotate(b.rot); g.strokeStyle = 'rgba(246,241,234,.6)'; g.lineWidth = 1.5; g.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h); g.restore() } }
  if (!c) return
  const b = boxOf(c, s.w, s.h)
  if (!b) return
  g.save(); g.translate(b.cx, b.cy); g.rotate(b.rot)
  g.strokeStyle = 'rgba(20,18,19,.5)'; g.lineWidth = 3.5; g.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h); g.strokeStyle = '#f6f1ea'; g.lineWidth = 1.5; g.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h)
  if (!store.locked(c)) {
    g.fillStyle = '#f6f1ea'; g.strokeStyle = '#141213'; g.lineWidth = 1
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.arc((x * b.w) / 2, (y * b.h) / 2, 5.5, 0, 7); g.fill(); g.stroke() }
    const ry = rotY(b, s.h)
    g.fillStyle = '#ff4a1c'; g.beginPath(); g.arc(0, ry, 6.5, 0, 7); g.fill()
  }
  if (c.mask) { const m = c.mask; g.strokeStyle = '#ffc83d'; g.setLineDash([5, 4]); g.lineWidth = 1.5; if (m.type !== 'linear') g.strokeRect((m.x - m.w / 2) * b.w, (m.y - m.h / 2) * b.h, m.w * b.w, m.h * b.h) }
  g.restore()
}
/** The rotation handle sits below the layer, or inside when there is no space. */
const rotY = (b: Box, H: number) => (b.cy + b.h / 2 + 30 > H ? b.h / 2 - 26 : b.h / 2 + 22)

function gestures(cv: HTMLCanvasElement) {
  const pts = new Map<number, { x: number; y: number }>()
  let act: null | { kind: 'move' | 'scale' | 'rot' | 'pinch'; id: string; q: { x: number; y: number }; o: Record<string, number>; b: Box; d?: number; a?: number; on: boolean; tap: boolean } = null
  const at = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const dim = () => ({ w: cv.clientWidth, h: cv.clientHeight })
  const inside = (b: Box, q: { x: number; y: number }, m = 0) => { const dx = q.x - b.cx, dy = q.y - b.cy, c = Math.cos(-b.rot), s = Math.sin(-b.rot), x = dx * c - dy * s, y = dx * s + dy * c; return { x, y, in: Math.abs(x) <= b.w / 2 + m && Math.abs(y) <= b.h / 2 + m } }
  const vals = (c: Clip) => Object.fromEntries(['x', 'y', 'scale', 'rot'].map(k => [k, val(c, k, local(c))]))
  const pick = (q: { x: number; y: number }) => { const { w, h } = dim(), order = store.project.tracks.map(t => t.id); return store.project.clips.filter(c => visible(c) && !store.locked(c)).sort((a, b) => order.indexOf(b.track) - order.indexOf(a.track)).find(c => { const b = boxOf(c, w, h); if (!b) return false; if (c.kind === 'gen') return store.track(c.track)?.main && inside(b, q).in; return inside(b, q, 4).in }) }
  const down = (e: PointerEvent) => {
    if (e.button) return
    const q = at(e), { w, h } = dim(), r = e.pointerType === 'mouse' ? 10 : 22
    pts.set(e.pointerId, q)
    cv.setPointerCapture(e.pointerId)
    player.pause()
    if (pts.size === 2) {
      const c = store.sel, b = c && boxOf(c, w, h)
      if (act?.on) store.endDrag()
      if (!c || !b || store.locked(c)) { act = null; return }
      const [p1, p2] = [...pts.values()]
      act = { kind: 'pinch', id: c.id, q: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, o: vals(c), b, d: Math.max(10, Math.hypot(p1.x - p2.x, p1.y - p2.y)), a: Math.atan2(p2.y - p1.y, p2.x - p1.x), on: true, tap: false }
      store.beginDrag()
      return
    }
    if (pts.size > 2) return
    const sel = store.sel, sb = sel && !store.locked(sel) ? boxOf(sel, w, h) : null
    if (sel && sb) {
      const l = inside(sb, q)
      if (Math.hypot(l.x, l.y - rotY(sb, h)) < r) { act = { kind: 'rot', id: sel.id, q, o: vals(sel), b: sb, a: Math.atan2(q.y - sb.cy, q.x - sb.cx), on: false, tap: false }; return }
      if ([[-1, -1], [1, -1], [-1, 1], [1, 1]].some(([x, y]) => Math.hypot(l.x - (x * sb.w) / 2, l.y - (y * sb.h) / 2) < r)) { act = { kind: 'scale', id: sel.id, q, o: vals(sel), b: sb, d: Math.max(6, Math.hypot(q.x - sb.cx, q.y - sb.cy)), on: false, tap: false }; return }
      if (l.in && sel.kind !== 'gen') { act = { kind: 'move', id: sel.id, q, o: vals(sel), b: sb, on: false, tap: true }; return }
    }
    const c = pick(q)
    if (!c) { store.select([]); act = null; return }
    store.select([c.id])
    act = { kind: 'move', id: c.id, q, o: vals(c), b: boxOf(c, w, h)!, on: false, tap: false }
  }
  const apply = (o: Record<string, number>) => store.edit(() => { const c = store.clip(act!.id); if (c) for (const k in o) setVal(c, k, local(c), o[k]) })
  const move = (e: PointerEvent) => {
    const q = at(e)
    if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse') { guide.hover = pick(q)?.id ?? ''; cv.style.cursor = guide.hover ? 'move' : 'default' } return }
    pts.set(e.pointerId, q)
    if (!act) return
    if (!act.on) { if (Math.hypot(q.x - act.q.x, q.y - act.q.y) < (e.pointerType === 'mouse' ? 3 : 7)) return; act.on = true; act.tap = false; store.beginDrag() }
    const { w, h } = dim(), snap = store.ui.snap && !e.altKey
    guide.active = true; guide.x = guide.y = false
    const pos = (dx: number, dy: number) => {
      let x = act!.o.x + dx / w, y = act!.o.y + dy / h
      if (snap && Math.abs(x) * w < 7) { x = 0; guide.x = true }
      if (snap && Math.abs(y) * h < 7) { y = 0; guide.y = true }
      return { x, y }
    }
    const ang = (a: number) => { let r = act!.o.rot + (a * 180) / Math.PI; const n = Math.round(r / 45) * 45; if (snap && Math.abs(r - n) < 3) r = n; return Math.round(r * 10) / 10 }
    if (act.kind === 'move') apply(pos(q.x - act.q.x, q.y - act.q.y))
    else if (act.kind === 'scale') { const k = Math.hypot(q.x - act.b.cx, q.y - act.b.cy) / act.d!; let s = Math.min(10, Math.max(0.03, act.o.scale * k)); if (snap && Math.abs(s - 1) < 0.02) s = 1; apply({ scale: s }) }
    else if (act.kind === 'rot') { let d = Math.atan2(q.y - act.b.cy, q.x - act.b.cx) - act.a!; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; apply({ rot: ang(d) }) }
    else if (pts.size === 2) {
      const [p1, p2] = [...pts.values()], d = Math.hypot(p1.x - p2.x, p1.y - p2.y)
      let a = Math.atan2(p2.y - p1.y, p2.x - p1.x) - act.a!
      if (a > Math.PI) a -= 2 * Math.PI
      if (a < -Math.PI) a += 2 * Math.PI
      apply({ ...pos((p1.x + p2.x) / 2 - act.q.x, (p1.y + p2.y) / 2 - act.q.y), scale: Math.min(10, Math.max(0.03, (act.o.scale * d) / act.d!)), rot: ang(a) })
    }
  }
  const up = (e: PointerEvent) => {
    if (!pts.delete(e.pointerId)) return
    guide.active = false
    if (!act) return
    if (act.on) { if (e.type === 'pointercancel') store.cancelDrag(); else store.endDrag() }
    else if (act.tap) { const c = store.clip(act.id); if (c?.kind === 'text') store.set({ insp: 'text', sheet: store.ui.mobile ? 'i:text' : store.ui.sheet }) }
    act = null
  }
  const wheel = (e: WheelEvent) => {
    const c = store.sel
    if (!c || !visible(c) || store.locked(c) || !(e.ctrlKey || e.altKey)) return
    e.preventDefault()
    store.edit(() => setVal(c, 'scale', local(c), Math.min(10, Math.max(0.03, val(c, 'scale', local(c)) * Math.exp(-e.deltaY * 0.002)))), 'wheel' + c.id)
  }
  const out = () => { guide.hover = '' }
  cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', out); cv.addEventListener('wheel', wheel, { passive: false })
  return () => { cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); cv.removeEventListener('pointerleave', out); cv.removeEventListener('wheel', wheel) }
}
