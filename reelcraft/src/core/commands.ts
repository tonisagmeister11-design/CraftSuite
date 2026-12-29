// The command language of the AI assistant. Every command maps to the same operations the interface uses.
import { LAYERMAP, LAYER_ANIMS, LOOPMAP, LOOPS, TEXTMAP, TEXT_IN, TEXT_LOOP, TLOOPMAP } from '../gl/anims'
import { BLENDS, MASKS } from '../gl/engine'
import { FX, FXMAP } from '../gl/fx'
import { GENS, GENMAP } from '../gl/gens'
import { hexNum } from '../gl/glsl'
import { LOOKS, LOOKMAP } from '../gl/looks'
import { SHAPES } from '../gl/raster'
import { TRANS, TRANSMAP } from '../gl/transitions'
import { applyMove, applyStyle, CURVES, mkFx, MOVES, MOVEMAP, STYLES, STYLEMAP } from '../lib/presets'
import { TEMPLATES } from '../lib/templates'
import { TEXTS } from '../lib/texts'
import { FONTS } from '../fonts'
import { addAdjust, addGen, addShape, addSynth, addText, fitMusic, joins, setTrans, snapToBeats } from './actions'
import { VOICES } from './audio'
import { EASES } from './ease'
import { DEF_P, duration, end, GRADE_KEYS, isTimed, isVisual, mediaOf, projectBeats, putKf, room, sliceClip, trackClips, uid, val, type Clip } from './model'
import { store } from './store'
import { MUSIC, SFX } from './synth'

export type Cmd = Record<string, any> & { op: string }
export class Bad extends Error {}
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')
/** Find an id by id, exact name or part of a name, so small slips of the model still work. */
function pick(list: { id: string; n: string }[], q: unknown, what: string): string {
  const s = norm(String(q ?? ''))
  const hit = list.find(x => x.id === q) ?? list.find(x => norm(x.id) === s || norm(x.n) === s) ?? (s.length > 2 ? list.find(x => norm(x.n).includes(s) || s.includes(norm(x.n))) : undefined)
  if (!hit) throw new Bad(`${what} "${q}" gibt es nicht`)
  return hit.id
}
const pairs = (l: [string, string][]) => l.map(([id, n]) => ({ id, n }))
const num = (v: unknown, what: string, lo = -Infinity, hi = Infinity): number => {
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v
  if (typeof n !== 'number' || !Number.isFinite(n)) throw new Bad(`${what} muss eine Zahl sein`)
  return Math.min(hi, Math.max(lo, n))
}
const opt = (v: unknown, what: string, lo?: number, hi?: number) => (v === undefined || v === null ? undefined : num(v, what, lo, hi))
const color = (v: unknown) => {
  const s = String(v)
  if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) return s
  const g = document.createElement('canvas').getContext('2d')!
  g.fillStyle = '#010203'
  g.fillStyle = s
  if (g.fillStyle === '#010203' || !String(g.fillStyle).startsWith('#')) throw new Bad(`Farbe "${s}" unbekannt`)
  return String(g.fillStyle)
}

/** Stable short numbers for clips during one conversation. */
const nums = new Map<string, number>()
export const clipNo = (c: Clip) => { let n = nums.get(c.id); if (!n) { n = nums.size + 1; nums.set(c.id, n) } return n }
export const resetNumbers = () => nums.clear()

function clips(ref: unknown, need?: (c: Clip) => boolean, what = 'Clip'): Clip[] {
  const p = store.project
  let out: Clip[]
  if (Array.isArray(ref)) out = ref.flatMap(r => clips(r))
  else if (ref === 'sel' || ref === undefined || ref === null) {
    out = store.sels
    if (!out.length) { const m = trackClips(p, store.main.id); const c = m.find(c => store.time >= c.start && store.time < end(c)) ?? m[m.length - 1]; out = c ? [c] : [] }
  } else if (ref === 'all') out = [...p.clips]
  else if (ref === 'main') out = trackClips(p, store.main.id)
  else if (['text', 'video', 'image', 'audio', 'shape', 'gen', 'adjust'].includes(String(ref))) out = p.clips.filter(c => c.kind === ref)
  else {
    const n = Number(ref)
    const c = p.clips.find(c => c.id === ref || nums.get(c.id) === n)
    if (!c) throw new Bad(`Clip ${ref} gibt es nicht`)
    out = [c]
  }
  const ok = need ? out.filter(need) : out
  if (!ok.length) throw new Bad(out.length ? `Das geht nur mit: ${what}` : 'Kein passender Clip da')
  return ok
}
const one = (ref: unknown, need?: (c: Clip) => boolean, what?: string) => clips(ref, need, what)[0]
const local = (c: Clip, at: unknown) => num(at, 'Zeit', 0, 1e6) - c.start

