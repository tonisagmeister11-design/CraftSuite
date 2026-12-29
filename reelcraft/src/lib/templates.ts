// Project templates: complete timelines with placeholders, cut to the beat of the built-in music.
import { DEF_SHAPE, DEF_TEXT, duration, newClip, newProject, srcSpan, uid, type Clip, type MediaRef, type Project, type ShapeStyle, type TextStyle } from '../core/model'
import { synthInfo, MUSICMAP, SFXMAP } from '../core/synth'
import type { Ease } from '../core/ease'
import { applyMove, mkFx, mkGen, CURVES, type FxIn } from './presets'
import { partClip, textClips, type Part } from './texts'
import { sceneRef } from './scenes'

type Len = [string, number]
interface Shot {
  slot?: number; s?: number; tr?: [string, number]; fx?: FxIn[]; look?: string | [string, number]; loop?: string; in?: Len; out?: Len
  move?: string; curve?: string; p?: Record<string, number>; blur?: number; fit?: 'cover' | 'contain'; blend?: string; mask?: Clip['mask']
  kf?: Record<string, [number, number, Ease?][]>
}
export interface TemplateDef { id: string; n: string; cat: string; w: number; h: number; music: string; build: (b: Builder) => void; tip?: string }
export const TEMPLATE_CATS = ['Edits', 'Social', 'Reise & Leben', 'Party', 'Kino', 'YouTube', 'Business', 'Typo', 'Retro']

const synthMedia = (id: string): MediaRef => {
  const i = synthInfo(id)
  return { id: 'synth:' + id, name: i.name, type: 'audio', w: 0, h: 0, dur: i.dur, hasAudio: true, size: 0, synth: id, bpm: i.bpm, beats: i.beats }
}
export class Builder {
  p: Project
  bt: number // seconds per beat
  t = 0 // write position on the main track, in beats
  private n = 0
  private layers = new Map<number, string>()
  private lastSlots = 0
  constructor(d: TemplateDef) {
    this.p = newProject(d.w, d.h, 30, d.n)
    this.p.tracks = [{ id: 'v1', kind: 'video', name: 'Hauptspur', main: true }]
    this.bt = 60 / MUSICMAP[d.music].bpm
  }
  private layer(i: number) {
    let id = this.layers.get(i)
    if (!id) {
      id = 'v' + (i + 1)
      this.layers.set(i, id)
      this.p.tracks.push({ id, kind: 'video', name: `Ebene ${i + 1}` })
    }
    return id
  }
  /** A layer track where the clip fits; later tracks lie on top. */
  private place(c: Clip, min: number) {
    for (let i = min; ; i++) {
      const id = this.layer(i)
      if (!this.p.clips.some(x => x.track === id && x.start < c.start + c.dur - 1e-4 && x.start + x.dur > c.start + 1e-4)) { c.track = id; break }
    }
    this.p.clips.push(c)
    return c
  }
  private media(slot: number, s = slot) {
    const r = { ...sceneRef(s), id: `slot:${slot}:${s}`, name: `Platz ${slot + 1}` }
    if (!this.p.media.some(m => m.id === r.id)) this.p.media.push(r)
    return r.id
  }
  private mk(track: string, at: number, beats: number, o: Shot): Clip {
    const slot = o.slot ?? this.n++
    this.lastSlots = Math.max(this.lastSlots, slot + 1)
    this.n = Math.max(this.n, slot + 1)
    const c = newClip('image', track, at * this.bt, beats * this.bt, {
      media: this.media(slot, o.s ?? slot), slot, name: `Platz ${slot + 1}`, p: { ...o.p }, fit: o.fit ?? 'cover', blend: o.blend ?? 'normal', mask: o.mask,
      fx: (o.fx ?? []).map(([t, p]) => mkFx(t, p)), aloop: o.loop ? { id: o.loop, dur: 1 } : undefined,
      ain: o.in ? { id: o.in[0], dur: o.in[1] * this.bt } : undefined, aout: o.out ? { id: o.out[0], dur: o.out[1] * this.bt } : undefined,
      trans: o.tr ? { id: o.tr[0], dur: o.tr[1] * this.bt } : undefined,
      look: o.look ? (typeof o.look === 'string' ? { id: o.look, amt: 1 } : { id: o.look[0], amt: o.look[1] }) : undefined, blur: o.blur,
    })
    if (o.curve) { c.curve = structuredClone(CURVES.find(x => x.id === o.curve)!.c); c.curveId = o.curve }
    if (o.move) applyMove(c, o.move)
    for (const k in o.kf) c.kf[k] = o.kf[k].map(([t, v, e]) => ({ t: t * this.bt, v, e: e ?? 'smooth' }))
    return c
  }
  shot(beats: number, o: Shot = {}) {
    const c = this.mk('v1', this.t, beats, o)
    this.p.clips.push(c)
    this.t += beats
    return c
  }
  /** Several shots with the same length. */
  shots(n: number, beats: number, f: (i: number) => Shot = () => ({})) { for (let i = 0; i < n; i++) this.shot(beats, f(i)) }
  pic(at: number, beats: number, o: Shot = {}) { return this.place(this.mk('', at, beats, o), 1) }
  /** Background on the main track. */
  back(beats: number, type: string, p?: Record<string, number | string>, o: Shot = {}) {
    const c = newClip('gen', 'v1', this.t * this.bt, beats * this.bt, { gen: mkGen(type, p), trans: o.tr ? { id: o.tr[0], dur: o.tr[1] * this.bt } : undefined, fx: (o.fx ?? []).map(([t, q]) => mkFx(t, q)) })
    this.p.clips.push(c)
    this.t += beats
    return c
  }
  over(at: number, beats: number, type: string, p?: Record<string, number | string>, blend?: string, op = 1) {
    const g = mkGen(type, p)
    const c = newClip('gen', '', at * this.bt, beats * this.bt, { gen: g, p: { op }, blend: blend ?? GB[type] ?? 'normal' })
    return this.place(c, 2)
  }
  /** Effects over everything below. */
  all(at: number, beats: number, fx: FxIn[], look?: [string, number]) {
    return this.place(newClip('adjust', '', at * this.bt, beats * this.bt, { fx: fx.map(([t, p]) => mkFx(t, p)), look: look ? { id: look[0], amt: look[1] } : undefined, name: 'Einstellungsebene' }), 2)
  }
  txt(at: number, beats: number, x: Part & { t: Partial<TextStyle> }) { return this.place(partClip(x, '', at * this.bt, beats * this.bt), 3) }
  sh(at: number, beats: number, sh: Partial<ShapeStyle>, x: Part = {}) { return this.place(partClip({ ...x, sh }, '', at * this.bt, beats * this.bt), 3) }
  title(id: string, at: number, beats: number, ...lines: string[]) { for (const c of textClips(id, at * this.bt, beats * this.bt, lines)) this.place(c, 3) }
  sfx(id: string, at: number, vol = 0.7) {
    const m = synthMedia('s:' + id)
    if (!this.p.media.some(x => x.id === m.id)) this.p.media.push(m)
    let i = 2, tr = ''
    for (; ; i++) {
      tr = 'a' + i
      if (!this.p.tracks.some(t => t.id === tr)) this.p.tracks.push({ id: tr, kind: 'audio', name: `Ton ${i}` })
      if (!this.p.clips.some(c => c.track === tr && c.start < at * this.bt + m.dur && c.start + c.dur > at * this.bt)) break
    }
    this.p.clips.push(newClip('audio', tr, Math.max(0, at * this.bt), m.dur, { media: m.id, name: m.name, p: { vol } }))
  }
  finish(music: string, from = 0): Project {
    const p = this.p, d = duration(p)
    // Sound effects never make the video longer than the picture.
    const pic = p.clips.filter(c => c.kind !== 'audio').reduce((m, c) => Math.max(m, c.start + c.dur), 0)
    for (const c of p.clips) if (c.kind === 'audio' && c.start + c.dur > pic) c.dur = Math.max(0.05, pic - c.start)
    p.clips = p.clips.filter(c => c.start < pic - 0.04)
    const m = synthMedia('m:' + music)
    p.media.push(m)
    p.tracks = [...p.tracks.filter(t => t.kind === 'video').sort((a, b) => +a.id.slice(1) - +b.id.slice(1)), { id: 'a1', kind: 'audio', name: 'Musik' }, ...p.tracks.filter(t => t.kind === 'audio')]
    const start = from * this.bt
    p.clips.push(newClip('audio', 'a1', 0, Math.min(m.dur - start, Math.min(d, pic)), { media: m.id, name: m.name, in: start, p: { vol: 0.85 }, fadeOut: 0.8 }))
    return p
  }
}
const GB: Record<string, string> = {}
import { GENS } from '../gl/gens'
for (const g of GENS) if (g.blend) GB[g.id] = g.blend

