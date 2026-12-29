// Everything the interface and the AI assistant can do with a project, in one place.
import { FXMAP } from '../gl/fx'
import { GENMAP } from '../gl/gens'
import { SHAPES } from '../gl/raster'
import { TRANSMAP } from '../gl/transitions'
import { mkFx, mkGen } from '../lib/presets'
import { textClips } from '../lib/texts'
import { load, synthRef } from './media'
import { duration, end, isVisual, newClip, projectBeats, srcSpan, trackClips, uid, type Clip, type Project } from './model'
import { store } from './store'

/** The clips an effect should go to: the selection, else the main clip under the playhead. */
export function targets(): Clip[] {
  const s = store.sels.filter(c => isVisual(c) && !store.locked(c))
  if (s.length) return s
  const m = trackClips(store.project, store.main.id)
  const c = m.find(c => store.time >= c.start && store.time < end(c)) ?? (store.time >= duration(store.project) ? m[m.length - 1] : undefined)
  return c && !store.locked(c) ? [c] : []
}
export const underHead = () => targets()[0]
const none = () => store.toast('Füge zuerst ein Video oder Foto hinzu')

export function addFx(type: string, where: 'clip' | 'all' = 'clip', p?: Record<string, number | string>) {
  if (where === 'all') return addAdjust([{ type, p }])
  const t = targets()
  if (!t.length) return none()
  store.edit(() => { for (const c of t) c.fx.push(mkFx(type, p)) })
  if (!store.ui.sel.length) store.select([t[0].id])
}
export function addAdjust(fx: { type: string; p?: Record<string, number | string> }[], look?: string, start = 0, dur = duration(store.project) || 4) {
  const c = newClip('adjust', '', start, dur, { name: fx.length ? FXMAP[fx[0].type].n : 'Look für alles', fx: fx.map(f => mkFx(f.type, f.p)), look: look ? { id: look, amt: 1 } : undefined })
  store.add(c)
  return c
}
export function addText(style = 'plain', lines: string[] = [], start = store.time, dur = 3) {
  const list = textClips(style, start, dur, lines)
  store.edit(p => {
    let from: string | undefined
    for (const c of list) {
      c.track = store.roomTrack('video', c.start, c.dur, [], from)
      from = c.track
      p.clips.push(c)
      // Later parts must lie above earlier ones.
      const i = p.tracks.findIndex(t => t.id === c.track)
      from = p.tracks[i].id
    }
  })
  store.select([list[list.length - 1].id])
  return list
}
export function addGen(type: string, main = false, start = store.time, dur = 4, p?: Record<string, number | string>) {
  const d = GENMAP[type]
  const c = newClip('gen', '', start, dur, { name: d.n, gen: mkGen(type, p), blend: main ? 'normal' : d.blend ?? 'normal' })
  store.add(c, main ? { main: true, at: start } : {})
  return c
}
export function addShape(type: string, start = store.time, dur = 3) {
  const c = newClip('shape', '', start, dur, { name: SHAPES[type].n })
  c.shape!.type = type
  if (SHAPES[type].open) { c.shape!.strokeW = 0.012; c.shape!.stroke = c.shape!.fill }
  if (type === 'bar') { c.shape!.w = 0.8; c.shape!.h = 0.05 }
  if (type === 'line') c.shape!.h = 0.05
  c.ain = { id: 'pop', dur: 0.4 }
  store.add(c)
  return c
}
export function addSynth(id: string, start = id.startsWith('m:') ? 0 : store.time) {
  const m = synthRef(id)
  store.edit(p => { if (!p.media.some(x => x.id === m.id)) p.media.push(m) })
  void load(m)
  const c = newClip('audio', '', start, m.dur, { media: m.id, name: m.name })
  if (id.startsWith('m:')) {
    const d = duration(store.project)
    if (d > 1) c.dur = Math.min(m.dur, Math.max(1, d - start))
    c.p.vol = 0.8
    c.fadeOut = Math.min(1, c.dur / 4)
  }
  store.add(c)
  return c
}
/** Joins on the main track, as the clips that start there. */
export const joins = (p: Project): Clip[] => {
  const m = trackClips(p, p.tracks.find(t => t.main)!.id)
  return m.filter((c, i) => i > 0 && Math.abs(end(m[i - 1]) - c.start) < 0.02)
}
export function nearestJoin(t = store.time) {
  const s = store.sel
  const j = joins(store.project)
  if (s && j.includes(s)) return s
  return j.sort((a, b) => Math.abs(a.start - t) - Math.abs(b.start - t))[0]
}
export function setTrans(c: Clip, id: string, dur?: number) {
  if (!TRANSMAP[id]) { delete c.trans; return }
  const m = trackClips(store.project, c.track), i = m.indexOf(c)
  const max = i > 0 ? Math.min(m[i - 1].dur, c.dur) * 0.9 : c.dur
  c.trans = { id, dur: Math.max(0.1, Math.min(dur ?? c.trans?.dur ?? TRANSMAP[id].dur ?? 0.6, max)) }
}
/** Stretch the last visual clips or cut the music so everything ends together. */
export function fitMusic() {
  const p = store.project
  const pic = p.clips.filter(c => c.kind !== 'audio' && c.kind !== 'adjust').reduce((m, c) => Math.max(m, end(c)), 0)
  if (!pic) return
  store.edit(() => {
    for (const c of p.clips) if ((c.kind === 'audio' || c.kind === 'adjust') && end(c) > pic && c.start < pic) {
      c.dur = pic - c.start
      if (c.kind === 'audio') c.fadeOut = Math.min(1, c.dur / 3)
    }
    p.clips = p.clips.filter(c => c.kind !== 'audio' || c.start < pic)
  })
}
export function setFormat(w: number, h: number) { store.edit(p => { p.w = w; p.h = h }) }
/** Move joins of the main track onto the nearest beat. */
export function snapToBeats(): number {
  const p = store.project, beats = projectBeats(p)
  if (!beats.length) return 0
  let n = 0
  store.edit(() => {
    const m = trackClips(p, store.main.id)
    let t = 0
    for (const c of m) {
      c.start = t
      const want = beats.reduce((a, b) => (Math.abs(b - (t + c.dur)) < Math.abs(a - (t + c.dur)) && b > t + 0.15 ? b : a), Infinity)
      if (Number.isFinite(want)) {
        const d = want - t
        // Videos cannot get longer than their material.
        const max = c.kind === 'video' && c.speed ? c.dur * Math.max(1, ((p.media.find(x => x.id === c.media)?.dur ?? 1e9) - c.in) / Math.max(1e-3, srcSpan(c))) : Infinity
        if (d <= max + 1e-3 && d > 0.1) { c.dur = d; n++ }
      }
      t += c.dur
    }
    store.resolveOverlaps()
  })
  return n
}