const PROP: Record<string, [number, number]> = {
  x: [-3, 3], y: [-3, 3], scale: [0, 10], sx: [-5, 5], sy: [-5, 5], rot: [-7200, 7200], rx: [-720, 720], ry: [-720, 720], op: [0, 1], cl: [0, 0.95], cr: [0, 0.95], ct: [0, 0.95], cb: [0, 0.95], round: [0, 0.5], vol: [0, 4], pan: [-1, 1], draw: [0, 1],
}
/** Accepts plain properties, grading keys and "fx:<id>.<param>" of effects on the clip. */
function propKey(c: Clip, k: string): [string, number, number] {
  if (PROP[k]) return [k, ...PROP[k]]
  if ((GRADE_KEYS as readonly string[]).includes(k)) return ['g.' + k, -1, 1]
  const m = k.match(/^(?:fx:)?(\w+)\.(\w+)$/)
  if (m && m[1] !== 'gen') {
    const type = pick(FX, m[1], 'Effekt'), f = c.fx.find(f => f.type === type)
    const q = FXMAP[type].ps.find(x => x.k === m[2])
    if (!f || !q) throw new Bad(`${k}: Effekt fehlt auf dem Clip oder hat diesen Regler nicht`)
    return [`fx:${f.id}:${q.k}`, q.min, q.max]
  }
  const g = m && c.gen ? GENMAP[c.gen.type].ps.find(x => x.k === m[2]) : undefined
  if (g) return ['gen:' + g.k, g.min, g.max]
  throw new Bad(`Eigenschaft "${k}" unbekannt`)
}
function setProps(c: Clip, p: unknown) {
  if (!p || typeof p !== 'object') throw new Bad('p fehlt')
  for (const [k, v] of Object.entries(p as object)) {
    const [key, lo, hi] = propKey(c, k)
    delete c.kf[key]
    const x = num(v, k, lo, hi)
    if (key.startsWith('fx:')) { const [, id, q] = key.split(':'); c.fx.find(f => f.id === id)!.p[q] = x } else if (key.startsWith('gen:')) c.gen!.p[key.slice(4)] = x
    else c.p[key] = x
  }
}
function params(ps: { k: string; min: number; max: number; def: number; color?: boolean }[], p: unknown) {
  const out: Record<string, number> = {}
  if (p && typeof p === 'object') for (const [k, v] of Object.entries(p as object)) {
    const d = ps.find(x => x.k === k)
    if (d) out[k] = d.color ? (typeof v === 'string' ? hexNum(color(v).slice(0, 7)) : num(v, k, 0, 0xffffff)) : num(v, k, d.min, d.max)
  }
  return out
}
function animate(c: Clip, o: Cmd) {
  const clear = (v: unknown) => v === '' || v === null || v === 'none' || v === false
  const dur = opt(o.dur, 'dur', 0.05, 20) ?? 0.6
  if (o.in !== undefined) {
    const tx = c.kind === 'text' && TEXTMAP[o.in] ? TEXTMAP[o.in] : null
    if (clear(o.in)) { delete c.ain; delete c.tin } else if (tx) c.tin = { id: tx.id, dur } 
    else if (c.kind === 'text' && !LAYERMAP[o.in]) c.tin = { id: pick(TEXT_IN, o.in, 'Animation'), dur }
    else c.ain = { id: pick(LAYER_ANIMS, o.in, 'Animation'), dur }
  }
  if (o.out !== undefined) {
    if (clear(o.out)) { delete c.aout; delete c.tout } else if (c.kind === 'text' && !LAYERMAP[o.out]) c.tout = { id: pick(TEXT_IN, o.out, 'Animation'), dur }
    else c.aout = { id: pick(LAYER_ANIMS, o.out, 'Animation'), dur }
  }
  if (o.loop !== undefined) {
    if (clear(o.loop)) { delete c.aloop; delete c.tloop } else if (c.kind === 'text' && !LOOPMAP[o.loop]) c.tloop = { id: pick(TEXT_LOOP, o.loop, 'Dauer-Animation'), dur: 1 }
    else c.aloop = { id: pick(LOOPS, o.loop, 'Dauer-Animation'), dur: 1 }
  }
}
function styleText(c: Clip, o: Cmd) {
  const t = c.text!
  if (o.s !== undefined) t.s = String(o.s).replace(/\\n/g, '\n')
  if (o.font !== undefined) t.font = pick(FONTS.map(([id, n]) => ({ id, n })), o.font, 'Schrift')
  if (o.size !== undefined) t.size = num(o.size, 'size', 0.02, 1)
  for (const k of ['color', 'color2', 'stroke', 'shadow', 'bg', 'hl'] as const) if (o[k] !== undefined) t[k] = o[k] ? color(o[k]) : ''
  for (const [k, lo, hi] of [['strokeW', 0, 0.2], ['shadowB', 0, 1], ['shadowX', -1, 1], ['shadowY', -1, 1], ['spacing', -0.1, 1], ['lh', 0.6, 3], ['bgPad', 0, 2], ['bgR', 0, 1]] as const) if (o[k] !== undefined) t[k] = num(o[k], k, lo, hi)
  if (o.stroke && !t.strokeW) t.strokeW = 0.015
  if (o.shadow && !t.shadowB && !t.shadowX) t.shadowB = 0.15
  if (o.upper !== undefined) t.upper = !!o.upper
  if (o.italic !== undefined) t.italic = !!o.italic
  if (['left', 'center', 'right'].includes(o.align)) t.align = o.align
  if (['none', 'word', 'box'].includes(o.hlMode)) t.hlMode = o.hlMode
}
const place = (cs: Clip[], o: Cmd) => { for (const c of cs) { if (o.x !== undefined) c.p.x = num(o.x, 'x', -3, 3); if (o.y !== undefined) c.p.y = num(o.y, 'y', -3, 3) } }