const V: [number, number] = [1080, 1920], H: [number, number] = [1920, 1080], Q: [number, number] = [1080, 1080], F: [number, number] = [1080, 1350]
const D = (id: string, n: string, cat: string, [w, h]: [number, number], music: string, build: (b: Builder) => void, tip?: string): TemplateDef => ({ id, n, cat, w, h, music, build, tip })
const t = (s: string, font: string, size: number, o: Partial<TextStyle> = {}) => ({ s, font, size, ...o })

export const TEMPLATES: TemplateDef[] = [
  D('drift', 'Mitternachts-Drift', 'Edits', V, 'phonk', b => {
    b.shot(8, { s: 5, look: 'phonk', move: 'zin', fx: [['vign']] })
    b.title('glitcht', 1, 6, 'MITTERNACHT')
    b.sfx('riser', 4, 0.5)
    b.shots(4, 2, i => ({ look: 'phonk', tr: ['punch', 0.8], move: ['crash', 'dutch', 'crash', 'zout'][i], fx: [['beatShake', { amt: 0.5 }]] }))
    b.shots(8, 1, i => ({ slot: [0, 2, 1, 3, 4, 0, 2, 4][i], look: 'phonk', tr: i % 2 ? ['glitch', 0.4] : ['flash', 0.4], move: i % 2 ? 'punch3' : 'zout' }))
    b.shot(8, { slot: 5, s: 1, look: 'phonk', tr: ['shatter', 1.4], move: 'stepin' })
    b.all(8, 24, [['beatZoom', { amt: 0.5 }], ['beatRgb', { amt: 0.5 }], ['grain', { amt: 0.12 }]])
    b.sfx('impact', 8); b.sfx('drop', 24, 0.5)
    b.txt(24, 7, { t: t('DRIFT', 'Anton', 0.32), in: ['tslam', 0.5], fx: [['beatSlice', { amt: 0.6 }]], out: ['tfade', 0.4] })
  }, 'Autos, Sport, Nacht'),
  D('montagem', 'Montagem', 'Edits', V, 'montagem', b => {
    b.shots(4, 2, i => ({ look: 'crisp', tr: i ? ['whipL', 0.7] : undefined, loop: 'beat' }))
    b.shots(8, 1, i => ({ slot: (i * 3) % 4, look: i % 2 ? 'cyber' : 'crisp', tr: ['flash', 0.3], move: ['dutch', 'punch3', 'zout', 'zin'][i % 4] }))
    b.shots(4, 2, i => ({ slot: 4 + i, look: 'cyber', tr: [['whipU', 'whipD', 'spin', 'zin'][i], 0.8] }))
    b.shot(4, { slot: 0, look: 'cyber', tr: ['rgbt', 1], move: 'crash' })
    b.all(8, 20, [['beatHue', { amt: 0.35 }], ['beatShake', { amt: 0.4 }]])
    b.txt(0, 8, { t: t('MON\nTA\nGEM', 'Dela Gothic One', 0.2, { lh: 0.95, color: '#d8ff3d' }), in: ['tdrop', 0.8], loop: 'beat', blend: 'diff', out: ['tfade', 0.3] })
    b.over(16, 8, 'speed', { size: 0.5 }); b.sfx('whoosh', 15); b.sfx('drop', 16, 0.5)
  }, 'Sport, Tanz, Fußball'),
  D('velocity', 'Velocity', 'Edits', V, 'hyper', b => {
    b.shot(8, { curve: 'velocity', look: 'pop', fx: [['beatBlur', { amt: 0.5 }]] })
    b.shot(8, { curve: 'velocity', look: 'pop', tr: ['zin', 1], fx: [['beatRgb', { amt: 0.5 }]] })
    b.shot(8, { curve: 'bullet', look: 'candy', tr: ['spin', 1], fx: [['glow', { amt: 0.6 }], ['beatZoom']] })
    b.shot(8, { curve: 'velocity', look: 'candy', tr: ['whipR', 1], fx: [['beatShake', { amt: 0.4 }]] })
    b.over(0, 32, 'dust'); b.title('hook', 0.5, 5, 'WARTE AUF\nDEN DROP'); b.sfx('riser', 4, 0.4); b.sfx('impact', 16, 0.6)
  }, 'Vier Videos mit Bewegung'),
  D('anime', 'Anime-Edit', 'Edits', V, 'hyper', b => {
    b.shots(3, 4, i => ({ look: 'crisp', tr: i ? ['smear', 0.9] : undefined, move: ['crash', 'panr', 'stepin'][i], fx: [['glow', { amt: 0.6 }]] }))
    b.shots(12, 1, i => ({ slot: [3, 0, 4, 1, 5, 2, 3, 4, 0, 5, 1, 2][i], look: 'crisp', tr: [['flash', 'zin', 'ripplet', 'glitch'][i % 4], 0.35], fx: i % 4 === 3 ? [['invert']] : [['beatZoom', { amt: 0.6 }]] }))
    b.shot(8, { slot: 5, s: 4, look: 'ice', tr: ['shatter', 1.3], move: 'zin', fx: [['rays', { amt: 0.6 }]] })
    b.over(4, 8, 'speed'); b.over(12, 12, 'embers', { c1: '#7fd0ff' }); b.sfx('impact', 12); b.sfx('swish', 4)
    b.txt(24.5, 7, { t: t('最後', 'Dela Gothic One', 0.36, { color: '#ffffff' }), ain: ['slam', 0.5], blend: 'diff', aout: ['blur', 0.5] })
  }),
  D('jersey', 'Sprung im Takt', 'Edits', V, 'jersey', b => {
    b.shots(16, 2, i => ({ slot: i % 8, look: i % 3 ? 'pop' : 'bw', move: ['zout', 'dutch', 'punch3', 'panl'][i % 4], tr: i ? [['slide3', 'pushL', 'pushU', 'roll'][i % 4], 0.6] : undefined }))
    b.all(0, 32, [['beatZoom', { amt: 0.45 }]]); b.title('stack', 0, 7, 'JUMP', 'JUMP', 'JUMP'); b.sfx('clapS', 8)
  }, 'Acht schnelle Bilder'),
  // Social
  D('hook', 'Hook & Auflösung', 'Social', V, 'house', b => {
    b.shot(8, { move: 'zin', look: 'clean' }); b.shot(8, { tr: ['whipL', 0.8], move: 'stepin', look: 'clean' }); b.shot(8, { tr: ['circle', 1], look: 'pop', loop: 'kenburns' })
    b.title('hook', 0.3, 7, 'DAS HÄTTE ICH\nFRÜHER WISSEN\nMÜSSEN'); b.title('subhl', 8.5, 7, 'Schritt eins ist ganz einfach'); b.title('subhl', 16.5, 4, 'und so sieht es aus'); b.title('follow', 20, 4)
    b.sfx('whoosh', 7.6); b.sfx('ding', 16); b.sfx('pop', 20)
  }, 'Tipps und Tutorials'),
  D('top5', 'Top 5', 'Social', V, 'trap', b => {
    const names = ['Platz fünf', 'Platz vier', 'Platz drei', 'Platz zwei', 'Platz eins']
    b.shots(5, 8, i => ({ look: 'crisp', tr: i ? ['whipU', 1] : undefined, loop: 'kenburns' }))
    names.forEach((n, i) => { b.title('bignum', i * 8 + 0.4, 7, String(5 - i), n); b.sfx(i === 4 ? 'success' : 'impact', i * 8, 0.6) })
    b.over(32, 8, 'confetti')
  }, 'Ranglisten'),
  D('vorher', 'Vorher / Nachher', 'Social', V, 'house', b => {
    b.shot(8, { look: ['faded', 0.8] })
    b.pic(4, 12, { slot: 1, look: 'pop', mask: { type: 'linear', x: 0, y: 0, w: 1, h: 1, soft: 0 }, in: ['left', 1.6] }).mask = undefined
    b.shot(8, { slot: 1, look: 'pop' })
    b.title('slab', 0.5, 3.5, 'VORHER'); b.title('slab', 6, 8, 'NACHHER'); b.sfx('whooshlow', 3.6); b.sfx('success', 5.6, 0.6); b.over(5, 11, 'confetti', { num: 0.35 })
  }, 'Umbau, Training, Make-up'),
  D('meme', 'Meme', 'Social', Q, 'montagem', b => {
    b.shot(8); b.shot(8, { slot: 0, tr: ['punch', 0.5], move: 'crash', fx: [['beatShake', { amt: 0.7 }], ['sharp']], look: ['hdr', 1] })
    for (const [s, y] of [['ICH: NUR NOCH EINE FOLGE', -0.4], ['AUCH ICH UM 4 UHR FRÜH', 0.4]] as [string, number][]) b.txt(0, 16, { t: t(s, 'Anton', 0.078, { stroke: '#000000', strokeW: 0.03 }), p: { y } })
    b.over(8, 8, 'speed', { size: 0.4 }); b.sfx('boom', 8); b.sfx('scratch', 7)
  }),
  D('frage', 'Frag mich was', 'Social', V, 'lofi', b => {
    b.shot(8, { look: 'peach', loop: 'kenburns', fx: [['blur', { rad: 0.35 }]] }); b.shot(8, { look: 'peach', tr: ['cover', 1], loop: 'float', p: { scale: 1.08 } })
    b.title('comment', 0.3, 7, 'Was hörst du\ngerade so?'); b.title('subkara', 8.5, 7, 'ALSO DAS IST EINE GUTE FRAGE'); b.sfx('pop', 0.3)
  }),
  D('rezept', 'Rezept', 'Social', V, 'house', b => {
    b.shot(4, { s: 6, look: 'pop', move: 'zin' }); b.shots(4, 6, i => ({ s: 6 + i, look: 'pop', tr: [['pushL', 'circle', 'pushU', 'cover'][i], 0.8], loop: 'kenburns' })); b.shot(6, { slot: 0, look: 'golden', tr: ['inkt', 1.2], fx: [['rays', { amt: 0.4 }]] })
    b.title('sticker', 0.3, 3.6, 'Pasta in\n10 Minuten')
    ;['1. Wasser kochen', '2. Knoblauch anbraten', '3. Alles mischen', '4. Käse drüber'].forEach((s, i) => { b.txt(4.4 + i * 6, 5.2, { t: t(s, 'Montserrat', 0.075, { bg: '#ffffff', color: '#141213', bgR: 0.3 }), p: { y: 0.3 }, ain: ['pop', 0.4], aout: ['fade', 0.2] }); b.sfx('pop', 4.4 + i * 6, 0.5) })
    b.title('hand', 28.5, 5, 'guten Hunger'); b.sfx('ding', 28)
  }),
  // Reise & Leben
  D('reise', 'Fernweh', 'Reise & Leben', V, 'house', b => {
    b.shot(8, { s: 3, look: 'golden', move: 'zout' }); b.title('place', 1, 6.5, 'LISSABON', '38.72° N  9.13° W')
    b.shots(8, 2, i => ({ s: i, look: 'golden', tr: [['whipL', 'whipR', 'zin', 'whipU', 'whipL', 'zout', 'whipR', 'spin'][i], 0.9], move: ['panr', 'panl', 'zin', 'panu'][i % 4] }))
    b.shot(8, { slot: 0, look: 'golden', tr: ['leakt', 1.6], move: 'zin' }); b.over(0, 32, 'leakG', undefined, undefined, 0.5); b.title('elegant', 25, 6.5, 'bis bald'); for (const x of [8, 12, 16, 20]) b.sfx('swish', x - 0.2, 0.5)
  }, 'Neun Fotos oder Videos'),
  D('sommer', 'Sommer auf Film', 'Reise & Leben', F, 'lofi', b => {
    b.back(32, 'paper', { c1: '#f3e4cb' })
    for (let i = 0; i < 6; i++) {
      const c = b.pic(i * 4 + 0.5, 31.5 - i * 4, { look: 'polar', p: { scale: 0.56, rot: [-7, 6, -3, 8, -9, 3][i], x: [-0.14, 0.15, -0.1, 0.12, -0.05, 0.02][i], y: [-0.2, -0.12, 0.14, 0.2, -0.02, 0.02][i] }, in: ['drop', 1.6], fx: [['outline', { col: '#ffffff' }], ['shadow']] })
      c.name = `Foto ${i + 1}`; b.sfx('shutter', i * 4 + 0.5, 0.6)
    }
    b.title('hand', 25, 7, 'unser Sommer'); b.all(0, 32, [['grain', { amt: 0.15 }]])
  }, 'Fotos als Sofortbilder'),
  D('vlog', 'Ein Tag mit mir', 'Reise & Leben', V, 'lofi', b => {
    b.shots(6, 4, i => ({ look: 'mocha', tr: i ? ['fade', 1] : undefined, loop: ['kenburns', 'panl', 'panr'][i % 3] }))
    ;['07:30', '09:00', '12:15', '16:40', '19:00', '23:10'].forEach((s, i) => b.txt(i * 4 + 0.3, 3.4, { t: t(s, 'Major Mono Display', 0.07, { shadow: '#000000', shadowB: 0.3 }), p: { x: -0.26, y: -0.36 }, in: ['type', 0.5], out: ['tfade', 0.2] }))
    b.title('softglow', 0.6, 3.2, 'mein Tag')
  }),
  D('liebe', 'Für dich', 'Reise & Leben', V, 'ambient', b => {
    b.shots(5, 4, i => ({ look: 'dreamy', tr: i ? [['heart', 'fade', 'leakt', 'blurf'][i % 4], 1.4] : undefined, loop: i % 2 ? 'kenburnso' : 'kenburns' }))
    b.over(0, 20, 'hearts', { num: 0.3 }); b.over(0, 20, 'bokeh', undefined, undefined, 0.6); b.title('elegant', 0.5, 3.4, 'Für dich'); b.title('softglow', 16.3, 3.6, 'für immer'); b.sfx('heart', 0, 0.6); b.sfx('heart', 2, 0.6)
  }, 'Jahrestag, Hochzeit'),
  D('geburtstag', 'Geburtstag', 'Reise & Leben', V, 'chip', b => {
    b.back(8, 'sun', { c1: '#ff5fa2', c2: '#ffc83d', spd: 0.6 }); b.shots(6, 4, i => ({ look: 'candy', tr: [['star', 'circle', 'diamond', 'heart', 'hexa', 'clock'][i], 1], loop: 'beat' })); b.back(8, 'sun', { c1: '#4c7dff', c2: '#1fe0c0', spd: -0.6 }, { tr: ['circle', 1] })
    b.title('bubble', 0.3, 7.5, 'Happy\nBirthday!'); b.over(0, 40, 'confetti'); b.title('rainbow', 32.4, 7.5, 'FEIER DICH'); b.sfx('success', 0); b.sfx('clapS', 32)
  }),
  D('polaroidwand', 'Erinnerungswand', 'Reise & Leben', H, 'ambient', b => {
    b.back(24, 'mesh', { c1: '#c98f6b', c2: '#3b2a3a', c3: '#f0d2a8', spd: 0.3 })
    for (let i = 0; i < 8; i++) b.pic(1 + i, 23 - i, { p: { scale: 0.32, x: -0.36 + (i % 4) * 0.24, y: i < 4 ? -0.21 : 0.22, rot: [-4, 3, -2, 5, 4, -5, 2, -3][i] }, in: ['rise', 1], loop: 'float', fx: [['outline', { col: '#ffffff' }], ['shadow']] })
    b.title('elegant', 12, 11, 'Erinnerungen'); b.over(0, 24, 'dust')
  }, 'Acht Fotos im Querformat'),
  // Party
  D('club', 'Neon Club', 'Party', V, 'techno', b => {
    b.shots(4, 4, i => ({ s: 7 + i, look: 'cyber', tr: i ? ['rgbt', 0.8] : undefined, move: ['zin', 'dutch', 'zout', 'crash'][i] })); b.shots(8, 2, i => ({ slot: i % 4, look: 'cyber', tr: ['glitch', 0.5], fx: [[['mirrorX', 'kaleido', 'tile', 'rgb'][i % 4]]] }))
    b.all(0, 32, [['beatHue', { amt: 0.5 }], ['beatRgb', { amt: 0.6 }], ['glow', { amt: 0.6 }]]); b.title('neonc', 0.5, 7, 'NACHTSCHICHT'); b.txt(16, 16, { t: t('SA  23 UHR\nHAUPTBAHNHOF', 'Orbitron', 0.085), p: { y: 0.28 }, in: ['thack', 0.8], fx: [['neon', { col: '#ff3ea5' }]] }); b.sfx('riser', 12, 0.4)
  }, 'Flyer, Aftermovie'),
  D('festival', 'Aftermovie', 'Party', H, 'house', b => {
    b.shot(8, { s: 7, look: 'sunset', move: 'zin' }); b.title('trailer', 1, 6.5, 'EIN WOCHENENDE'); b.shots(8, 2, i => ({ s: i, look: 'sunset', tr: [['whipL', 'flash', 'zin', 'whipR'][i % 4], 0.8], loop: 'beat' })); b.shots(8, 1, i => ({ slot: i, look: 'sunset', tr: ['flash', 0.3] })); b.shot(8, { slot: 0, look: 'golden', tr: ['leakt', 1.5], move: 'zout' })
    b.over(8, 24, 'leakG', undefined, undefined, 0.6); b.sfx('riser', 4, 0.5); b.sfx('drop', 8, 0.5); b.title('poster', 32.5, 7, 'BIS\nNÄCHSTES JAHR')
  }),
  D('visual', 'Musik-Visualizer', 'Party', Q, 'synthwave', b => {
    b.shot(48, { s: 1, look: 'cyber', loop: 'breathe', fx: [['blur', { rad: 0.5 }]], p: { scale: 1.15 } }); b.over(0, 48, 'ring', { size: 0.3, amt: 0.6 })
    const c = b.pic(0, 48, { slot: 0, s: 1, p: { scale: 0.5 }, mask: { type: 'ellipse', x: 0, y: 0, w: 1, h: 1, soft: 0.004 }, loop: 'beat' }); c.name = 'Cover'
    b.txt(0, 48, { t: t('Songtitel', 'Montserrat', 0.06), p: { y: 0.38 } }); b.txt(0, 48, { t: t('Künstler', 'Instrument Sans', 0.036, { color: '#ffffffb0' }), p: { y: 0.435 } }); b.all(0, 48, [['beatZoom', { amt: 0.2 }], ['glow', { amt: 0.4 }]])
  }, 'Tausche die Musik gegen deinen Song'),
  // Kino
  D('trailer', 'Kino-Trailer', 'Kino', H, 'epic', b => {
    b.shot(8, { s: 3, look: 'teal', move: 'zin', tr: ['black', 2] }); b.back(4, 'solid', { c1: '#000000' }, { tr: ['black', 1] }); b.shots(3, 4, i => ({ s: i, look: 'teal', tr: ['black', 1], move: 'panl' })); b.back(4, 'solid', { c1: '#000000' }, { tr: ['black', 1] }); b.shots(12, 1, i => ({ slot: i % 4, look: 'teal', tr: ['flash', 0.25], move: i % 2 ? 'zin' : 'zout' })); b.back(8, 'solid', { c1: '#000000' })
    b.title('trailer', 8.2, 3.6, 'IN EINER WELT'); b.title('trailer', 24.2, 3.6, 'OHNE KAFFEE'); b.title('cinema', 40.3, 7.5, 'MONTAG'); b.over(40, 8, 'embers'); b.all(0, 48, [['bars'], ['grain', { amt: 0.12 }]]); b.sfx('boom', 8); b.sfx('boom', 24); b.sfx('riser', 34, 0.5); b.sfx('impact', 40)
  }, 'Macht aus allem ein Epos'),
  D('kurzfilm', 'Kurzfilm-Anfang', 'Kino', H, 'ambient', b => {
    b.back(4, 'solid', { c1: '#000000' }); b.shots(3, 6, i => ({ s: i + 2, look: 'fjord', tr: ['black', 1.6], loop: i % 2 ? 'panr' : 'kenburns' })); b.title('minimal', 0.4, 3.2, 'ein Film von dir'); b.title('chapter', 5, 5, 'KAPITEL 01', 'Der Anfang'); b.title('subyellow', 12, 4.5, '— Hast du das gehört?'); b.title('cinema', 16.5, 5.3, 'STILLE'); b.all(0, 22, [['bars'], ['grain', { amt: 0.15 }], ['vign', { amt: 0.3 }]])
  }),
  D('horror', 'Gefundene Aufnahme', 'Kino', H, 'ambient', b => {
    b.shots(4, 5, i => ({ s: [3, 1, 0, 7][i], look: 'horror', tr: i ? ['vhst', 0.7] : undefined, loop: 'shake' })); b.back(4, 'noise', undefined, { tr: ['tv', 1] }); b.all(0, 24, [['handheld', { amt: 0.7 }], ['vhs', { amt: 0.7 }], ['vign', { amt: 0.8 }]]); b.txt(0, 20, { t: t('REC ●  02:47:13', 'Press Start 2P', 0.035, { color: '#ffffff' }), p: { x: -0.3, y: -0.4 }, loop: 'flick' }); b.title('glitcht', 20.3, 3.6, 'SIGNAL VERLOREN'); b.sfx('static', 19.6); b.sfx('heart', 10); b.sfx('heart', 12); b.sfx('boom', 15)
  }),
  // YouTube
  D('ytintro', 'Kanal-Intro', 'YouTube', H, 'hyper', b => {
    b.back(4, 'stripes', { c1: '#ff4a1c', c2: '#141213', spd: 1.5 }); b.shot(2, { tr: ['punch', 0.6], move: 'crash' }); b.shot(2, { tr: ['whipL', 0.6], move: 'dutch' }); b.shot(2, { tr: ['whipR', 0.6] }); b.shot(2, { tr: ['zin', 0.6] }); b.back(8, 'sun', { c1: '#ff4a1c', c2: '#ffc83d', spd: 1 }, { tr: ['circle', 1] })
    b.txt(0, 4, { t: t('3 2 1', 'Dela Gothic One', 0.4), loop: 'words' }); b.txt(12.3, 7.5, { t: t('DEIN KANAL', 'Dela Gothic One', 0.2, { color: '#ffffff', stroke: '#141213', strokeW: 0.04, shadow: '#141213', shadowX: 0.05, shadowY: 0.06 }), in: ['tpop', 0.6], loop: 'beat' }); b.over(12, 8, 'confetti', { num: 0.4 }); b.sfx('impact', 4); b.sfx('success', 12)
  }),
  D('gaming', 'Gaming-Montage', 'YouTube', H, 'dnb', b => {
    b.shots(4, 4, i => ({ look: 'hdr', tr: i ? ['glitch', 0.7] : undefined, curve: 'hero', move: 'zin' })); b.shots(16, 2, i => ({ slot: i % 8, look: 'hdr', tr: [['flash', 'rgbt', 'pixt', 'whipL'][i % 4], 0.6], move: i % 2 ? 'crash' : undefined }))
    b.title('arcade', 0.4, 7, 'PLAYER ONE'); b.all(16, 32, [['beatRgb', { amt: 0.6 }], ['beatShake', { amt: 0.45 }]]); b.txt(16, 6, { t: t('ACE!', 'Bangers', 0.3, { color: '#ffe14a', stroke: '#141213', strokeW: 0.03 }), ain: ['slam', 0.4], aloop: 'wiggle', aout: ['pop', 0.3] }); b.sfx('coin', 0.4); b.sfx('impact', 16); b.sfx('laser', 24, 0.5)
  }),
  D('endcard', 'Endcard', 'YouTube', H, 'lofi', b => {
    b.back(28, 'mesh', { c1: '#4c7dff', c2: '#1a1030', c3: '#ff5fa2', spd: 0.5 }); b.txt(0, 28, { t: t('Danke fürs Zuschauen!', 'Montserrat', 0.1), p: { y: -0.34 }, in: ['wup', 0.8] })
    for (const [x, i] of [[-0.24, 0], [0.24, 1]]) { b.sh(0.5, 27.5, { type: 'rect', fill: '#00000055', stroke: '#ffffff', strokeW: 0.008, w: 0.74, h: 0.42, radius: 0.08 }, { p: { x, y: 0.06 }, ain: ['pop', 0.6] }); b.txt(1, 27, { t: t(['Nächstes Video', 'Empfehlung'][i], 'Instrument Sans', 0.045), p: { x, y: 0.33 }, in: ['tfade', 0.6] }) }
    b.over(0, 28, 'dust')
  }, 'Platz für zwei Videos'),
  D('podcast', 'Podcast-Clip', 'YouTube', V, 'lofi', b => {
    b.back(32, 'gradient', { c1: '#241a3a', c2: '#ff4a1c', spd: 0.1, ang: 200 }); const c = b.pic(0, 32, { s: 4, p: { scale: 0.72, y: -0.12, round: 0.12 }, loop: 'breathe' }); c.fit = 'cover'; c.p.ct = 0.12; c.p.cb = 0.12
    b.over(0, 32, 'spectrum', { num: 40, amt: 0.16, c1: '#ff4a1c', c2: '#ffc83d' }); b.title('subhl', 0.5, 15, 'das ist der eine Satz den sich jeder merkt'); b.title('subhl', 16, 15, 'hier kommt dein zweiter Satz hin'); b.txt(0, 32, { t: t('FOLGE 12', 'Montserrat', 0.045, { bg: '#ffffff', color: '#141213', bgR: 0.5, bgPad: 0.5 }), p: { y: -0.42 } })
  }, 'Tausche die Musik gegen deine Aufnahme'),
  // Business
  D('produkt', 'Produkt-Drop', 'Business', V, 'techno', b => {
    b.back(4, 'solid', { c1: '#ff4a1c' }); b.shots(3, 4, i => ({ s: 6, slot: i, tr: [['circle', 'diamond', 'bars'][i], 0.9], move: ['orbit', 'zin', 'tiltin'][i] })); b.shot(8, { slot: 0, s: 6, tr: ['punch', 0.7], loop: 'breathe', look: 'crisp' })
    b.txt(0, 4, { t: t('ES IST DA', 'Anton', 0.26, { color: '#141213' }), in: ['wslam', 0.6] }); ;['LEICHTER', 'SCHNELLER', 'SCHÖNER'].forEach((s, i) => { b.txt(4.2 + i * 4, 3.6, { t: t(s, 'Archivo Black', 0.13), p: { y: 0.33 }, in: ['mask', 0.6], out: ['tfade', 0.2] }); b.sfx('whoosh', 3.6 + i * 4, 0.5) }); b.title('price', 16.5, 7.5, 'AB\n49 €'); b.sfx('impact', 16)
  }),
  D('immo', 'Rundgang', 'Business', H, 'house', b => {
    const n = ['Wohnzimmer', 'Küche', 'Schlafzimmer', 'Terrasse']
    b.shot(8, { look: 'clean', loop: 'kenburns' }); b.shots(4, 6, i => ({ look: 'clean', tr: [['door', 'pushL', 'cover', 'pushU'][i], 1.2], loop: i % 2 ? 'panl' : 'panr' })); b.title('chapter', 0.6, 7, 'ZU VERMIETEN', 'Altbau am Park'); n.forEach((s, i) => b.txt(8.8 + i * 6, 4.8, { t: t(s, 'Playfair Display', 0.075, { bg: '#141213cc', bgPad: 0.5, bgR: 0 }), p: { x: -0.3, y: 0.34 }, ain: ['right', 0.6], aout: ['fade', 0.2] }))
  }, 'Wohnung, Laden, Hotel'),
  D('news', 'Eilmeldung', 'Business', H, 'epic', b => {
    b.back(3, 'gradient', { c1: '#d0021b', c2: '#3a0008', spd: 0.4 }); b.shots(3, 7, i => ({ look: 'crisp', tr: i ? ['pushL', 0.8] : ['wipeD', 0.8], loop: 'kenburns' })); b.txt(0, 3, { t: t('EILMELDUNG', 'Oswald', 0.24), in: ['tslide', 0.5] }); for (let i = 0; i < 3; i++) b.title('breaking', 3.5 + i * 7, 6.4, 'LIVE', ['Katze besetzt Schreibtisch', 'Experten sind ratlos', 'Futter soll Lage entspannen'][i]); b.sfx('impact', 0)
  }),
  D('zahlen', 'Zahlen, bitte', 'Business', V, 'house', b => {
    const c = ['#4c7dff', '#1fb5a8', '#ff5fa2']
    c.forEach((k, i) => b.back(8, 'solid', { c1: k }, i ? { tr: ['pushU', 1] } : {})); b.shot(6, { tr: ['circle', 1], look: 'clean', loop: 'kenburns' })
    ;[['+128 %', 'mehr Reichweite'], ['24.000', 'neue Fans'], ['4,9 ★', 'im Schnitt']].forEach(([a, s], i) => { b.txt(i * 8 + 0.4, 7.2, { t: t(a, 'Dela Gothic One', 0.22), p: { y: -0.05 }, in: ['tpop', 0.6], out: ['tfade', 0.2] }); b.txt(i * 8 + 1, 6.6, { t: t(s, 'Montserrat', 0.075), p: { y: 0.09 }, in: ['wup', 0.6], out: ['tfade', 0.2] }); b.sh(i * 8 + 0.6, 7, { type: 'bar', fill: '#ffffff', w: 0.7, h: 0.035 }, { p: { y: 0.17 }, ain: ['stretchx', 0.8] }); b.sfx('pop', i * 8 + 0.4) }); b.title('hook', 24.5, 5.5, 'DANKE\nEUCH ALLEN')
  }, 'Jahresrückblick, Erfolge'),
  // Typo
  D('kinetic', 'Wörter mit Wucht', 'Typo', V, 'montagem', b => {
    const words: [string, string, string, string][] = [['DU', '#ff4a1c', '#141213', 'tslam'], ['HAST', '#141213', '#f6f1ea', 'mask'], ['GENAU', '#ffc83d', '#141213', 'telastic'], ['DIESEN', '#4c7dff', '#ffffff', 'tslide'], ['EINEN', '#f6f1ea', '#ff4a1c', 'tturn'], ['MOMENT', '#141213', '#d8ff3d', 'tscatter']]
    for (let r = 0; r < 2; r++) words.forEach(([w, bg, c, a], i) => { b.back(2, 'solid', { c1: bg }, i || r ? { tr: [['pushU', 'pushL', 'circle', 'slide3'][i % 4], 0.35] } : {}); b.txt(r * 12 + i * 2, 2, { t: t(r ? [w, 'NUTZ', 'IHN', 'JETZT', 'SOFORT', 'LOS'][i] || w : w, ['Anton', 'Dela Gothic One', 'Archivo Black'][i % 3], i % 3 ? 0.21 : 0.36, { color: c }), in: [a, 0.4], loop: 'beat' }) }); b.all(0, 24, [['beatZoom', { amt: 0.3 }]])
  }, 'Braucht keine Medien'),
  D('zitat', 'Zitat', 'Typo', F, 'ambient', b => {
    b.shot(16, { s: 3, look: 'mocha', loop: 'kenburns', fx: [['blur', { rad: 0.25 }], ['vign', { amt: 0.5 }]] }); b.txt(0.5, 15, { t: t('Wer nie losgeht,\nkommt auch\nnirgends an.', 'Playfair Display', 0.1, { lh: 1.25 }), in: ['wup', 2.4], out: ['tfade', 0.8] }); b.txt(5, 10.5, { t: t('unbekannt', 'Instrument Sans', 0.04), p: { y: 0.24 }, in: ['tfade', 1], out: ['tfade', 0.8] }); b.over(0, 16, 'dust')
  }),
  D('lyrics', 'Lyrics', 'Typo', V, 'synthwave', b => {
    b.back(32, 'synth'); ;['Lichter ziehen vorbei', 'und die Nacht ist noch jung', 'wir fahren ohne Ziel', 'bis der Morgen uns findet'].forEach((s, i) => b.txt(i * 8, 7.8, { t: t(s, 'Montserrat', 0.105, { hl: '#ffc83d', hlMode: 'word', lh: 1.15 }), p: { y: -0.22 }, in: ['wup', 0.8], out: ['tfade', 0.3], fx: [['neon', { col: '#ff3ea5', amt: 0.8 }]] })); b.all(0, 32, [['beatZoom', { amt: 0.15 }], ['scanl', { amt: 0.15 }]])
  }, 'Tausche Text und Song'),
  // Retro
  D('vhs', 'Kassette von 1996', 'Retro', [1440, 1080], 'synthwave', b => {
    b.back(2, 'noise'); b.shots(5, 5, i => ({ look: 'dv', tr: i ? ['vhst', 0.8] : ['tv', 0.8], loop: 'kenburns' })); b.back(2, 'noise', undefined, { tr: ['vhst', 0.8] }); b.all(0, 29, [['vhs'], ['crt', { amt: 0.4 }]]); b.title('vhs', 0, 27, 'PLAY >\n14. JUL 1996'); b.sfx('static', 0, 0.5); b.sfx('static', 27, 0.5)
  }),
  D('level', 'Level 1', 'Retro', H, 'chip', b => {
    b.back(8, 'checker', { c1: '#2b1a8f', c2: '#141213', amt: 0 }); b.shots(6, 4, i => ({ look: 'pop', tr: ['pixt', 1], fx: [['pixel', { size: 26 }]] })); b.back(8, 'solid', { c1: '#141213' }, { tr: ['pixt', 1] }); b.title('pixel', 0.2, 7.6, 'START DRÜCKEN'); b.title('arcade', 32.4, 7.5, 'GAME OVER'); b.all(0, 40, [['scanl', { amt: 0.3 }]]); for (let i = 0; i < 6; i++) b.sfx('coin', 8 + i * 4, 0.4)
  }),
  D('stumm', 'Stummfilm', 'Retro', [1440, 1080], 'epic', b => {
    b.back(4.5, 'leader', { num: 3 }); b.shot(6, { look: 'noir', tr: ['iris', 1] }); b.back(4, 'solid', { c1: '#0c0a08' }, { tr: ['iris', 1] }); b.shot(6, { look: 'noir', tr: ['iris', 1] }); b.shot(6, { look: 'noir', tr: ['iris', 1] }); b.back(4, 'solid', { c1: '#0c0a08' }, { tr: ['iris', 1] }); b.title('typew', 11, 3.2, '„Wo ist mein Hut?“'); b.title('fraktur', 27, 3.4, 'Ende'); b.all(4.5, 26, [['film'], ['flicker', { amt: 0.2 }], ['vign', { amt: 0.6 }]])
  }),
  D('popart', 'Pop-Art', 'Retro', Q, 'jersey', b => {
    const pal = [['#ff3e6c', '#ffe14a'], ['#1fe0c0', '#2b1a8f'], ['#ff7a2f', '#f6f1ea'], ['#4c7dff', '#ff8fc4']]
    pal.forEach(([a, c], i) => { b.back(8, 'halfG', { c1: a, c2: c }, i ? { tr: ['slide3', 0.8] } : {}); b.pic(i * 8, 8, { slot: i, p: { scale: 0.66, rot: [-4, 3, -2, 5][i], round: 0.03 }, fx: [['poster'], ['half', { amt: 0.5 }], ['outline', { col: '#ffffff' }]], in: ['jelly', 1], loop: 'beat' }) }); b.title('comicpow', 0.5, 6, 'POP!'); b.title('comicpow', 24.5, 7, 'WOW!'); b.sfx('pop', 0.5)
  }),
]
export const TEMPLATEMAP = Object.fromEntries(TEMPLATES.map(x => [x.id, x]))
export function buildTemplate(id: string): Project {
  const d = TEMPLATEMAP[id]
  const b = new Builder(d)
  d.build(b)
  return b.finish(d.music)
}
export const slotCount = (p: Project) => new Set(p.clips.filter(c => c.slot !== undefined).map(c => c.slot)).size

