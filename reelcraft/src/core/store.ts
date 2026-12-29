import { useEffect, useState } from 'preact/hooks'
import {
  EPS, end, trackClips, uid, sliceClip, duration, newProject, isTimed,
  type Clip, type Project, type Track,
} from './model'

type Fn = () => void
export class Emitter {
  private s = new Set<Fn>()
  on(f: Fn) {
    this.s.add(f)
    return () => { this.s.delete(f) }
  }
  emit() { for (const f of [...this.s]) f() }
}
export function useEmitter(e: Emitter) {
  const [, set] = useState(0)
  useEffect(() => e.on(() => set(n => n + 1)), [e])
}

export interface UI {
  sel: string[]; panel: string; insp: string; sheet: string; zoom: number; scroll: number
  snap: boolean; magnet: boolean; playing: boolean; mobile: boolean; kfKey: string
  dialog: string; toast: { text: string; kind: 'ok' | 'err' | 'info'; id: number } | null; busy: string; tool: 'select' | 'cut'
}

class Store {
  project: Project = newProject()
  ui: UI = {
    sel: [], panel: 'media', insp: 'basic', sheet: '', zoom: 80, scroll: 0, snap: true, magnet: true,
    playing: false, mobile: false, kfKey: '', dialog: '', toast: null, busy: '', tool: 'select',
  }
  time = 0
  open = false
  change = new Emitter() // project or ui changed
  tick = new Emitter() // time moved
  saved = new Emitter() // project content changed: autosave, repaint
  private undoS: string[] = []
  private redoS: string[] = []
  private pending: string | null = null
  private clipboard: Clip[] = []
  get hasClipboard() { return this.clipboard.length > 0 }

  load(p: Project) {
    this.project = p
    this.undoS = []
    this.redoS = []
    this.pending = null
    this.time = 0
    this.open = true
    this.ui = { ...this.ui, sel: [], sheet: '', dialog: '', playing: false, scroll: 0, kfKey: '', tool: 'select' }
    this.change.emit()
    this.tick.emit()
    this.saved.emit()
  }
  set(u: Partial<UI>) {
    Object.assign(this.ui, u)
    this.change.emit()
  }
  toast(text: string, kind: 'ok' | 'err' | 'info' = 'info') {
    const id = Date.now() + Math.random()
    this.set({ toast: { text, kind, id } })
    setTimeout(() => { if (this.ui.toast?.id === id) this.set({ toast: null }) }, kind === 'err' ? 6000 : 2600)
  }
  seek(t: number) {
    const n = Math.max(0, Math.min(t, Math.max(duration(this.project), 0)))
    this.time = Number.isFinite(n) ? n : 0
    this.tick.emit()
  }

  // ---------- history ----------
  private lastKey = ''
  private lastAt = 0
  /** One undoable step. Fast edits with the same key (typing, colour picking) count as one step. */
  edit(fn: (p: Project) => void, key = '') {
    if (this.pending !== null) {
      fn(this.project)
      this.touch()
      return
    }
    const before = JSON.stringify(this.project)
    fn(this.project)
    const now = Date.now()
    if (!key || key !== this.lastKey || now - this.lastAt > 1200 || !this.undoS.length) this.push(before)
    this.lastKey = key
    this.lastAt = now
    this.touch()
  }
  /** Start a drag; all edits until endDrag() become one undo step. */
  beginDrag() { this.lastKey = ''; if (this.pending === null) this.pending = JSON.stringify(this.project) }
  endDrag() {
    if (this.pending === null) return
    const b = this.pending
    this.pending = null
    this.push(b)
    this.touch()
  }
  cancelDrag() {
    if (this.pending === null) return
    this.project = JSON.parse(this.pending)
    this.pending = null
    this.touch()
  }
  private push(before: string) {
    if (before === JSON.stringify(this.project)) return
    this.undoS.push(before)
    if (this.undoS.length > 120) this.undoS.shift()
    this.redoS = []
  }
  touch() {
    this.project.updated = Date.now()
    this.ui.sel = this.ui.sel.filter(id => this.project.clips.some(c => c.id === id))
    this.change.emit()
    this.saved.emit()
  }
  get undoDepth() { return this.undoS.length }
  /** Merge all steps after `n` into one. */
  squash(n: number) { if (this.undoS.length > n + 1) this.undoS.length = n + 1 }
  get canUndo() { return this.undoS.length > 0 }
  get canRedo() { return this.redoS.length > 0 }
  private restore(s: string) {
    const media = this.project.media
    this.project = JSON.parse(s)
    // Imported media and finished analyses survive undo.
    for (const m of media) {
      const i = this.project.media.findIndex(x => x.id === m.id)
      if (i < 0) this.project.media.push(m)
      else this.project.media[i] = m
    }
    this.touch()
    this.seek(this.time)
  }
  undo() {
    if (this.pending !== null) return
    this.lastKey = ''
    const s = this.undoS.pop()
    if (!s) return
    this.redoS.push(JSON.stringify(this.project))
    this.restore(s)
  }
  redo() {
    if (this.pending !== null) return
    const s = this.redoS.pop()
    if (!s) return
    this.undoS.push(JSON.stringify(this.project))
    this.restore(s)
  }