type Fn = (o: Cmd) => string | void
export const COMMANDS: Record<string, Fn> = {
  select: o => { store.select(clips(o.clip).map(c => c.id)) },
  split(o) {
    const at = o.at === undefined ? [store.time] : (Array.isArray(o.at) ? o.at : [o.at]).map((x: unknown) => num(x, 'at', 0))
    let n = 0
    for (const t of at.sort((a: number, b: number) => a - b)) {
      const base = o.clip === undefined ? undefined : clips(o.clip)
      // After the first cut the rest of the clip is a new one: look on the same track.
      const tracks = new Set((base ?? [one(undefined)]).map(c => c.track))
      const hit = store.project.clips.filter(c => tracks.has(c.track) && t > c.start + 0.02 && t < end(c) - 0.02)
      if (hit.length) { store.splitAt(t, hit.map(c => c.id)); n++ }
    }
    if (!n) throw new Bad('Der Schnittpunkt liegt in keinem Clip')
    return store.project.clips.filter(c => at.some((t: number) => Math.abs(c.start - t) < 0.01)).map(c => `Clip ${clipNo(c)} beginnt bei ${c.start.toFixed(2)}`).join(', ')
  },
  delete: o => { store.remove(clips(o.clip).map(c => c.id)) },
  trim(o) {
    const c = one(o.clip), r = room(store.project, c)
    store.magnetic(() => {
      let a = o.from === undefined ? 0 : num(o.from, 'from') - c.start, b = o.to === undefined ? c.dur : num(o.to, 'to') - c.start
      if (o.dur !== undefined) b = a + num(o.dur, 'dur', 0.04)
      a = Math.max(a, -r.l, -c.start)
      b = Math.min(b, c.dur + r.r)
      if (b - a < 0.04) throw new Bad('Der Clip würde verschwinden')
      sliceClip(c, a, b)
    })
    store.resolveOverlaps()
  },
  move(o) {
    const c = one(o.clip), main = store.track(c.track)?.main
    if (o.before !== undefined || o.after !== undefined || (main && o.to !== undefined && store.ui.magnet)) {
      const list = trackClips(store.project, store.main.id).filter(x => x !== c)
      let i = list.length
      if (o.before !== undefined) i = list.indexOf(one(o.before))
      else if (o.after !== undefined) i = list.indexOf(one(o.after)) + 1
      else { const t = num(o.to, 'to', 0); i = list.findIndex(x => t < x.start + x.dur / 2); if (i < 0) i = list.length }
      if (i < 0) throw new Bad('Ziel liegt nicht auf der Hauptspur')
      store.magnetic(() => { c.track = store.main.id; list.splice(i, 0, c); let t = 0; for (const x of list) { x.start = t; t += x.dur } })
    } else { c.start = num(o.to, 'to', 0, 36000); if (!store.free(c.track, c.start, c.dur, [c.id])) c.track = store.roomTrack(c.kind === 'audio' ? 'audio' : 'video', c.start, c.dur, [c.id]) }
    if (o.layer !== undefined && c.kind !== 'audio') {
      const v = store.project.tracks.filter(t => t.kind === 'video'), t = v[Math.round(num(o.layer, 'layer', 0, v.length - 1))]
      store.magnetic(() => { c.track = store.free(t.id, c.start, c.dur, [c.id]) ? t.id : store.roomTrack('video', c.start, c.dur, [c.id]) })
    }
  },
  order(o) {
    const want = clips(o.clips, c => store.track(c.track)?.main === true, 'Clips der Hauptspur')
    const rest = trackClips(store.project, store.main.id).filter(c => !want.includes(c))
    store.magnetic(() => { let t = 0; for (const c of [...want, ...rest]) { c.start = t; t += c.dur } })
  },
  duplicate(o) { store.duplicate(clips(o.clip).map(c => c.id)); return `Kopie: Clip ${store.sels.map(clipNo).join(', ')}` },
  speed(o) {
    for (const c of clips(o.clip, isTimed, 'Videos und Ton')) {
      if (o.v !== undefined) store.setSpeed(c, num(o.v, 'v', 0.1, 16))
      if (o.curve !== undefined) {
        const cu = Array.isArray(o.curve) ? (o.curve as [number, number][]).map(([u, v]) => [num(u, 'curve', 0, 1), num(v, 'curve', 0.1, 10)] as [number, number]).sort((a, b) => a[0] - b[0]) : CURVES.find(x => x.id === pick(CURVES, o.curve, 'Tempo-Kurve'))!.c
        if (!cu.length) { delete c.curve; continue }
        if (cu[0][0] > 0) cu.unshift([0, cu[0][1]])
        if (cu[cu.length - 1][0] < 1) cu.push([1, cu[cu.length - 1][1]])
        setCurve(c, structuredClone(cu), typeof o.curve === 'string' ? o.curve : 'eigen')
      }
      if (o.keepPitch !== undefined) c.keepPitch = !!o.keepPitch
    }
  },
  reverse: o => { for (const c of clips(o.clip, c => c.kind === 'video', 'Videos')) c.reverse = o.on === undefined ? !c.reverse : !!o.on },
  freeze(o) { const c = one(o.clip, c => c.kind === 'video', 'Videos'); store.select([c.id]); if (o.at !== undefined) store.seek(num(o.at, 'at', 0)); store.freeze() },
  fx(o) {
    const ids = (Array.isArray(o.id) ? o.id : [o.id]).map((i: unknown) => pick(FX, i, 'Effekt'))
    if (o.clip === 'all') { addAdjust(ids.map((type: string) => ({ type, p: params(FXMAP[type].ps, o.p) })), undefined, opt(o.at, 'at', 0) ?? 0, opt(o.dur, 'dur', 0.05)); return `Einstellungsebene Clip ${clipNo(store.sel!)}` }
    for (const c of clips(o.clip, isVisual, 'sichtbare Clips')) for (const type of ids) {
      const have = c.fx.find(f => f.type === type), p = params(FXMAP[type].ps, o.p)
      if (have) { Object.assign(have.p, p); have.on = true } else c.fx.push(mkFx(type, p))
    }
  },
  unfx(o) { for (const c of clips(o.clip, isVisual)) { const t = o.id === undefined || o.id === 'all' ? '' : pick(FX, o.id, 'Effekt'); c.fx = c.fx.filter(f => t && f.type !== t); for (const k of Object.keys(c.kf)) if (k.startsWith('fx:') && !c.fx.some(f => k.startsWith(`fx:${f.id}:`))) delete c.kf[k] } },
  style(o) { const id = pick(STYLES, o.id, 'Stil'); for (const c of o.clip === 'all' ? clips('main', isVisual) : clips(o.clip, isVisual)) applyStyle(c, STYLEMAP[id].id) },
  look(o) { const none = !o.id || o.id === 'none', id = none ? '' : pick(LOOKS, o.id, 'Look'); for (const c of clips(o.clip === 'all' ? 'main' : o.clip, isVisual)) if (none) delete c.look; else c.look = { id: LOOKMAP[id].id, amt: opt(o.amt, 'amt', 0, 1) ?? 1 } },
  set(o) { for (const c of clips(o.clip)) setProps(c, o.p) },
  key(o) {
    for (const c of clips(o.clip)) {
      const [key, lo, hi] = propKey(c, String(o.prop))
      if (!Array.isArray(o.keys) || !o.keys.length) { delete c.kf[key]; continue }
      if (o.add !== true) delete c.kf[key]
      for (const q of o.keys) {
        const [t, v, e] = Array.isArray(q) ? q : [q.t, q.v, q.e]
        putKf(c, key, num(t, 't', 0, c.dur), num(v, String(o.prop), lo, hi), typeof e === 'string' && EASES[e] ? e : 'smooth')
      }
    }
  },
  camera(o) { const id = pick(MOVES, o.id, 'Kamerafahrt'); for (const c of clips(o.clip, isVisual)) applyMove(c, MOVEMAP[id].id) },
  anim(o) { for (const c of clips(o.clip, isVisual)) animate(c, o) },
  motionblur(o) { for (const c of clips(o.clip, isVisual)) c.blur = num(o.v ?? 0.6, 'v', 0, 1) },
  trans(o) {
    const id = !o.id || o.id === 'none' ? '' : pick(TRANS, o.id, 'Übergang'), j = joins(store.project)
    const list = o.clip === 'all' || o.clip === 'main' ? j : clips(o.clip, c => { const p = trackClips(store.project, c.track), i = p.indexOf(c); return i > 0 }, 'Clips, vor denen ein anderer liegt')
    if (!list.length) throw new Bad('Es gibt keine Schnitte')
    for (const c of list) setTrans(c, id && TRANSMAP[id].id, opt(o.dur, 'dur', 0.1, 5))
  },
  text(o) {
    const at = opt(o.at, 'at', 0) ?? store.time, dur = opt(o.dur, 'dur', 0.1, 3600) ?? 3
    const s = String(o.s ?? 'Text').replace(/\\n/g, '\n'), id = o.style ? pick(TEXTS, o.style, 'Textvorlage') : 'plain'
    const parts = Array.isArray(o.lines) ? o.lines.map(String) : TEXTS.find(t => t.id === id)!.parts.filter(p => p.t).map(() => s)
    const cs = addText(id, parts, at, dur), t = cs.find(c => c.text)!
    const { s: _, ...rest } = o
    styleText(t, rest as Cmd); place(cs, o)
    animate(t, { ...o, dur: o.animDur, op: '' })
    return `Text Clip ${clipNo(t)}`
  },
  edittext(o) { for (const c of clips(o.clip, c => c.kind === 'text', 'Texte')) { styleText(c, o); place([c], o) } },
  shape(o) {
    const c = addShape(pick(Object.entries(SHAPES).map(([id, s]) => ({ id, n: s.n })), o.id, 'Form'), opt(o.at, 'at', 0) ?? store.time, opt(o.dur, 'dur', 0.1) ?? 3), s = c.shape!
    if (o.fill) s.fill = color(o.fill)
    if (o.stroke) { s.stroke = color(o.stroke); s.strokeW ||= 0.01 }
    if (o.strokeW !== undefined) s.strokeW = num(o.strokeW, 'strokeW', 0, 0.2)
    if (o.w !== undefined) s.w = num(o.w, 'w', 0.01, 3)
    if (o.h !== undefined) s.h = num(o.h, 'h', 0.01, 3)
    place([c], o); animate(c, { ...o, dur: o.animDur, op: '' })
    return `Form Clip ${clipNo(c)}`
  },
  gen(o) {
    const id = pick(GENS, o.id, 'Hintergrund'), c = addGen(id, !!o.main, opt(o.at, 'at', 0) ?? 0, opt(o.dur, 'dur', 0.1) ?? (duration(store.project) || 4), params(GENMAP[id].ps, o.p))
    if (o.op_ !== undefined) c.p.op = num(o.op_, 'op_', 0, 1)
    return `Element Clip ${clipNo(c)}`
  },
  music(o) { const c = addSynth('m:' + pick(MUSIC, o.id, 'Musik'), opt(o.at, 'at', 0) ?? 0); if (o.vol !== undefined) c.p.vol = num(o.vol, 'vol', 0, 4); return `Musik Clip ${clipNo(c)}` },
  sfx(o) { for (const t of Array.isArray(o.at) ? o.at : [o.at ?? store.time]) { const c = addSynth('s:' + pick(SFX, o.id, 'Geräusch'), num(t, 'at', 0)); c.p.vol = opt(o.vol, 'vol', 0, 4) ?? 0.8 } },
  volume(o) { for (const c of clips(o.clip, isTimed, 'Videos und Ton')) { delete c.kf.vol; c.p.vol = num(o.v, 'v', 0, 4); c.mute = false } },
  mute: o => { for (const c of clips(o.clip, isTimed, 'Videos und Ton')) c.mute = o.on === undefined ? true : !!o.on },
  fade(o) { for (const c of clips(o.clip)) { if (isTimed(c)) { if (o.in !== undefined) c.fadeIn = num(o.in, 'in', 0, c.dur); if (o.out !== undefined) c.fadeOut = num(o.out, 'out', 0, c.dur) } if (isVisual(c) && !(isTimed(c) && o.audio)) { if (o.in !== undefined) c.ain = +o.in ? { id: 'fade', dur: num(o.in, 'in', 0, c.dur) } : undefined; if (o.out !== undefined) c.aout = +o.out ? { id: 'fade', dur: num(o.out, 'out', 0, c.dur) } : undefined } } },
  voice(o) { const id = o.id && o.id !== 'normal' ? pick(pairs(VOICES), o.id, 'Stimme') : ''; for (const c of clips(o.clip, isTimed, 'Videos und Ton')) c.afx = id },
  detach(o) { for (const c of clips(o.clip, c => c.kind === 'video' && !c.mute && !!store.project.media.find(m => m.id === c.media)?.hasAudio, 'Videos mit Ton')) store.detachAudio(c) },
  mask(o) { const none = !o.id || o.id === 'none', id = none ? '' : pick(pairs(MASKS), o.id, 'Maske'); for (const c of clips(o.clip, isVisual)) if (none) delete c.mask; else c.mask = { type: id, x: opt(o.x, 'x', -1, 1) ?? 0, y: opt(o.y, 'y', -1, 1) ?? 0, w: opt(o.w, 'w', 0.01, 3) ?? 0.6, h: opt(o.h, 'h', 0.01, 3) ?? 0.6, soft: opt(o.soft, 'soft', 0, 1) ?? 0.02, inv: !!o.inv } },
  blend(o) { const id = pick(pairs(BLENDS), o.id, 'Mischmodus'); for (const c of clips(o.clip, isVisual)) c.blend = id },
  fit: o => { for (const c of clips(o.clip, isVisual)) c.fit = o.v === 'contain' ? 'contain' : 'cover' },
  flip: o => { for (const c of clips(o.clip, isVisual)) if (o.dir === 'y') c.flipY = !c.flipY; else c.flipX = !c.flipX },
  format(o) { const r = String(o.v ?? '').match(/^(\d+)\s*[:x]\s*(\d+)$/); let [w, h] = r ? [+r[1], +r[2]] : [num(o.w, 'w', 64, 4096), num(o.h, 'h', 64, 4096)]; if (w < 64) { const k = 1080 / Math.min(w, h); w *= k; h *= k } if (!(w > 0 && h > 0 && Math.max(w, h) <= 7680)) throw new Bad('Format ungültig'); store.project.w = Math.round(w / 2) * 2; store.project.h = Math.round(h / 2) * 2 },
  project(o) { const p = store.project; if (o.name) p.name = String(o.name).slice(0, 80); if (o.fps) p.fps = [24, 25, 30, 50, 60].reduce((a, b) => (Math.abs(b - o.fps) < Math.abs(a - o.fps) ? b : a)); if (o.bg) p.bg = color(o.bg).slice(0, 7) },
  beatcut(o) {
    const every = Math.max(1, Math.round(opt(o.every, 'every', 1, 32) ?? 1)), b = projectBeats(store.project).filter((_, i) => i % every === 0)
    if (!b.length) throw new Bad('Es gibt keine Musik mit erkanntem Takt')
    store.select(o.clip === undefined ? [] : clips(o.clip).map(c => c.id))
    store.cutOnBeats(b)
  },
  snapbeats() { if (!snapToBeats()) throw new Bad('Es gibt keine Musik mit erkanntem Takt') },
  fitmusic: () => fitMusic(),
  marker: o => { store.project.markers.push({ t: num(o.at, 'at', 0), c: '#ffc83d', n: o.name ? String(o.name) : undefined }) },
  seek: o => { store.seek(num(o.at, 'at', 0)) },
}
export function setCurve(c: Clip, cu: [number, number][] | undefined, id = '') {
  // Keep the used part of the source: the length changes with the average speed.
  store.magnetic(() => {
    const span = c.dur * c.speed * (c.curve ? avg(c.curve) : 1), old = c.dur
    if (cu) { c.curve = cu; c.curveId = id } else { delete c.curve; delete c.curveId }
    c.dur = Math.max(1 / store.project.fps, span / (c.speed * (cu ? avg(cu) : 1)))
    for (const k in c.kf) for (const q of c.kf[k]) q.t *= c.dur / old
  })
  store.resolveOverlaps()
}
const avg = (cu: [number, number][]) => { let s = 0; for (let i = 1; i < cu.length; i++) s += ((cu[i][1] + cu[i - 1][1]) / 2) * (cu[i][0] - cu[i - 1][0]); return s || 1 }

