import { useEffect, useRef, useState } from 'preact/hooks'
import { FXMAP } from '../gl/fx'
import { TRANSMAP } from '../gl/transitions'
import { GENMAP } from '../gl/gens'
import { joins } from '../core/actions'
import { assets, mediaReady, thumb } from '../core/media'
import { PEAKS } from '../core/analyse'
import { duration, end, isTimed, mediaOf, projectBeats, room, sliceClip, srcTime, trackClips, val, type Clip, type Track } from '../core/model'
import { player } from '../core/player'
import { importFiles, placeMedia } from '../core/session'
import { store, useStore } from '../core/store'
import { Icon } from './icons'
import { time } from './controls'

export const KIND_COL: Record<string, string> = { video: '#4c7dff', image: '#1fb5a8', text: '#ff5fa2', shape: '#ffc83d', gen: '#ffc83d', audio: '#35c46a', adjust: '#9a6bff' }
const RULER = 26
interface Row { t: Track; y: number; h: number }
export function rows(): Row[] {
  const p = store.project, m = store.ui.mobile
  const vis = [...p.tracks.filter(t => t.kind === 'video' && !t.main).reverse(), ...p.tracks.filter(t => t.main), ...p.tracks.filter(t => t.kind === 'audio')]
    .filter(t => !m || t.main || p.clips.some(c => c.track === t.id))
  let y = 6
  return vis.map(t => { const h = t.main ? (m ? 54 : 62) : t.kind === 'audio' ? (m ? 34 : 42) : m ? 30 : 34; const r = { t, y, h }; y += h + 5; return r })
}
const total = () => { const r = rows(); const l = r[r.length - 1]; return l ? l.y + l.h + 30 : 0 }
const label = (c: Clip) => c.text ? c.text.s.replace(/\n/g, ' ') : c.name || (c.gen ? GENMAP[c.gen.type]?.n : '') || ''
const mainThumb: { drag: null | Drag } = { drag: null }
interface Drag { id: string; x: number; y: number; dx: number; insert: number | null; snap: number | null; moved: boolean }

/** View state that must not re-render the interface. */
export const view = { scrollY: 0, w: 800, h: 240, dirty: true, snap: null as number | null, marquee: null as null | { x0: number; y0: number; x1: number; y1: number } }
const mob = () => store.ui.mobile
const left = () => (mob() ? view.w / 2 : 14)
export const tx = (t: number) => t * store.ui.zoom - scrollX() + left()
const scrollX = () => (mob() ? store.time * store.ui.zoom : store.ui.scroll)
const xt = (x: number) => (x - left() + scrollX()) / store.ui.zoom
export function setZoom(z: number, atX?: number) {
  const d = duration(store.project), lo = Math.min(20, (view.w - 60) / Math.max(1, d) * 0.6)
  z = Math.min(900, Math.max(Math.max(1.5, lo), z))
  if (!mob()) { const x = atX ?? tx(store.time), t = xt(x); store.ui.zoom = z; store.ui.scroll = Math.max(0, t * z - (x - left())) } else store.ui.zoom = z
  store.change.emit()
}
export const fitZoom = () => { const d = duration(store.project); store.ui.scroll = 0; setZoom(d ? (view.w - (mob() ? 120 : 60)) / d : 80, left()); if (!mob()) { store.ui.scroll = 0; store.change.emit() } }