// ---------- subtitles ----------
export interface Cue { a: number; b: number; s: string }
const stamp = (s: string) => { const m = s.trim().match(/(?:(\d+):)?(\d+):(\d+)[.,](\d+)/); return m ? +(m[1] ?? 0) * 3600 + +m[2] * 60 + +m[3] + +`0.${m[4]}` : NaN }
/** Subtitle files (SRT, VTT) or plain text that is spread over the time by length. */
export function parseCues(text: string, from: number, to: number, words = 4): Cue[] {
  if (/-->/.test(text)) {
    const out: Cue[] = []
    for (const block of text.replace(/\r/g, '').split(/\n\s*\n/)) {
      const l = block.split('\n'), i = l.findIndex(x => x.includes('-->'))
      if (i < 0) continue
      const [a, b] = l[i].split('-->').map(stamp)
      const s = l.slice(i + 1).join('\n').replace(/<[^>]+>/g, '').trim()
      if (s && b > a) out.push({ a, b, s })
    }
    return out
  }
  const w = text.trim().split(/\s+/).filter(Boolean)
  const parts: string[][] = [[]]
  for (const x of w) {
    parts[parts.length - 1].push(x)
    if (parts[parts.length - 1].length >= words || /[.!?…]$/.test(x)) parts.push([])
  }
  const list = parts.filter(x => x.length).map(x => x.join(' '))
  const size = (s: string) => s.length + 6
  const total = list.reduce((n, s) => n + size(s), 0)
  let t = from
  return list.map(s => { const d = ((to - from) * size(s)) / total; const c = { a: t, b: t + d, s }; t += d; return c })
}
/** Word timings from speech recognition, grouped to short lines. */
export function groupWords(ws: { word: string; start: number; end: number }[], n = 4): Cue[] {
  const out: Cue[] = []
  let cur: typeof ws = []
  const flush = () => { if (cur.length) out.push({ a: cur[0].start, b: cur[cur.length - 1].end, s: cur.map(x => x.word.trim()).join(' ') }); cur = [] }
  for (const w of ws) {
    if (cur.length && (cur.length >= n || w.start - cur[cur.length - 1].end > 0.6)) flush()
    cur.push(w)
    if (/[.!?…]$/.test(w.word)) flush()
  }
  flush()
  // Close small gaps so lines do not flicker.
  out.forEach((c, i) => { const x = out[i + 1]; if (x && x.a - c.b < 0.4) c.b = x.a; if (c.b - c.a < 0.25) c.b = Math.min(c.a + 0.25, x?.a ?? Infinity) })
  return out.filter(c => c.b > c.a + 0.02)
}
export function addCues(cues: Cue[], style: string) {
  if (!cues.length) return
  store.edit(p => {
    const t = store.addTrack('video')
    t.name = 'Untertitel'
    for (const q of cues) {
      const c = textClips(style, q.a, q.b - q.a, [q.s]).find(c => c.kind === 'text')!
      c.start = q.a
      c.dur = q.b - q.a
      c.track = t.id
      p.clips.push(c)
    }
    store.resolveOverlaps()
  })
  store.toast(`${cues.length} Untertitel gesetzt`, 'ok')
}
export const isCaption = (c: Clip) => c.kind === 'text' && store.track(c.track)?.name === 'Untertitel'
export { uid }