export interface Outcome { ok: boolean; op: string; info?: string }
/** Run a list of commands as one undoable step. A failing command changes nothing and does not stop the rest. */
export function runCommands(list: Cmd[]): Outcome[] {
  const out: Outcome[] = []
  store.beginDrag()
  for (const c of list) {
    const f = COMMANDS[c?.op]
    const before = JSON.stringify(store.project)
    try {
      if (!f) throw new Bad(`Befehl "${c?.op}" gibt es nicht`)
      let info: string | void
      store.edit(() => { info = f(c) })
      out.push({ ok: true, op: c.op, info: info! || undefined })
    } catch (e) {
      store.project = JSON.parse(before)
      out.push({ ok: false, op: c?.op ?? '?', info: e instanceof Bad ? e.message : 'fehlgeschlagen' })
      if (!(e instanceof Bad)) console.error(e)
    }
  }
  store.endDrag()
  store.touch()
  store.seek(store.time)
  return out
}

// ---------- what the model gets to see ----------
const r = (n: number) => Math.round(n * 100) / 100
/** A short description of the project. Contains names and settings, never picture or sound data. */
export function describe(): string {
  const p = store.project
  const out = [`Format ${p.w}x${p.h} ${p.fps}fps, Länge ${r(duration(p))}s, Abspielkopf ${r(store.time)}s, ausgewählt: ${store.sels.map(clipNo).join(',') || 'nichts'}`]
  let left = 60
  const vt = p.tracks.filter(t => t.kind === 'video')
  for (const t of p.tracks) {
    const cs = trackClips(p, t.id)
    if (!cs.length) continue
    out.push(t.main ? 'Hauptspur:' : t.kind === 'audio' ? `Tonspur ${t.name}:` : `Ebene ${vt.indexOf(t)}:`)
    for (const c of cs) {
      if (left-- < 0) { out.push(`… noch ${cs.length} weitere`); break }
      const m = mediaOf(p, c), x: string[] = []
      if (c.text) x.push(JSON.stringify(c.text.s.slice(0, 40)), c.text.font)
      if (c.gen) x.push(c.gen.type)
      if (c.shape) x.push(c.shape.type)
      if (c.speed !== 1) x.push(`Tempo ${r(c.speed)}`)
      if (c.curve) x.push('Kurve')
      if (c.reverse) x.push('rückwärts')
      if (c.mute) x.push('stumm')
      else if (isTimed(c) && m?.hasAudio) x.push(`vol ${r(val(c, 'vol', 0))}`)
      if (c.look) x.push('look ' + c.look.id)
      if (c.fx.length) x.push('fx ' + c.fx.map(f => f.type).join('+'))
      if (c.trans) x.push('trans ' + c.trans.id)
      const an = [c.ain, c.tin, c.aout, c.tout, c.aloop, c.tloop].filter(Boolean).map(a => a!.id)
      if (an.length) x.push('anim ' + an.join('+'))
      const pr = Object.entries(c.p).filter(([k, v]) => k !== 'vol' && v !== DEF_P[k]).map(([k, v]) => `${k.replace('g.', '')}=${r(v)}`)
      if (pr.length) x.push(pr.slice(0, 6).join(' '))
      if (Object.keys(c.kf).length) x.push('keys ' + Object.keys(c.kf).map(k => k.split(':').pop()).join('+'))
      out.push(`${clipNo(c)} ${c.kind} ${r(c.start)}-${r(end(c))} ${(c.name || '').slice(0, 24)} ${x.join(', ')}`)
    }
  }
  const b = projectBeats(p)
  if (b.length > 4) out.push(`Takt: ${Math.round(60 / ((b[b.length - 1] - b[0]) / (b.length - 1)))} BPM, erster Schlag ${r(b[0])}s`)
  const free = p.media.filter(m => !p.clips.some(c => c.media === m.id))
  if (free.length) out.push('Ungenutzte Dateien: ' + free.map(m => m.name).slice(0, 8).join(', '))
  return out.join('\n')
}
const names = (l: { id: string; n: string }[]) => l.map(x => (norm(x.n) === norm(x.id) ? x.id : `${x.id}=${x.n}`)).join(' ')
export const catalog = () => `fx: ${names(FX)}
style: ${names(STYLES)}
look: ${names(LOOKS)}
trans: ${names(TRANS)}
in/out: ${LAYER_ANIMS.map(a => a.id).join(' ')}; nur Text: ${TEXT_IN.map(a => a.id).join(' ')}
loop: ${LOOPS.map(a => a.id).join(' ')}; nur Text: ${TEXT_LOOP.map(a => a.id).join(' ')}
camera: ${names(MOVES)}
curve: ${CURVES.map(c => c.id).join(' ')}
text style: ${TEXTS.map(t => t.id).join(' ')}
font: ${FONTS.map(f => f[0]).join(', ')}
gen: ${GENS.map(g => g.id).join(' ')}
shape: ${Object.keys(SHAPES).join(' ')}
music: ${MUSIC.map(m => m.id).join(' ')}
sfx: ${SFX.map(m => m.id).join(' ')}
voice: ${VOICES.filter(v => v[0]).map(v => v[0]).join(' ')}
mask: ${MASKS.map(m => m[0]).join(' ')}
blend: ${BLENDS.map(m => m[0]).join(' ')}
ease: ${Object.keys(EASES).join(' ')}`
export { TEMPLATES, TLOOPMAP, uid, local }