export function Timeline() {
  useStore()
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), heads = useRef<HTMLDivElement>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const el = box.current!, c = cv.current!
    const ro = new ResizeObserver(() => { const r = el.getBoundingClientRect(), d = Math.min(2.5, devicePixelRatio); view.w = r.width; view.h = r.height; c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); view.dirty = true })
    ro.observe(el)
    const mark = () => { view.dirty = true }
    const follow = () => { mark(); if (!mob() && player.audio.running) { const x = tx(store.time); if (x > view.w - 60 || x < 0) store.ui.scroll = Math.max(0, store.time * store.ui.zoom - 80) } }
    const off = [store.change.on(mark), store.tick.on(follow), mediaReady.on(mark)]
    let raf = 0
    const run = () => { raf = requestAnimationFrame(run); if (view.dirty) { view.dirty = false; view.scrollY = Math.max(0, Math.min(view.scrollY, total() - (view.h - RULER))); draw(c); if (heads.current) heads.current.style.transform = `translateY(${-view.scrollY}px)` } }
    run()
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) { setZoom(store.ui.zoom * Math.exp(-e.deltaY * 0.004), e.clientX - el.getBoundingClientRect().left); return }
      const over = total() > view.h - RULER
      if (e.shiftKey || !over || Math.abs(e.deltaX) > Math.abs(e.deltaY)) scrollBy(Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY)
      else view.scrollY += e.deltaY
      view.dirty = true
    }
    el.addEventListener('wheel', wheel, { passive: false })
    const stop = (e: TouchEvent) => { if (e.cancelable) e.preventDefault() }
    el.addEventListener('touchmove', stop, { passive: false })
    const detach = pointer(el, c, setMenu)
    ;(window as any).__view = view
    return () => { ro.disconnect(); off.forEach(f => f()); cancelAnimationFrame(raf); el.removeEventListener('wheel', wheel); el.removeEventListener('touchmove', stop); detach() }
  }, [])
  const m = store.ui.mobile
  const flip = (t: Track, k: 'mute' | 'hide' | 'lock') => store.edit(() => { const x = store.track(t.id)!; x[k] = !x[k] })
  return <div class="tl">
    {!m && <div class="tl-heads"><div class="tl-corner" /><div class="tl-clip"><div ref={heads}>{rows().map(({ t, y, h }) => <div key={t.id} class={'th' + (t.main ? ' main' : '')} style={{ top: y + 'px', height: h + 'px' }}>
      <span title={t.name}>{t.name}</span>
      {t.kind === 'video' && <button class={t.hide ? 'on' : ''} onClick={() => flip(t, 'hide')} aria-label={t.hide ? 'Einblenden' : 'Ausblenden'} title={t.hide ? 'Einblenden' : 'Ausblenden'}><Icon n={t.hide ? 'eyeoff' : 'eye'} s={15} /></button>}
      <button class={t.mute ? 'on' : ''} onClick={() => flip(t, 'mute')} aria-label={t.mute ? 'Ton an' : 'Stumm'} title={t.mute ? 'Ton an' : 'Stumm'}><Icon n={t.mute ? 'mute' : 'vol'} s={15} /></button>
      <button class={t.lock ? 'on' : ''} onClick={() => flip(t, 'lock')} aria-label={t.lock ? 'Entsperren' : 'Sperren'} title={t.lock ? 'Entsperren' : 'Sperren'}><Icon n={t.lock ? 'lock' : 'unlock'} s={15} /></button>
    </div>)}</div></div></div>}
    <div class="tl-box" ref={box} onDragOver={e => { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy' }} onDrop={e => {
      e.preventDefault(); e.stopPropagation()
      const r = box.current!.getBoundingClientRect(), t = Math.max(0, xt(e.clientX - r.left)), y = e.clientY - r.top - RULER + view.scrollY
      const main = rows().find(q => q.t.main)!, where = y < main.y - 2 ? 'overlay' : 'main', id = e.dataTransfer!.getData('text/reel-media')
      if (id) { const m = store.project.media.find(m => m.id === id); if (m) placeMedia(m, where, t) } else if (e.dataTransfer!.files.length) { store.seek(t); void importFiles([...e.dataTransfer!.files], where) }
    }}>
      <canvas ref={cv} class="tl-cv" aria-label="Zeitleiste" />
      {!store.project.clips.length && <p class="tl-empty">{m ? 'Tippe auf + und füge Videos oder Fotos hinzu' : 'Zieh Videos, Fotos oder Musik hierher'}</p>}
    </div>
    {menu && <Menu {...menu} close={() => setMenu(null)} />}
  </div>
}
function scrollBy(px: number) {
  if (mob()) { player.pause(); store.seek(store.time + px / store.ui.zoom) } else { const max = Math.max(0, duration(store.project) * store.ui.zoom - view.w * 0.4); store.ui.scroll = Math.max(0, Math.min(max, store.ui.scroll + px)) }
  view.dirty = true
}
export function clipMenu(): { n: string; i: string; k?: string; f: () => void; off?: boolean }[] {
  const s = store.sels, c = s[0], v = s.length === 1 && c.kind === 'video'
  return [
    { n: 'Teilen', i: 'split', k: 'S', f: () => store.splitAt() }, { n: 'Duplizieren', i: 'dup', k: 'Strg D', f: () => store.duplicate() }, { n: 'Kopieren', i: 'copy', k: 'Strg C', f: () => store.copy() },
    { n: 'Stil einfügen', i: 'style', k: 'Strg ⇧ V', f: () => store.pasteStyle() },
    ...(v ? [{ n: 'Ton ablösen', i: 'detach', f: () => store.detachAudio(c) }, { n: 'Standbild', i: 'freeze', f: () => store.freeze() }, { n: c.reverse ? 'Vorwärts' : 'Rückwärts', i: 'reverse', f: () => store.edit(() => { c.reverse = !c.reverse }) }] : []),
    { n: 'Löschen', i: 'trash', k: 'Entf', f: () => store.remove() }, ...(store.ui.magnet ? [] : [{ n: 'Löschen und Lücke schließen', i: 'trash', f: () => store.rippleRemove() }]),
  ]
}
function Menu({ x, y, close }: { x: number; y: number; close: () => void }) {
  useEffect(() => { const k = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.menu')) close() }; addEventListener('pointerdown', k, true); addEventListener('blur', close); return () => { removeEventListener('pointerdown', k, true); removeEventListener('blur', close) } }, [])
  const items = clipMenu()
  return <div class="menu" role="menu" style={{ left: Math.min(x, innerWidth - 240) + 'px', top: Math.min(y, innerHeight - items.length * 34 - 20) + 'px' }}>{items.map(i => <button key={i.n} role="menuitem" onClick={() => { close(); i.f() }}><Icon n={i.i} s={16} /><span>{i.n}</span><kbd>{i.k}</kbd></button>)}</div>
}

// ---------- hit testing ----------
type Hit = { clip: Clip; edge: 'l' | 'r' | null; row: Row } | { join: Clip } | { row?: Row }
function hit(x: number, y: number, touch: boolean): Hit {
  const p = store.project, yy = y - RULER + view.scrollY
  const row = rows().find(r => yy >= r.y - 2 && yy <= r.y + r.h + 2)
  if (!row) return {}
  if (row.t.main) for (const j of joins(p)) if (Math.abs(tx(j.start) - x) < 11 && Math.abs(yy - row.y - row.h / 2) < 13) { const w = j.dur * store.ui.zoom; if (w > 24) return { join: j } }
  const es = touch ? 20 : 8
  const cs = trackClips(p, row.t.id)
  const sel = store.sel
  if (sel && sel.track === row.t.id) {
    const a = tx(sel.start), b = tx(end(sel)), inn = Math.min(es, (b - a) / 3)
    if (x > a - es && x < a + (touch ? inn * 0.4 : inn)) return { clip: sel, edge: 'l', row }
    if (x > b - (touch ? inn * 0.4 : inn) && x < b + es) return { clip: sel, edge: 'r', row }
  }
  for (const c of cs) {
    const a = tx(c.start), b = tx(end(c))
    if (x >= a - 1 && x <= b + 1) return { clip: c, edge: !touch && b - a > 24 ? (x < a + 6 ? 'l' : x > b - 6 ? 'r' : null) : null, row }
  }
  return { row }
}
const isBusy = { on: false }
function snapPoints(skip: string[]): number[] {
  const p = store.project, out = [0, store.time, ...p.markers.map(m => m.t), ...projectBeats(p)]
  for (const c of p.clips) if (!skip.includes(c.id)) out.push(c.start, end(c))
  return out
}
const snapTo = (ts: number[], pts: number[]) => {
  if (!store.ui.snap) return { d: 0, at: null as number | null }
  let best = 9 / store.ui.zoom, d = 0, at: number | null = null
  for (const t of ts) for (const q of pts) if (Math.abs(q - t) < best) { best = Math.abs(q - t); d = q - t; at = q }
  return { d, at }
}
const put = (c: Clip, o: Clip) => { for (const k of Object.keys(c)) delete (c as any)[k]; Object.assign(c, structuredClone(o)) }

function pointer(el: HTMLElement, cv: HTMLCanvasElement, setMenu: (m: { x: number; y: number } | null) => void) {
  const pts = new Map<number, { x: number; y: number }>()
  let pinch: { d: number; z: number } | null = null, cancel: (() => void) | null = null, fling = 0
  const at = (e: PointerEvent | MouseEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
  const down = (e: PointerEvent) => {
    if (e.button === 1) e.preventDefault()
    if (e.button > 1) return
    cancelAnimationFrame(fling)
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    const q = at(e), touch = e.pointerType !== 'mouse'
    pts.set(e.pointerId, q)
    el.setPointerCapture(e.pointerId)
    if (pts.size === 2) { cancel?.(); cancel = null; const [a, b] = [...pts.values()]; pinch = { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), z: store.ui.zoom }; return }
    if (pts.size > 2) return
    cancel = begin(e, q, touch)
  }
  let onMove: ((q: { x: number; y: number }, e: PointerEvent) => void) | null = null, onUp: ((q: { x: number; y: number }, e: PointerEvent) => void) | null = null
  const reset = () => { onMove = onUp = null; view.snap = null; view.marquee = null; mainThumb.drag = null; isBusy.on = false; view.dirty = true }
  const scrub = (x: number) => { const t = xt(x), s = snapTo([t], snapPoints([]).filter(q => q !== store.time)); player.seek(Math.max(0, t + (Math.abs(s.d) * store.ui.zoom < 5 ? s.d : 0))) }
  function begin(e: PointerEvent, q0: { x: number; y: number }, touch: boolean): () => void {
    if (e.button === 1) { let lx = q0.x, ly = q0.y; onMove = q => { scrollBy(lx - q.x); view.scrollY += ly - q.y; lx = q.x; ly = q.y; view.dirty = true }; onUp = reset; return reset }
    if (q0.y < RULER && !touch) { player.pause(); scrub(q0.x); onMove = q => scrub(q.x); onUp = reset; return reset }
    const h = q0.y < RULER ? {} : hit(q0.x, q0.y, touch)
    if ('join' in h) {
      // Dragging on a cut trims the clip next to it, a tap opens the transitions.
      const j = h.join, list = trackClips(store.project, j.track), before = list[list.indexOf(j) - 1], sel = store.sel
      onMove = q => { if (Math.abs(q.x - q0.x) < 5 || store.locked(j)) return; if (sel === before) trim(before, 'r', q0, touch); else if (sel === j || !before) trim(j, 'l', q0, touch); else trim(before, 'r', q0, touch); onMove!(q, e) }
      onUp = () => { store.set({ sel: [h.join.id], panel: 'trans', sheet: mob() ? 'trans' : '' }); reset() }
      return () => { store.cancelDrag(); reset() }
    }
    const clip = 'clip' in h ? h.clip : undefined
    if (clip && 'edge' in h && h.edge && !store.locked(clip) && (!touch || store.ui.sel.includes(clip.id))) return trim(clip, h.edge, q0, touch)
    const pan = () => {
      let lx = q0.x, ly = q0.y, moved = false, vx = 0, lt = performance.now()
      const wasPlaying = player.audio.running
      onMove = q => {
        if (!moved && Math.hypot(q.x - q0.x, q.y - q0.y) < 6) return
        if (!moved) { moved = true; if (wasPlaying) player.pause(); lx = q.x; ly = q.y; return }
        const n = performance.now(); vx = vx * 0.6 + ((lx - q.x) / Math.max(4, n - lt)) * 0.4; lt = n
        scrollBy(lx - q.x); view.scrollY += ly - q.y; lx = q.x; ly = q.y; view.dirty = true
      }
      onUp = (q) => {
        if (!moved) { if (clip) store.select(store.ui.sel.length === 1 && store.ui.sel[0] === clip.id ? [] : [clip.id]); else { store.select([]); if (q.y < RULER) player.seek(Math.max(0, xt(q.x))) } } else if (Math.abs(vx) > 0.15 && performance.now() - lt < 60) { let l = performance.now(); const go = () => { const n = performance.now(); scrollBy(vx * (n - l)); vx *= Math.exp(-(n - l) / 260); l = n; if (Math.abs(vx) > 0.02) fling = requestAnimationFrame(go) }; fling = requestAnimationFrame(go) }
        reset()
      }
    }
    if (touch) {
      pan()
      if (clip && !store.locked(clip)) {
        // Hold a clip to lift it.
        const timer = setTimeout(() => { navigator.vibrate?.(12); if (!store.ui.sel.includes(clip.id)) store.select([clip.id]); cancel = move(clip, q0, true) }, 280)
        const pm = onMove!, pu = onUp!
        onMove = (q, e) => { if (Math.hypot(q.x - q0.x, q.y - q0.y) > 6) clearTimeout(timer); pm(q, e) }
        onUp = (q, e) => { clearTimeout(timer); pu(q, e) }
        return () => { clearTimeout(timer); reset() }
      }
      return reset
    }
    if (clip) {
      const multi = e.shiftKey || e.ctrlKey || e.metaKey, was = store.ui.sel.includes(clip.id)
      if (multi) { store.select(was ? store.ui.sel.filter(i => i !== clip.id) : [...store.ui.sel, clip.id]); return reset }
      if (!was) store.select([clip.id])
      if (!store.locked(clip)) { const c = move(clip, q0, false), up = onUp!; onUp = (q, e) => { if (was && Math.hypot(q.x - q0.x, q.y - q0.y) < 4) store.select([clip.id]); up(q, e) }; return c }
      return reset
    }
    // Empty area: marquee selection, a plain click moves the playhead.
    onMove = q => {
      if (Math.hypot(q.x - q0.x, q.y - q0.y) < 5 && !view.marquee) return
      const m = (view.marquee = { x0: Math.min(q0.x, q.x), x1: Math.max(q0.x, q.x), y0: Math.min(q0.y, q.y), y1: Math.max(q0.y, q.y) }), rs = rows()
      const a = xt(m.x0), b = xt(m.x1), y0 = m.y0 - RULER + view.scrollY, y1 = m.y1 - RULER + view.scrollY
      store.select(store.project.clips.filter(c => { const r = rs.find(r => r.t.id === c.track); return r && c.start < b && end(c) > a && r.y < y1 && r.y + r.h > y0 }).map(c => c.id))
    }
    onUp = q => { if (!view.marquee) { store.select([]); player.seek(Math.max(0, xt(q.x))) } reset() }
    return reset
  }
  function trim(clip: Clip, edge: 'l' | 'r', q0: { x: number; y: number }, touch: boolean) {
    const o = structuredClone(clip), id = clip.id, z = store.ui.zoom, r = room(store.project, o), pts = snapPoints([id]), s0 = store.time
    const mag = store.ui.magnet && store.track(o.track)?.main
    const sib = trackClips(store.project, o.track).filter(c => c.id !== id)
    const lo = mag ? -Infinity : Math.max(0, ...sib.filter(c => c.start < o.start).map(end)), hi = mag ? Infinity : Math.min(Infinity, ...sib.filter(c => c.start > o.start).map(c => c.start))
    const min = 2 / store.project.fps
    store.select([id]); store.beginDrag(); isBusy.on = true
    if (player.audio.running) player.pause()
    const grab = touch ? 0 : q0.x - tx(edge === 'l' ? o.start : end(o))
    let last = q0.x
    const step = (q: { x: number }) => {
      last = q.x
      const c = store.clip(id)
      if (!c) return
      let d = (q.x - grab - q0.x + (touch ? 0 : grab)) / z
      const s = snapTo([(edge === 'l' ? o.start : end(o)) + d], pts)
      d += s.d
      let a = 0, b = o.dur
      if (edge === 'l') a = Math.min(o.dur - min, Math.max(d, -r.l, lo - o.start, mag ? -Infinity : -o.start))
      else b = Math.max(min, Math.min(o.dur + d, o.dur + r.r, hi - o.start))
      view.snap = s.at !== null && Math.abs((edge === 'l' ? o.start + a : o.start + b) - s.at) < 1e-3 ? s.at : null
      store.edit(() => store.magnetic(() => { const st = c.start; put(c, o); c.start = mag ? st : o.start; sliceClip(c, a, b); if (mag) c.start = st }))
      // Show the frame at the cut while trimming.
      const n = store.clip(id)!
      const t = edge === 'l' ? n.start + 0.001 : end(n) - 0.5 / store.project.fps
      if (!mob()) store.seek(t); else { player.dirty = true }
    }
    onMove = step
    onUp = () => { store.resolveOverlaps(); store.endDrag(); if (!mob()) store.seek(Math.min(s0, duration(store.project))); void last; reset() }
    return () => { store.cancelDrag(); reset() }
  }
  function move(clip: Clip, q0: { x: number; y: number }, touch: boolean) {
    const ids = store.ui.sel.includes(clip.id) ? store.sels.filter(c => !store.locked(c)).map(c => c.id) : [clip.id]
    const orig = new Map(ids.map(i => { const c = store.clip(i)!; return [i, { start: c.start, track: c.track }] }))
    const z = store.ui.zoom, pts = snapPoints(ids), lead = { ...orig.get(clip.id)!, dur: clip.dur }
    let started = false, lx = q0.x, edgeRaf = 0, auto = 0, base = scrollX()
    const mode = () => store.ui.magnet && ids.length === 1
    const tick = () => { edgeRaf = requestAnimationFrame(tick); if (auto && !mob()) { store.ui.scroll = Math.max(0, store.ui.scroll + auto); step({ x: lx, y: ly }) } }
    let ly = q0.y
    const step = (q: { x: number; y: number }) => {
      lx = q.x; ly = q.y
      if (!started) { if (Math.hypot(q.x - q0.x, q.y - q0.y) < 4) return; started = true; isBusy.on = true; store.beginDrag(); if (player.audio.running) player.pause(); base = mob() ? base : scrollX(); edgeRaf = requestAnimationFrame(tick) }
      auto = q.x > view.w - 36 ? 9 : q.x < 26 ? -9 : 0
      let d = (q.x - q0.x + (mob() ? 0 : scrollX() - base)) / z
      const rs = rows(), yy = q.y - RULER + view.scrollY, src = rs.findIndex(r => r.t.id === lead.track)
      const kind = clip.kind === 'audio' ? 'audio' : 'video'
      let row = rs.find(r => yy >= r.y - 2 && yy < r.y + r.h + 3 && r.t.kind === kind && !r.t.lock)
      const above = kind === 'video' && yy < 2, below = kind === 'audio' && yy > rs[rs.length - 1].y + rs[rs.length - 1].h
      row ??= rs[src]
      const toMain = mode() && row.t.main && !above
      const s = toMain ? { d: 0, at: null } : snapTo(ids.length > 1 ? [...orig.values()].map(o => o.start + d) : [lead.start + d, lead.start + lead.dur + d], pts)
      d += s.d
      const minS = Math.min(...[...orig.values()].map(o => o.start))
      d = Math.max(-minS, d)
      view.snap = s.at
      const dg: Drag = { id: clip.id, x: q.x, y: q.y, dx: q.x - q0.x + (mob() ? 0 : scrollX() - base), insert: null, snap: s.at, moved: true }
      if (toMain) {
        const t = lead.start + d + lead.dur / 2, others = trackClips(store.project, store.main.id).filter(c => c.id !== clip.id)
        // Work in the packed order the others would have without this clip.
        let acc = 0, i = 0, pos = 0
        for (const c of others) { if ((others[i] && acc + c.dur / 2) < t - (lead.track === store.main.id ? 0 : 0)) { i++; pos = acc + c.dur } acc += c.dur }
        dg.insert = i
        void pos
      }
      mainThumb.drag = dg
      ;(mainThumb as any).plan = { d, row, above, below, toMain }
      if (!toMain && ids.length > 1) store.edit(() => { for (const [i, o] of orig) store.clip(i)!.start = o.start + d })
      view.dirty = true
    }
    onMove = step
    const finish = () => { cancelAnimationFrame(edgeRaf); delete (mainThumb as any).plan; reset() }
    onUp = () => {
      const plan = (mainThumb as any).plan as { d: number; row: Row; above: boolean; below: boolean; toMain: boolean } | undefined, dg = mainThumb.drag
      if (!started || !plan) { finish(); return }
      store.edit(p => {
        if (plan.toMain) {
          const c = store.clip(clip.id)!
          store.magnetic(() => {
            const others = trackClips(p, store.main.id).filter(x => x !== c)
            c.track = store.main.id
            others.splice(dg?.insert ?? others.length, 0, c)
            let t = 0
            for (const x of others) { x.start = t; t += x.dur }
          })
        } else if (ids.length === 1) {
          const c = store.clip(clip.id)!
          const go = () => {
            const st = Math.max(0, lead.start + plan.d)
            let tr = plan.above || plan.below ? store.addTrack(c.kind === 'audio' ? 'audio' : 'video').id : plan.row.t.id
            if (!store.free(tr, st, c.dur, [c.id])) tr = store.roomTrack(c.kind === 'audio' ? 'audio' : 'video', st, c.dur, [c.id], store.track(tr)?.main ? undefined : tr)
            c.track = tr
            c.start = st
            if (store.ui.magnet && store.track(tr)?.main) store.pack()
          }
          if (store.track(lead.track)?.main && store.ui.magnet) store.magnetic(go)
          else go()
          c.start = store.track(c.track)?.main ? c.start : Math.max(0, lead.start + plan.d)
        } else { if (store.ui.magnet) store.magnetic(() => {}); }
        store.resolveOverlaps()
        store.tidy()
      })
      store.endDrag()
      finish()
    }
    void touch
    return () => { if (started) store.cancelDrag(); finish() }
  }
  const mv = (e: PointerEvent) => {
    const q = at(e)
    if (!pts.has(e.pointerId)) { if (e.pointerType === 'mouse') { const h = q.y < RULER ? {} : hit(q.x, q.y, false); el.style.cursor = 'join' in h ? 'pointer' : 'clip' in h && h.edge ? 'ew-resize' : q.y < RULER ? 'col-resize' : 'clip' in h ? 'grab' : 'default' } return }
    pts.set(e.pointerId, q)
    if (pinch && pts.size >= 2) { const [a, b] = [...pts.values()]; setZoom((pinch.z * Math.max(20, Math.hypot(a.x - b.x, a.y - b.y))) / pinch.d, (a.x + b.x) / 2); return }
    onMove?.(q, e)
  }
  const up = (e: PointerEvent) => {
    if (!pts.delete(e.pointerId)) return
    if (pinch) { if (!pts.size) pinch = null; return }
    if (e.type === 'pointercancel') cancel?.(); else onUp?.(at(e), e)
    cancel = null
    reset()
  }
  const ctx = (e: MouseEvent) => { e.preventDefault(); if (mob()) return; const q = at(e), h = hit(q.x, q.y, false); if ('clip' in h) { if (!store.ui.sel.includes(h.clip.id)) store.select([h.clip.id]); setMenu({ x: e.clientX, y: e.clientY }) } }
  const dbl = (e: MouseEvent) => { const q = at(e), h = hit(q.x, q.y, false); if ('clip' in h && h.clip.kind === 'text') store.set({ insp: 'text' }) }
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && isBusy.on) { cancel?.(); cancel = null } }
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', ctx); el.addEventListener('dblclick', dbl); addEventListener('keydown', esc)
  void cv
  return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('contextmenu', ctx); el.removeEventListener('dblclick', dbl); removeEventListener('keydown', esc) }
}