  // ---------- lookups ----------
  clip(id: string) { return this.project.clips.find(c => c.id === id) }
  get sel(): Clip | undefined { return this.ui.sel.length === 1 ? this.clip(this.ui.sel[0]) : undefined }
  get sels(): Clip[] { return this.project.clips.filter(c => this.ui.sel.includes(c.id)) }
  get main(): Track { return this.project.tracks.find(t => t.main)! }
  track(id: string) { return this.project.tracks.find(t => t.id === id) }
  select(ids: string[]) { this.set({ sel: ids, kfKey: '' }) }
  locked(c: Clip) { return !!this.track(c.track)?.lock }

  // ---------- track helpers ----------
  free(track: string, start: number, dur: number, skip: string[] = []) {
    return !this.project.clips.some(c => c.track === track && !skip.includes(c.id) && c.start < start + dur - EPS && end(c) > start + EPS)
  }
  addTrack(kind: 'video' | 'audio'): Track {
    const p = this.project
    let n = p.tracks.filter(t => t.kind === kind).length + 1
    while (p.tracks.some(t => t.name === (kind === 'video' ? `Ebene ${n}` : `Ton ${n}`))) n++
    const t: Track = { id: uid(), kind, name: kind === 'video' ? `Ebene ${n}` : `Ton ${n}` }
    if (kind === 'audio') p.tracks.push(t)
    else {
      let i = 0
      p.tracks.forEach((x, k) => { if (x.kind === 'video') i = k + 1 })
      p.tracks.splice(i, 0, t)
    }
    return t
  }
  /** First unlocked overlay/audio track with room at that place; creates one if needed. */
  roomTrack(kind: 'video' | 'audio', start: number, dur: number, skip: string[] = [], from?: string): string {
    const ts = this.project.tracks.filter(t => t.kind === kind && !t.main && !t.lock)
    const i = from ? Math.max(0, ts.findIndex(t => t.id === from)) : 0
    for (const t of ts.slice(i)) if (this.free(t.id, start, dur, skip)) return t.id
    return this.addTrack(kind).id
  }
  /** Drop empty extra tracks so the timeline stays tidy. */
  tidy() {
    const p = this.project
    p.tracks = p.tracks.filter((t, i) => {
      if (t.main || p.clips.some(c => c.track === t.id)) return true
      return p.tracks.findIndex(x => x.kind === t.kind && !x.main) === i
    })
  }
  /**
   * Run an edit on the main track in magnet mode: gaps close, and clips on other layers stay
   * attached to the main clip they sit above. Music never moves.
   */
  magnetic(fn: () => void) {
    if (!this.ui.magnet) {
      fn()
      return
    }
    const p = this.project, mid = this.main.id
    const mains = trackClips(p, mid)
    const anchors = p.clips
      .filter(c => c.track !== mid && c.kind !== 'audio')
      .map(c => {
        const a = mains.find(m => c.start >= m.start - EPS && c.start < end(m) - EPS)
        // A layer that spans several clips only moves when all of them move together.
        const b = a && [...mains].reverse().find(m => m.start < end(c) - EPS)
        return { c, a: a?.id, off: a ? c.start - a.start : 0, from: a?.start ?? 0, b: b?.id, bFrom: b?.start ?? 0 }
      })
    fn()
    this.pack()
    for (const { c, a, off, from, b, bFrom } of anchors) {
      if (!a || c.track === mid) continue
      const m = this.clip(a)
      if (b && b !== a && c.dur > 1) {
        const n = this.clip(b)
        if (!m || !n || Math.abs(m.start - from - (n.start - bFrom)) > EPS) continue
      }
      if (m && this.clip(c.id)) c.start = Math.max(0, m.start + off)
    }
    this.resolveOverlaps()
  }
  pack() {
    let t = 0
    for (const c of trackClips(this.project, this.main.id)) {
      c.start = t
      t += c.dur
    }
  }
  /** Safety net: no two clips on one track may overlap. Later ones move to a free layer. */
  resolveOverlaps() {
    const p = this.project
    for (const t of [...p.tracks]) {
      let e = -1
      for (const c of trackClips(p, t.id)) {
        if (c.start < e - EPS) {
          if (t.main) c.start = e
          else c.track = this.roomTrack(t.kind, c.start, c.dur, [c.id])
        }
        if (c.track === t.id) e = end(c)
      }
    }
  }