/** Put real media into the placeholders. Fewer files than places are used again from the start. */
export function fillSlots(p: Project, media: MediaRef[]) {
  if (!media.length) return
  const slots = [...new Set(p.clips.filter(c => c.slot !== undefined).map(c => c.slot!))].sort((a, b) => a - b)
  const used = new Map<string, number>()
  for (const m of media) if (!p.media.some(x => x.id === m.id)) p.media.push(m)
  for (const c of p.clips.filter(c => c.slot !== undefined).sort((a, b) => a.start - b.start)) putMedia(c, media[slots.indexOf(c.slot!) % media.length], used)
  p.media = p.media.filter(m => !m.id.startsWith('slot:') || p.clips.some(c => c.media === m.id))
}
/** Exchange the medium of a clip, keep everything else. */
export function putMedia(c: Clip, m: MediaRef, used = new Map<string, number>()) {
  c.media = m.id
  c.name = m.name
  c.in = 0
  const slot = c.slot !== undefined
  delete c.slot
  if (m.type === 'image') { c.kind = 'image'; c.speed = 1; delete c.curve; delete c.curveId; return }
  if (c.kind !== 'audio') { c.kind = 'video'; if (slot) c.p.vol ??= 0 }
  if (c.speed === 0) c.speed = 1
  let need = srcSpan(c)
  if (need > m.dur) { c.speed = Math.max(0.1, (c.speed * m.dur) / need); need = srcSpan(c) }
  // The next use of the same video shows another part of it.
  const at = used.get(m.id) ?? 0
  c.in = at + need <= m.dur + 1e-3 ? at : Math.max(0, m.dur - need) * ((used.size * 0.37) % 1)
  c.in = Math.max(0, Math.min(c.in, m.dur - need))
  used.set(m.id, c.in + need)
}
export { uid, SFXMAP, DEF_TEXT, DEF_SHAPE }