// ---------- drawing ----------
function draw(cv: HTMLCanvasElement) {
  const g = cv.getContext('2d')!, k = cv.width / Math.max(1, view.w), W = view.w, H = view.h, p = store.project, z = store.ui.zoom
  g.setTransform(k, 0, 0, k, 0, 0)
  g.clearRect(0, 0, W, H)
  const F = '"Instrument Sans", system-ui, sans-serif'
  g.save()
  g.beginPath(); g.rect(0, RULER, W, H - RULER); g.clip()
  const rs = rows(), y0 = RULER - view.scrollY
  // Beats behind the clips.
  const beats = projectBeats(p)
  if (beats.length && z > 14) { g.fillStyle = 'rgba(255,200,61,.13)'; const every = z < 34 ? 4 : 1; for (let i = 0; i < beats.length; i += every) { const x = tx(beats[i]); if (x > -2 && x < W + 2) g.fillRect(x - 0.5, RULER, 1, H) } }
  for (const r of rs) { g.fillStyle = r.t.main ? 'rgba(255,245,235,.055)' : 'rgba(255,245,235,.025)'; g.beginPath(); g.roundRect(tx(0) - 2, y0 + r.y, Math.max(W * 3, 10), r.h, 7); g.fill() }
  const dg = mainThumb.drag, plan = (mainThumb as any).plan as { d: number; row: Row; above: boolean; below: boolean; toMain: boolean } | undefined
  const lifted = dg && plan && store.ui.sel.length <= 1 ? dg.id : ''
  for (const r of rs) for (const c of trackClips(p, r.t.id)) { if (c.id === lifted) continue; const x = tx(c.start), w = c.dur * z; if (x < W + 4 && x + w > -4) clipBox(g, c, x, y0 + r.y, w, r.h, W, r.t, F) }
  // Joins on the main track.
  const main = rs.find(r => r.t.main)!
  for (const j of joins(p)) {
    const x = tx(j.start)
    if (x < -20 || x > W + 20 || j.dur * z < 24 || lifted) continue
    const cy = y0 + main.y + main.h / 2, on = !!j.trans
    g.fillStyle = on ? '#f6f1ea' : '#282425'; g.strokeStyle = on ? '#141213' : 'rgba(246,241,234,.5)'; g.lineWidth = 1.4
    g.beginPath(); g.roundRect(x - 9, cy - 9, 18, 18, 5); g.fill(); g.stroke()
    g.strokeStyle = g.fillStyle = on ? '#141213' : '#f6f1ea'
    if (on) { g.beginPath(); g.moveTo(x - 5, cy - 4); g.lineTo(x, cy); g.lineTo(x - 5, cy + 4); g.closePath(); g.moveTo(x + 5, cy - 4); g.lineTo(x, cy); g.lineTo(x + 5, cy + 4); g.closePath(); g.fill() } else { g.beginPath(); g.moveTo(x - 4, cy); g.lineTo(x + 4, cy); g.moveTo(x, cy - 4); g.lineTo(x, cy + 4); g.stroke() }
  }
  if (lifted && plan && dg) {
    const c = store.clip(lifted)
    if (c) {
      const r = plan.above ? { ...rs[0], y: rs[0].y - 38, h: 30, t: rs[0].t } : plan.below ? { ...rs[rs.length - 1], y: rs[rs.length - 1].y + rs[rs.length - 1].h + 5 } : plan.row
      if (plan.toMain && dg.insert !== null) {
        const others = trackClips(p, store.main.id).filter(q => q.id !== lifted)
        const ix = dg.insert < others.length ? tx(others[dg.insert].start) : others.length ? tx(end(others[others.length - 1])) : tx(0)
        g.fillStyle = '#ff4a1c'; g.beginPath(); g.roundRect(ix - 2, y0 + main.y - 4, 4, main.h + 8, 2); g.fill()
      }
      const o = tx(plan.toMain ? c.start : 0) + (plan.toMain ? dg.dx : (c.start + plan.d) * z)
      g.globalAlpha = 0.88
      g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 18; g.shadowOffsetY = 6
      g.fillStyle = '#000'; g.beginPath(); g.roundRect(o, y0 + r.y - 3, Math.max(4, c.dur * z), r.h, 7); g.fill()
      g.shadowColor = 'transparent'
      clipBox(g, c, o, y0 + r.y - 3, c.dur * z, r.h, W, r.t, F)
      g.globalAlpha = 1
    }
  }
  g.restore()
  // Ruler
  g.fillStyle = '#1d1a1b'; g.fillRect(0, 0, W, RULER)
  const steps = [1 / p.fps, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600], st = steps.find(s => s * z >= 66) ?? 600, sub = st >= 1 ? 5 : 2
  g.font = `500 10.5px ${F}`; g.textBaseline = 'middle'
  const from = Math.max(0, Math.floor(xt(-60) / st) * st)
  for (let t = from; tx(t) < W + 40; t = Math.round((t + st) * 1e4) / 1e4) {
    const x = tx(t)
    g.fillStyle = 'rgba(246,241,234,.55)'
    g.fillText(st < 1 ? `${Math.floor(t / 60)}:${(t % 60).toFixed(st < 0.1 ? 2 : 1).replace('.', ',').padStart(4, '0')}` : time(t), x + 4, 11)
    g.fillStyle = 'rgba(246,241,234,.28)'; g.fillRect(x, 5, 1, 13)
    for (let i = 1; i < sub; i++) g.fillRect(x + (i * st * z) / sub, 15, 1, 4)
  }
  for (const b of beats) { const x = tx(b); if (z > 14 && x > 0 && x < W) { g.fillStyle = '#ffc83d'; g.beginPath(); g.arc(x, RULER - 4, 1.6, 0, 7); g.fill() } }
  for (const m of p.markers) { const x = tx(m.t); g.fillStyle = m.c; g.beginPath(); g.moveTo(x - 5, 3); g.lineTo(x + 5, 3); g.lineTo(x + 5, 11); g.lineTo(x, 17); g.lineTo(x - 5, 11); g.fill() }
  if (view.snap !== null) { g.fillStyle = '#ffc83d'; g.fillRect(tx(view.snap) - 0.5, RULER, 1, H) }
  const px = tx(store.time)
  g.fillStyle = '#ff4a1c'
  g.fillRect(px - 1, 6, 2, H); g.beginPath(); g.moveTo(px - 6.5, 3); g.lineTo(px + 6.5, 3); g.lineTo(px + 6.5, 11); g.lineTo(px, 18); g.lineTo(px - 6.5, 11); g.closePath(); g.fill()
  if (view.marquee) { const m = view.marquee; g.fillStyle = 'rgba(246,241,234,.1)'; g.strokeStyle = 'rgba(246,241,234,.7)'; g.lineWidth = 1; g.fillRect(m.x0, m.y0, m.x1 - m.x0, m.y1 - m.y0); g.strokeRect(m.x0, m.y0, m.x1 - m.x0, m.y1 - m.y0) }
}
function clipBox(g: CanvasRenderingContext2D, c: Clip, x: number, y: number, w: number, h: number, W: number, tr: Track, F: string) {
  const p = store.project, col = KIND_COL[c.kind], sel = store.ui.sel.includes(c.id), z = store.ui.zoom
  const bx = x + 0.75, bw = Math.max(2, w - 1.5), a = Math.max(bx, -10), b = Math.min(bx + bw, W + 10), alpha = g.globalAlpha
  g.save()
  if (tr.hide) g.globalAlpha = alpha * 0.35
  g.beginPath(); g.roundRect(bx, y, bw, h, Math.min(7, bw / 2)); g.fillStyle = col; g.fill(); g.clip()
  const m = mediaOf(p, c)
  const strip = (c.kind === 'video' || c.kind === 'image') && m
  if (strip) {
    const big = h > 45 && c.kind === 'video' && m.hasAudio, sh = big ? h - 15 : h
    const t0 = thumb(m, 0), ar = t0 ? t0.width / t0.height : m.w / Math.max(1, m.h) || 1, tw = Math.max(10, sh * ar)
    for (let i = Math.max(0, Math.floor((a - bx) / tw)); bx + i * tw < b; i++) { const im = thumb(m, srcTime(c, ((i + 0.5) * tw) / z)); if (im) g.drawImage(im, bx + i * tw, y, tw, sh); else { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(bx + i * tw, y, tw - 1, sh) } }
    if (big) { g.fillStyle = '#24346b'; g.fillRect(a, y + sh, b - a, 15); if (!c.mute) wave(g, c, bx, y + sh, 15, a, b, 'rgba(170,195,255,.95)') }
  } else if (c.kind === 'audio') { g.fillStyle = 'rgba(8,48,24,.78)'; g.fillRect(a, y, b - a, h); wave(g, c, bx, y + (h > 38 ? 14 : 3), h > 38 ? h - 16 : h - 6, a, b, '#5fe291') } else { g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(a, y + h - 4, b - a, 4) }
  // Fades
  if (isTimed(c)) { g.fillStyle = 'rgba(20,18,19,.55)'; if (c.fadeIn > 0) { g.beginPath(); g.moveTo(bx, y); g.lineTo(bx + c.fadeIn * z, y); g.lineTo(bx, y + h); g.fill() } if (c.fadeOut > 0) { g.beginPath(); g.moveTo(bx + bw, y); g.lineTo(bx + bw - c.fadeOut * z, y); g.lineTo(bx + bw, y + h); g.fill() } }
  // Name and state
  if (bw > 26) {
    const lx = Math.max(bx, 0) + 7
    let s = label(c)
    const bits: string[] = []
    if (c.slot !== undefined) s = `Platz ${c.slot + 1}`
    if (c.speed !== 1 || c.curve) bits.push(c.speed === 0 ? 'Standbild' : c.curve ? 'Kurve' : `${c.speed.toFixed(c.speed < 1 ? 2 : 1).replace('.', ',')}×`)
    if (c.reverse) bits.push('rückwärts')
    if (c.fx.length) bits.push(c.fx.length === 1 ? FXMAP[c.fx[0].type]?.n ?? '' : `${c.fx.length} Effekte`)
    if (bits.length) s += (s ? '  ·  ' : '') + bits.join('  ·  ')
    const missing = m && assets.get(m.id)?.missing
    if (missing) s = 'Datei fehlt: ' + s
    g.font = `600 11px ${F}`; g.textBaseline = 'middle'
    const ty = strip ? y + 10 : c.kind === 'audio' ? y + (h > 38 ? 8 : h / 2) : y + h / 2
    if (strip || c.kind === 'audio') { const tw = Math.min(g.measureText(s).width + 10, bx + bw - lx + 5); if (s && h > 32) { g.fillStyle = missing ? '#d0021b' : 'rgba(20,18,19,.62)'; g.beginPath(); g.roundRect(lx - 5, ty - 8, tw, 16, 5); g.fill() } g.fillStyle = '#f6f1ea' } else g.fillStyle = c.kind === 'adjust' || c.kind === 'text' ? '#1b0a14' : '#241a02'
    if (s && (h > 32 || !strip)) g.fillText(s, lx, ty)
  }
  // Keyframes
  if (Object.keys(c.kf).length) { const key = store.ui.kfKey && c.kf[store.ui.kfKey] && sel ? [store.ui.kfKey] : Object.keys(c.kf), seen = new Set<number>(); for (const q of key) for (const f of c.kf[q]) { const r = Math.round(f.t * 50); if (seen.has(r)) continue; seen.add(r); const kx = bx + f.t * z, ky = y + h - 7; if (kx < a - 6 || kx > b + 6) continue; g.fillStyle = Math.abs(store.time - c.start - f.t) < 0.02 ? '#ff4a1c' : '#fff'; g.strokeStyle = '#141213'; g.lineWidth = 1; g.beginPath(); g.moveTo(kx, ky - 4.5); g.lineTo(kx + 4.5, ky); g.lineTo(kx, ky + 4.5); g.lineTo(kx - 4.5, ky); g.closePath(); g.fill(); g.stroke() } }
  if (c.trans && TRANSMAP[c.trans.id] && !tr.main) { g.fillStyle = 'rgba(20,18,19,.4)'; g.fillRect(bx, y, c.trans.dur * z * 0.5, h) }
  g.restore()
  if (sel) {
    g.strokeStyle = '#f6f1ea'; g.lineWidth = 2; g.beginPath(); g.roundRect(bx, y + 1, bw, h - 2, Math.min(7, bw / 2)); g.stroke()
    if (store.ui.sel.length === 1 && !store.locked(c)) { const hw = store.ui.mobile ? 13 : 7; g.fillStyle = '#f6f1ea'; for (const s of [-1, 1]) { const ex = s < 0 ? bx - (store.ui.mobile ? hw - 1 : 0) : bx + bw - (store.ui.mobile ? 1 : hw); g.beginPath(); g.roundRect(ex, y, hw, h, s < 0 ? [6, 0, 0, 6] : [0, 6, 6, 0]); g.fill(); g.fillStyle = '#141213'; g.fillRect(ex + hw / 2 - 1, y + h / 2 - 6, 2, 12); g.fillStyle = '#f6f1ea' } }
  }
  void val
}
function wave(g: CanvasRenderingContext2D, c: Clip, x: number, y: number, h: number, a: number, b: number, col: string) {
  const an = c.media ? assets.get(c.media)?.an : undefined
  if (!an) return
  const z = store.ui.zoom, vol = Math.min(1.4, c.p.vol ?? 1)
  g.fillStyle = col
  for (let i = Math.floor(Math.max(a, x)); i < b; i += 2) {
    const s0 = srcTime(c, (i - x) / z) * PEAKS, s1 = srcTime(c, (i + 2 - x) / z) * PEAKS
    let m = 0
    const lo = Math.floor(Math.min(s0, s1)), hi = Math.max(lo + 1, Math.ceil(Math.max(s0, s1))), st = Math.max(1, Math.floor((hi - lo) / 12))
    for (let q = lo; q < hi; q += st) m = Math.max(m, an.peaks[q] ?? 0)
    const v = Math.max(1, Math.min(h, (m / 255) * h * vol))
    g.fillRect(i, y + (h - v) / 2, 1.4, v)
  }
}