  // ---------- operations ----------
  add(c: Clip, opts: { main?: boolean; at?: number } = {}) {
    this.edit(p => {
      if (opts.main) {
        c.track = this.main.id
        this.magnetic(() => {
          const list = trackClips(p, c.track)
          if (this.ui.magnet) {
            // Insert before/after the clip under the given time, whichever edge is closer.
            const at = opts.at ?? Infinity
            const i = list.findIndex(x => at < (x.start + end(x)) / 2)
            c.start = i < 0 ? (list.length ? end(list[list.length - 1]) : 0) : list[i].start - EPS * 2
          } else {
            c.start = opts.at ?? (list.length ? end(list[list.length - 1]) : 0)
            if (!this.free(c.track, c.start, c.dur)) c.track = this.roomTrack('video', c.start, c.dur)
          }
          p.clips.push(c)
        })
      } else {
        const kind = c.kind === 'audio' ? 'audio' : 'video'
        c.track = this.roomTrack(kind, c.start, c.dur, [], c.track)
        p.clips.push(c)
      }
    })
    this.select([c.id])
  }
  remove(ids = this.ui.sel) {
    ids = ids.filter(id => { const c = this.clip(id); return c && !this.locked(c) })
    if (!ids.length) return
    this.edit(p => {
      this.magnetic(() => { p.clips = p.clips.filter(c => !ids.includes(c.id)) })
      this.tidy()
    })
    this.seek(this.time)
  }
  /** Delete and close the gap on that track, also without magnet mode. */
  rippleRemove(ids = this.ui.sel) {
    this.edit(p => {
      for (const id of ids) {
        const c = this.clip(id)
        if (!c || this.locked(c)) continue
        for (const o of p.clips) if (o.track === c.track && o.start > c.start) o.start = Math.max(0, o.start - c.dur)
        p.clips = p.clips.filter(x => x.id !== id)
      }
      this.magnetic(() => {})
      this.tidy()
    })
    this.seek(this.time)
  }
  splitAt(t = this.time, ids?: string[]) {
    const f = 1 / this.project.fps
    const hits = this.project.clips.filter(c =>
      (ids ? ids.includes(c.id) : this.ui.sel.length ? this.ui.sel.includes(c.id) : this.track(c.track)?.main) &&
      !this.locked(c) && t > c.start + f * 0.9 && t < end(c) - f * 0.9)
    if (!hits.length) {
      this.toast('Setze den Abspielkopf mitten in einen Clip')
      return
    }
    const right: string[] = []
    this.edit(p => {
      for (const c of hits) {
        const b: Clip = structuredClone(c)
        b.id = uid()
        b.fx = b.fx.map(fx => {
          const id = uid()
          for (const k of Object.keys(b.kf)) if (k.startsWith(`fx:${fx.id}:`)) {
            b.kf[k.replace(fx.id, id)] = b.kf[k]
            delete b.kf[k]
          }
          return { ...fx, id }
        })
        const u = t - c.start
        sliceClip(b, u, c.dur)
        sliceClip(c, 0, u)
        c.aout = c.tout = undefined
        c.fadeOut = 0
        b.ain = b.tin = b.trans = undefined
        b.fadeIn = 0
        p.clips.push(b)
        right.push(b.id)
      }
    })
    this.select(right.length === 1 ? right : [])
  }
  duplicate(ids = this.ui.sel) {
    const out: string[] = []
    this.edit(p => {
      for (const id of ids) {
        const c = this.clip(id)
        if (!c) continue
        const d: Clip = structuredClone(c)
        d.id = uid()
        out.push(d.id)
        if (this.track(c.track)?.main) {
          this.magnetic(() => {
            if (this.ui.magnet) d.start = end(c) - EPS * 2
            else { d.start = end(c); if (!this.free(d.track, d.start, d.dur)) d.track = this.roomTrack('video', d.start, d.dur) }
            p.clips.push(d)
          })
        } else {
          d.start = end(c)
          if (!this.free(d.track, d.start, d.dur)) d.track = this.roomTrack(c.kind === 'audio' ? 'audio' : 'video', d.start, d.dur)
          p.clips.push(d)
        }
      }
    })
    this.select(out)
  }
  copy() {
    if (!this.ui.sel.length) return
    this.clipboard = structuredClone(this.sels)
    this.toast('Kopiert')
  }
  paste() {
    if (!this.clipboard.length) return
    const t0 = Math.min(...this.clipboard.map(c => c.start))
    const ids: string[] = []
    this.edit(p => {
      for (const src of this.clipboard) {
        if (src.media && !p.media.some(m => m.id === src.media)) continue
        const c: Clip = structuredClone(src)
        c.id = uid()
        c.start = this.time + (c.start - t0)
        c.track = this.roomTrack(c.kind === 'audio' ? 'audio' : 'video', c.start, c.dur)
        p.clips.push(c)
        ids.push(c.id)
      }
    })
    this.select(ids)
  }
  /** Copy look, effects, animations to other clips. */
  pasteStyle() {
    const s = this.clipboard[0]
    if (!s || !this.ui.sel.length) return
    this.edit(() => {
      for (const c of this.sels) {
        c.fx = structuredClone(s.fx)
        c.look = structuredClone(s.look)
        c.blend = s.blend
        c.ain = structuredClone(s.ain); c.aout = structuredClone(s.aout); c.aloop = structuredClone(s.aloop)
        for (const k of Object.keys(s.p)) if (k.startsWith('g.')) c.p[k] = s.p[k]
        if (c.text && s.text) {
          c.text = { ...structuredClone(s.text), s: c.text.s }
          c.tin = structuredClone(s.tin); c.tout = structuredClone(s.tout); c.tloop = structuredClone(s.tloop)
        }
      }
    })
    this.toast('Stil übertragen', 'ok')
  }
  setSpeed(c: Clip, speed: number) {
    const s = Math.min(16, Math.max(0.1, speed))
    this.magnetic(() => {
      const f = c.speed / s
      c.speed = s
      c.dur = Math.max(1 / this.project.fps, c.dur * f)
      for (const k in c.kf) for (const q of c.kf[k]) q.t *= f
    })
    this.resolveOverlaps()
  }
  detachAudio(c: Clip) {
    if (c.kind !== 'video') return
    // Freeze frames and silent videos would only leave an empty or unwanted sound clip.
    if (c.mute || !this.project.media.find(m => m.id === c.media)?.hasAudio) { this.toast('Dieser Clip hat keinen Ton zum Ablösen'); return }
    this.edit(p => {
      const a: Clip = { ...structuredClone(c), id: uid(), kind: 'audio', fx: [], p: { vol: c.p.vol ?? 1 }, kf: {}, trans: undefined, mute: false, look: undefined, ain: undefined, aout: undefined, aloop: undefined }
      a.track = this.roomTrack('audio', a.start, a.dur)
      c.mute = true
      p.clips.push(a)
    })
  }
  /** Freeze frame: a still of the current picture for one second. */
  freeze() {
    const c = this.sel
    const u = c ? this.time - c.start : -1
    if (!c || c.kind !== 'video' || u < 0.02 || u > c.dur - 0.02) {
      this.toast('Wähle ein Video und setze den Abspielkopf hinein')
      return
    }
    this.edit(p => {
      const b: Clip = structuredClone(c), s: Clip = structuredClone(c)
      b.id = uid()
      s.id = uid()
      sliceClip(b, u, c.dur)
      sliceClip(s, u, Math.min(c.dur, u + 0.02))
      sliceClip(c, 0, u)
      s.speed = 0
      s.curve = undefined
      s.dur = 1
      s.kf = {}
      s.name = 'Standbild'
      s.mute = true
      s.ain = s.aout = s.trans = b.ain = b.trans = c.aout = undefined
      const isMain = !!this.track(c.track)?.main
      for (const o of p.clips) if (o.track === c.track && o.start >= end(c) - EPS && o !== c) o.start += 1
      b.start += 1
      p.clips.push(s, b)
      if (isMain) this.magnetic(() => {})
      this.resolveOverlaps()
    })
  }
  /** Cut the selected clips (or fill the main track) on the given beats. */
  cutOnBeats(beats: number[]) {
    const list = (this.ui.sel.length ? this.sels : trackClips(this.project, this.main.id)).filter(c => isTimed(c) && c.kind === 'video' || c.kind === 'image')
    if (!list.length || !beats.length) return
    let n = 0
    this.edit(p => {
      for (const c of list) {
        let cur = c
        for (const b of beats) {
          if (b <= cur.start + 0.12 || b >= end(cur) - 0.12) continue
          const r: Clip = structuredClone(cur)
          r.id = uid()
          const u = b - cur.start
          sliceClip(r, u, cur.dur)
          sliceClip(cur, 0, u)
          cur.aout = undefined
          r.ain = r.trans = undefined
          p.clips.push(r)
          cur = r
          n++
        }
      }
    })
    this.toast(n ? `${n} Schnitte im Takt gesetzt` : 'Keine Beats in diesem Bereich', n ? 'ok' : 'info')
  }
}
export const store = new Store()
if (typeof window !== 'undefined') (window as any).__store = store
export const useStore = () => {
  useEmitter(store.change)
  return store
}
