import { useEffect, useRef, useState } from 'preact/hooks'
import { LAYER_ANIMS, LOOPS, TEXT_IN, TEXT_LOOP } from '../gl/anims'
import { BLENDS, MASKS } from '../gl/engine'
import { FXMAP, type Param } from '../gl/fx'
import { GENMAP } from '../gl/gens'
import { hexNum, numHex } from '../gl/glsl'
import { SHAPES } from '../gl/raster'
import { FONTS } from '../fonts'
import { VOICES } from '../core/audio'
import { setCurve } from '../core/commands'
import { EASES, ease, type Bez } from '../core/ease'
import { curveInt, DEF_P, dropKf, isTimed, isVisual, mediaOf, putKf, setBase, setVal, speedAt, srcSpan, val, type Clip } from '../core/model'
import { player } from '../core/player'
import { FORMATS, readFiles } from '../core/session'
import { store, useEmitter, useStore } from '../core/store'
import { applyMove, CURVES, MOVES } from '../lib/presets'
import { putMedia } from '../lib/templates'
import { load } from '../core/media'
import { isCaption, setFormat } from '../core/actions'
import { Chips, Color, Group, pickFiles, Seg, Slider, Toggle } from './controls'
import { Icon } from './icons'
import { demo, Live, setSubject } from './thumbs'

const lt = (c: Clip) => Math.min(c.dur, Math.max(0, store.time - c.start))
/** One property with keyframe button; writes to all selected clips of a kind. */
function Prop({ c, k, label, min, max, step, unit, suffix, color }: { c: Clip; k: string; label: string; min: number; max: number; step?: number; unit?: number; suffix?: string; color?: boolean }) {
  useEmitter(store.tick)
  const t = lt(c), has = !!c.kf[k]?.length, here = has && c.kf[k].some(q => Math.abs(q.t - t) < 0.02)
  const def = k.startsWith('fx:') ? FXMAP[c.fx.find(f => f.id === k.split(':')[1])?.type ?? '']?.ps.find(p => p.k === k.split(':')[2])?.def : k.startsWith('gen:') ? GENMAP[c.gen!.type].ps.find(p => p.k === k.slice(4))?.def : DEF_P[k] ?? 0
  if (color) return <Color label={label} v={numHex(val(c, k, t))} onChange={v => store.edit(() => setBase(c, k, hexNum(v)), k + c.id)} />
  const all = () => (k.includes(':') ? [c] : store.sels.length > 1 ? store.sels : [c])
  return <>
    <Slider label={label} v={val(c, k, t)} min={min} max={max} step={step} unit={unit} suffix={suffix} def={def} active={store.ui.kfKey === k && has} kf={here ? 2 : has ? 1 : 0}
      onChange={v => store.edit(() => { for (const q of all()) setVal(q, k, lt(q), v) }, 'p' + k + c.id)}
      onKf={() => { player.pause(); store.edit(() => { if (here) dropKf(c, k, t); else putKf(c, k, t, val(c, k, t)) }); store.set({ kfKey: k }) }}
      onLabel={has ? () => store.set({ kfKey: store.ui.kfKey === k ? '' : k }) : undefined} />
    {has && store.ui.kfKey === k && <Graph c={c} k={k} />}
  </>
}
function Graph({ c, k }: { c: Clip; k: string }) {
  useEmitter(store.tick)
  const ref = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), [seg, setSeg] = useState(0), hot = useRef<{ kind: 'key' | 'h1' | 'h2'; i: number } | null>(null)
  const list = c.kf[k], i = Math.min(seg, Math.max(0, list.length - 2)), H = 150
  const vs = list.map(q => q.v), lo0 = Math.min(...vs), hi0 = Math.max(...vs), sp = hi0 - lo0 || Math.max(0.2, Math.abs(hi0) * 0.4), lo = lo0 - sp * 0.35, hi = hi0 + sp * 0.35
  const W = () => (box.current?.clientWidth ?? 284) - 24, px = (t: number) => 10 + (t / c.dur) * (W() - 20), py = (v: number) => H - ((v - lo) / (hi - lo)) * H
  const bz = (e: unknown): Bez | null => Array.isArray(e) ? (e as Bez) : EASES[(e as string) ?? 'smooth']?.b ?? null
  useEffect(() => {
    const cv = ref.current!, w = W(), d = devicePixelRatio
    cv.width = w * d; cv.height = H * d; cv.style.width = w + 'px'
    const g = cv.getContext('2d')!; g.scale(d, d); g.clearRect(0, 0, w, H)
    g.strokeStyle = 'rgba(246,241,234,.08)'; for (let q = 1; q < 4; q++) { g.beginPath(); g.moveTo(0, (H * q) / 4); g.lineTo(w, (H * q) / 4); g.stroke() }
    g.fillStyle = '#ff4a1c'; g.fillRect(px(lt(c)) - 0.75, 0, 1.5, H)
    g.strokeStyle = '#f6f1ea'; g.lineWidth = 2; g.beginPath(); for (let x = 10; x <= w - 10; x += 1.5) g.lineTo(x, py(val(c, k, ((x - 10) / (w - 20)) * c.dur))); g.stroke()
    const a = list[i], b = list[i + 1]
    if (a && b) { const z = bz(a.e); g.strokeStyle = '#ffc83d'; g.lineWidth = 2.5; g.beginPath(); for (let u = 0; u <= 1.0001; u += 0.02) g.lineTo(px(a.t + (b.t - a.t) * u), py(a.v + (b.v - a.v) * ease(a.e ?? 'smooth', u))); g.stroke(); if (z) for (const [n, m, ox, oy] of [[z[0], z[1], a.t, a.v], [z[2], z[3], b.t, b.v]]) { const hx = px(a.t + (b.t - a.t) * n), hy = py(a.v + (b.v - a.v) * m); g.lineWidth = 1.2; g.beginPath(); g.moveTo(px(ox), py(oy)); g.lineTo(hx, hy); g.stroke(); g.fillStyle = '#ffc83d'; g.beginPath(); g.arc(hx, hy, 5, 0, 7); g.fill() } }
    for (const q of list) { const x = px(q.t), y = py(q.v); g.fillStyle = Math.abs(q.t - lt(c)) < 0.02 ? '#ff4a1c' : '#f6f1ea'; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 6, y); g.lineTo(x, y + 6); g.lineTo(x - 6, y); g.fill() }
  })
  const down = (e: PointerEvent) => {
    const r = ref.current!.getBoundingClientRect(), q = { x: e.clientX - r.left, y: e.clientY - r.top }, a = list[i], b = list[i + 1], z = a && b ? bz(a.e) : null
    const near = (x: number, y: number) => Math.hypot(x - q.x, y - q.y) < 16
    const ki = list.findIndex(f => near(px(f.t), py(f.v)))
    if (z && near(px(a.t + (b.t - a.t) * z[0]), py(a.v + (b.v - a.v) * z[1]))) hot.current = { kind: 'h1', i }
    else if (z && near(px(a.t + (b.t - a.t) * z[2]), py(a.v + (b.v - a.v) * z[3]))) hot.current = { kind: 'h2', i }
    else if (ki >= 0) { hot.current = { kind: 'key', i: ki }; store.seek(c.start + list[ki].t); setSeg(Math.min(ki, list.length - 2)) }
    else { const t = ((q.x - 10) / (r.width - 20)) * c.dur; const s = list.findIndex((f, n) => list[n + 1] && t >= f.t && t <= list[n + 1].t); if (s >= 0) setSeg(s); store.seek(c.start + Math.max(0, Math.min(c.dur, t))); return }
    ref.current!.setPointerCapture(e.pointerId); store.beginDrag(); e.preventDefault()
  }
  const move = (e: PointerEvent) => {
    const h = hot.current
    if (!h) return
    const r = ref.current!.getBoundingClientRect(), t = ((e.clientX - r.left - 10) / (r.width - 20)) * c.dur, v = lo + (1 - (e.clientY - r.top) / H) * (hi - lo), a = list[h.i], b = list[h.i + 1]
    store.edit(() => {
      if (h.kind === 'key') { a.t = Math.max((list[h.i - 1]?.t ?? -0.03) + 0.03, Math.min((b?.t ?? c.dur + 0.03) - 0.03, t)); store.time = c.start + a.t } 
      else { const z = [...(bz(a.e) ?? [0.42, 0, 0.58, 1])] as Bez, u = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))), w = b.v === a.v ? 0 : Math.max(-1.5, Math.min(2.5, (v - a.v) / (b.v - a.v))); if (h.kind === 'h1') { z[0] = u; z[1] = w } else { z[2] = u; z[3] = w } a.e = z.map(n => Math.round(n * 1000) / 1000) as Bez }
    })
  }
  const up = () => { if (hot.current) { hot.current = null; store.endDrag() } }
  const cur = list[i]?.e ?? 'smooth'
  return <div class="graph" ref={box}><canvas ref={ref} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
    {list.length > 1 ? <Chips items={Object.entries(EASES).map(([id, e]) => [id, e.n])} v={typeof cur === 'string' ? cur : ''} onChange={e => store.edit(() => { list[i].e = e })} /> : <p class="hint">Setze den Abspielkopf an eine andere Stelle und ändere den Wert. So entsteht die Bewegung.</p>}
    <button class="lnk" onClick={() => store.edit(() => { setBase(c, k, val(c, k, lt(c))); delete c.kf[k] })}>Animation dieses Werts löschen</button></div>
}

export function tabsFor(c: Clip | undefined): [string, string, string][] {
  if (!c) return []
  const v = isVisual(c), t = isTimed(c), a = c.kind === 'adjust'
  return ([c.text && ['text', 'Text', 'text'], c.shape && ['shape', 'Form', 'shapes'], c.gen && ['gen', 'Element', 'shapes'], v && !a && ['basic', 'Bild', 'fit'], v && !a && ['anim', 'Animation', 'anim'], v && ['fx', 'Effekte', 'fx'], v && ['color', 'Farbe', 'look'], t && ['speed', 'Tempo', 'speed'], t && (mediaOf(store.project, c)?.hasAudio ?? false) && ['sound', 'Ton', 'vol'], v && !a && ['mask', 'Maske', 'mask']] as ([string, string, string] | false | undefined)[]).filter(Boolean) as [string, string, string][]
}
export function Inspector({ tab }: { tab?: string }) {
  useStore(); setSubject()
  const c = store.sel ?? store.sels[0]
  if (!c) return <ProjectPanel />
  const tabs = tabsFor(c), id = tabs.some(t => t[0] === (tab ?? store.ui.insp)) ? tab ?? store.ui.insp : tabs[0]?.[0]
  return <div class="insp">{!tab && <div class="itabs" role="tablist">{tabs.map(([k, n]) => <button key={k} role="tab" aria-selected={k === id} class={k === id ? 'on' : ''} onClick={() => store.set({ insp: k, kfKey: '' })}>{n}</button>)}</div>}
    <div class="pan" key={c.id + id}>{store.sels.length > 1 && <p class="hint">{store.sels.length} Clips ausgewählt. Bild- und Farbwerte gelten für alle.</p>}
      {id === 'basic' && <Basic c={c} />}{id === 'text' && <TextTab c={c} />}{id === 'shape' && <ShapeTab c={c} />}{id === 'gen' && <GenTab c={c} />}{id === 'anim' && <AnimTab c={c} />}{id === 'fx' && <FxTab c={c} />}{id === 'color' && <ColorTab c={c} />}{id === 'speed' && <SpeedTab c={c} />}{id === 'sound' && <SoundTab c={c} />}{id === 'mask' && <MaskTab c={c} />}</div></div>
}
function ProjectPanel() {
  const p = store.project
  return <div class="insp"><div class="pan"><h3>Projekt</h3>
    <label class="fld">Name<input value={p.name} onInput={e => { const v = e.currentTarget.value; store.edit(p => { p.name = v.slice(0, 80) }, 'name') }} onKeyDown={e => e.stopPropagation()} /></label>
    <span class="lab">Format</span><div class="fmts">{FORMATS.map(([k, n, w, h]) => <button key={k} class={p.w * h === p.h * w ? 'on' : ''} onClick={() => setFormat(w, h)} title={n}><i style={{ aspectRatio: `${w}/${h}` }} />{k}</button>)}</div>
    <span class="lab">Bilder pro Sekunde</span><Seg items={[['24', '24'], ['25', '25'], ['30', '30'], ['50', '50'], ['60', '60']]} v={String(p.fps)} onChange={v => store.edit(p => { p.fps = +v })} />
    <Color label="Hintergrund" v={p.bg} onChange={v => store.edit(p => { p.bg = v || '#000000' }, 'bg')} />
    <p class="hint">Wähle einen Clip aus, um ihn zu bearbeiten.</p></div></div>
}
function Basic({ c }: { c: Clip }) {
  const pic = c.kind === 'video' || c.kind === 'image'
  const swap = async () => { const [f] = await pickFiles('video/*,image/*', false); if (!f) return; const [m] = await readFiles([f]); if (!m || m.type === 'audio') return; await load(m); store.edit(p => { p.media.push(m); const x = store.clip(c.id); if (x) putMedia(x, m) }) }
  return <>
    {pic && <button class={'btn wide' + (c.slot !== undefined ? ' pri' : '')} onClick={swap}><Icon n="replace" s={17} /> {c.slot !== undefined ? 'Dein Video oder Foto einsetzen' : 'Medium tauschen'}</button>}
    <Group title="Lage"><Prop c={c} k="scale" label="Größe" min={0} max={4} step={0.01} unit={100} suffix=" %" /><Prop c={c} k="x" label="Links, rechts" min={-1} max={1} step={0.005} unit={100} /><Prop c={c} k="y" label="Oben, unten" min={-1} max={1} step={0.005} unit={100} /><Prop c={c} k="rot" label="Drehung" min={-180} max={180} step={1} suffix="°" /><Prop c={c} k="op" label="Deckkraft" min={0} max={1} step={0.01} unit={100} suffix=" %" />
      <div class="row3">{pic && <button class="btn" onClick={() => store.edit(() => { for (const x of store.sels) x.fit = c.fit === 'cover' ? 'contain' : 'cover' })}>{c.fit === 'cover' ? 'Ganz zeigen' : 'Ausfüllen'}</button>}<button class="btn" onClick={() => store.edit(() => { c.flipX = !c.flipX })}>Spiegeln</button><button class="btn" onClick={() => store.edit(() => { for (const k of ['x', 'y', 'scale', 'rot', 'op', 'rx', 'ry', 'sx', 'sy']) { delete c.p[k]; delete c.kf[k] } c.flipX = c.flipY = false })}>Zurücksetzen</button></div></Group>
    <Group title="3D" open={!!(c.p.rx || c.p.ry || c.kf.rx || c.kf.ry)}><Prop c={c} k="ry" label="Schwenken" min={-180} max={180} step={1} suffix="°" /><Prop c={c} k="rx" label="Kippen" min={-180} max={180} step={1} suffix="°" /><Prop c={c} k="sx" label="Breite" min={0} max={3} step={0.01} unit={100} suffix=" %" /><Prop c={c} k="sy" label="Höhe" min={0} max={3} step={0.01} unit={100} suffix=" %" /></Group>
    {pic && <Group title="Zuschneiden" open={!!(c.p.cl || c.p.cr || c.p.ct || c.p.cb)}><Prop c={c} k="cl" label="Links" min={0} max={0.95} step={0.005} unit={100} suffix=" %" /><Prop c={c} k="cr" label="Rechts" min={0} max={0.95} step={0.005} unit={100} suffix=" %" /><Prop c={c} k="ct" label="Oben" min={0} max={0.95} step={0.005} unit={100} suffix=" %" /><Prop c={c} k="cb" label="Unten" min={0} max={0.95} step={0.005} unit={100} suffix=" %" /><Prop c={c} k="round" label="Runde Ecken" min={0} max={0.5} step={0.005} unit={200} suffix=" %" /></Group>}
    <Group title="Verrechnen" open={c.blend !== 'normal'}><Chips items={BLENDS} v={c.blend} onChange={v => store.edit(() => { for (const x of store.sels) x.blend = v })} /></Group>
  </>
}
function TextTab({ c }: { c: Clip }) {
  const t = c.text!, cap = isCaption(c)
  const set = (o: Partial<typeof t>, key = '') => store.edit(p => { Object.assign(c.text!, o); if (cap && o.s === undefined) for (const x of p.clips) if (x.track === c.track && x.text && x !== c) Object.assign(x.text, o) }, key && key + c.id)
  return <>
    <textarea class="ta" rows={3} value={t.s} onInput={e => set({ s: e.currentTarget.value }, 's')} onKeyDown={e => e.stopPropagation()} aria-label="Text" />
    {cap && <p class="hint">Schrift und Farben gelten für alle Untertitel.</p>}
    <div class="fonts">{FONTS.map(([f, n]) => <button key={f} class={t.font === f ? 'on' : ''} style={{ fontFamily: `"${f}"` }} onClick={() => set({ font: f })} title={f}>{n}</button>)}</div>
    <Slider label="Schriftgröße" v={t.size} min={0.02} max={0.7} step={0.002} def={0.12} unit={100} onChange={v => set({ size: v }, 'size')} />
    <Color label="Farbe" v={t.color} onChange={v => set({ color: v }, 'c1')} /><Color label="Zweite Farbe (Verlauf)" v={t.color2} clear onChange={v => set({ color2: v }, 'c2')} />
    <Seg items={[['left', 'Links'], ['center', 'Mitte'], ['right', 'Rechts']]} v={t.align} onChange={v => set({ align: v })} />
    <Group title="Umriss und Schatten" open={t.strokeW > 0 || t.shadowB > 0}><Slider label="Umriss" v={t.strokeW} min={0} max={0.12} step={0.002} def={0} unit={1000} onChange={v => set({ strokeW: v }, 'sw')} /><Color label="Umrissfarbe" v={t.stroke} onChange={v => set({ stroke: v }, 'st')} /><Slider label="Schatten weich" v={t.shadowB} min={0} max={0.6} step={0.01} def={0} unit={100} onChange={v => set({ shadowB: v }, 'sb')} /><Slider label="Schatten X" v={t.shadowX} min={-0.3} max={0.3} step={0.01} def={0} unit={100} onChange={v => set({ shadowX: v }, 'sx')} /><Slider label="Schatten Y" v={t.shadowY} min={-0.3} max={0.3} step={0.01} def={0} unit={100} onChange={v => set({ shadowY: v }, 'sy')} /><Color label="Schattenfarbe" v={t.shadow} onChange={v => set({ shadow: v }, 'sc')} /></Group>
    <Group title="Kasten" open={!!t.bg}><Color label="Kastenfarbe" v={t.bg} clear onChange={v => set({ bg: v }, 'bg')} />{t.bg && <><Slider label="Rand" v={t.bgPad} min={0} max={1.2} step={0.01} def={0.25} unit={100} onChange={v => set({ bgPad: v }, 'bp')} /><Slider label="Ecken" v={t.bgR} min={0} max={0.8} step={0.01} def={0.15} unit={100} onChange={v => set({ bgR: v }, 'br')} /></>}</Group>
    <Group title="Wörter hervorheben" open={t.hlMode !== 'none'}><Seg items={[['none', 'Aus'], ['word', 'Farbe'], ['box', 'Kasten']]} v={t.hlMode} onChange={v => set({ hlMode: v })} /><Color label="Markierfarbe" v={t.hl} onChange={v => set({ hl: v }, 'hl')} /></Group>
    <Group title="Satz" open={false}><Slider label="Buchstabenabstand" v={t.spacing} min={-0.1} max={0.6} step={0.005} def={0} unit={100} onChange={v => set({ spacing: v }, 'sp')} /><Slider label="Zeilenabstand" v={t.lh} min={0.7} max={2.2} step={0.01} def={1.05} unit={100} suffix=" %" onChange={v => set({ lh: v }, 'lh')} /><Toggle label="Großbuchstaben" on={t.upper} onChange={v => set({ upper: v })} /><Toggle label="Kursiv" on={t.italic} onChange={v => set({ italic: v })} /></Group>
  </>
}
function ShapeTab({ c }: { c: Clip }) {
  const s = c.shape!, set = (o: Partial<typeof s>, k = '') => store.edit(() => Object.assign(c.shape!, o), k && k + c.id), open = SHAPES[s.type]?.open
  return <><Chips items={Object.entries(SHAPES).map(([k, x]) => [k, x.n])} v={s.type} onChange={v => set({ type: v })} />
    {!open && <Color label="Füllung" v={s.fill} clear onChange={v => set({ fill: v || '#00000000' }, 'f')} />}<Color label={open ? 'Farbe' : 'Rand'} v={open ? s.fill : s.stroke} onChange={v => set(open ? { fill: v, stroke: v } : { stroke: v }, 's')} />
    <Slider label={open ? 'Dicke' : 'Randstärke'} v={s.strokeW} min={open ? 0.002 : 0} max={0.08} step={0.001} def={open ? 0.012 : 0} unit={1000} onChange={v => set({ strokeW: v }, 'w')} /><Slider label="Breite" v={s.w} min={0.02} max={2} step={0.01} def={0.4} unit={100} onChange={v => set({ w: v }, 'wi')} /><Slider label="Höhe" v={s.h} min={0.01} max={2} step={0.01} def={0.4} unit={100} onChange={v => set({ h: v }, 'he')} />{s.type === 'rect' && <Slider label="Ecken" v={s.radius} min={0} max={0.5} step={0.01} def={0.1} unit={200} suffix=" %" onChange={v => set({ radius: v }, 'r')} />}
    <Prop c={c} k="draw" label="Zeichnen" min={0} max={1} step={0.01} unit={100} suffix=" %" /><button class="btn wide" onClick={() => store.edit(() => { c.kf.draw = [{ t: 0, v: 0, e: 'expo' }, { t: Math.min(1, c.dur), v: 1 }] })}>Zeichnung animieren</button></>
}
const Params = ({ c, ps, pre }: { c: Clip; ps: Param[]; pre: string }) => <>{ps.map(p => <Prop key={p.k} c={c} k={pre + p.k} label={p.n} min={p.min} max={p.max} step={p.step} color={p.color} unit={p.max <= 1 ? 100 : 1} />)}</>
const GenTab = ({ c }: { c: Clip }) => <Params c={c} ps={GENMAP[c.gen!.type].ps} pre="gen:" />
function FxTab({ c }: { c: Clip }) {
  const mv = (i: number, d: number) => store.edit(() => { const [f] = c.fx.splice(i, 1); c.fx.splice(i + d, 0, f) })
  return <>{!c.fx.length && <p class="empty">Noch kein Effekt auf diesem Clip.</p>}
    {c.fx.map((f, i) => <section class={'fxc' + (f.on ? '' : ' off')} key={f.id}><header><b>{FXMAP[f.type].n}</b>{i > 0 && <button class="ib" onClick={() => mv(i, -1)} aria-label="Nach oben"><Icon n="back" s={15} /></button>}<button class="ib" onClick={() => store.edit(() => { f.on = !f.on })} aria-label={f.on ? 'Ausschalten' : 'Einschalten'}><Icon n={f.on ? 'eye' : 'eyeoff'} s={17} /></button><button class="ib" onClick={() => store.edit(() => { c.fx.splice(i, 1); for (const k of Object.keys(c.kf)) if (k.startsWith(`fx:${f.id}:`)) delete c.kf[k] })} aria-label="Entfernen"><Icon n="trash" s={17} /></button></header>{f.on && <Params c={c} ps={FXMAP[f.type].ps} pre={`fx:${f.id}:`} />}</section>)}
    <button class="btn wide" onClick={() => store.set(store.ui.mobile ? { sheet: 'fx' } : { panel: 'fx' })}><Icon n="plus" s={17} /> Effekt hinzufügen</button></>
}
const GR: [string, string][] = [['exp', 'Belichtung'], ['con', 'Kontrast'], ['hi', 'Lichter'], ['sh', 'Schatten'], ['temp', 'Wärme'], ['tint', 'Tönung'], ['sat', 'Sättigung'], ['vib', 'Dynamik'], ['hue', 'Farbton'], ['fade', 'Verblassen']]
function ColorTab({ c }: { c: Clip }) {
  return <>{c.look && <Slider label="Look-Stärke" v={c.look.amt} min={0} max={1} step={0.01} def={1} unit={100} suffix=" %" onChange={v => store.edit(() => { c.look!.amt = v }, 'la' + c.id)} />}
    {GR.map(([k, n]) => <Prop key={k} c={c} k={'g.' + k} label={n} min={-1} max={1} step={0.01} unit={100} />)}{[['sharp', 'Schärfe'], ['vig', 'Vignette'], ['grain', 'Korn']].map(([k, n]) => <Prop key={k} c={c} k={'g.' + k} label={n} min={0} max={1} step={0.01} unit={100} />)}
    <div class="row2"><button class="btn" onClick={() => store.set(store.ui.mobile ? { sheet: 'look' } : { panel: 'look' })}>Looks öffnen</button><button class="btn" onClick={() => store.edit(() => { for (const x of store.sels) { for (const o of [x.p, x.kf]) for (const k of Object.keys(o)) if (k.startsWith('g.')) delete (o as Record<string, unknown>)[k]; delete x.look } })}>Zurücksetzen</button></div></>
}
function AnimTab({ c }: { c: Clip }) {
  const txt = !!c.text, [k, set] = useState<'in' | 'out' | 'loop' | 'move'>('in'), [by, setBy] = useState<'t' | 'l'>(txt ? 't' : 'l')
  const key = ((by === 't' && k !== 'move' ? 't' : 'a') + k) as 'ain' | 'aout' | 'aloop' | 'tin' | 'tout' | 'tloop', cur = k === 'move' ? undefined : c[key]
  const defs: { id: string; n: string }[] = k === 'move' ? MOVES : by === 't' ? (k === 'loop' ? TEXT_LOOP : TEXT_IN) : k === 'loop' ? LOOPS : LAYER_ANIMS
  const show = () => { const a = k === 'out' ? Math.max(c.start, c.start + c.dur - (c[key]?.dur ?? 1) - 0.3) : c.start; store.seek(a); player.play() }
  const pick = (id: string) => {
    if (k === 'move') { store.edit(() => { for (const x of store.sels) applyMove(x, id) }); store.set({ kfKey: '' }); show(); return }
    store.edit(() => { for (const x of store.sels) { if (id && by === 't' && !x.text) continue; x[key] = id ? { id, dur: x[key]?.dur ?? Math.min(x.dur * 0.45, by === 't' ? 0.9 : 0.6) } : undefined } })
    if (id) show()
  }
  const mk = (id: string) => k === 'move' ? demo.move(id) : by === 't' ? demo.tanim(id, key as 'tin') : demo.anim(id, key as 'ain')
  return <><Seg items={[['in', 'Rein'], ['out', 'Raus'], ['loop', 'Dauernd'], ['move', 'Kamera']]} v={k} onChange={set} />
    {txt && k !== 'move' && <Seg items={[['t', 'Buchstaben'], ['l', 'Ganzer Text']]} v={by} onChange={setBy} />}
    {cur && k !== 'loop' && <Slider label="Dauer" v={cur.dur} min={0.1} max={Math.max(0.5, Math.min(5, c.dur))} step={0.05} def={0.6} suffix=" s" onChange={v => store.edit(() => { for (const x of store.sels) if (x[key]) x[key]!.dur = Math.min(v, x.dur) }, 'ad' + c.id)} />}
    <div class={'grid g3' + (by === 't' && k !== 'move' ? ' flat' : '')}>{k !== 'move' && <button class={'tile' + (cur ? '' : ' on')} onClick={() => pick('')}><span class="tile-p"><span class="no" /></span><span class="tile-n">Ohne</span></button>}
      {defs.map(d => <button key={key + k + d.id} class={'tile' + (cur?.id === d.id ? ' on' : '')} onClick={() => pick(d.id)}><span class="tile-p"><Live make={mk(d.id)} len={k === 'loop' ? 4 : 2} from={0.5} ratio={by === 't' && k !== 'move' ? 0.625 : 1.25} auto /></span><span class="tile-n">{d.n}</span></button>)}</div>
    {k === 'move' && <p class="hint">Eine Kamerafahrt setzt echte Keyframes. Du findest sie unter „Bild“ und kannst jede Kurve ändern.</p>}
    <Slider label="Bewegungsunschärfe" v={c.blur ?? 0} min={0} max={1} step={0.05} def={0} unit={100} suffix=" %" onChange={v => store.edit(() => { for (const x of store.sels) x.blur = v || undefined }, 'mb' + c.id)} /></>
}
function SpeedTab({ c }: { c: Clip }) {
  if (c.speed === 0) return <p class="empty">Ein Standbild hat kein Tempo.</p>
  return <><Slider label="Tempo" v={Math.log2(c.speed)} min={-3.3} max={4} step={0.01} def={0} suffix="×" show={[v => (2 ** v).toFixed(2).replace('.', ','), n => Math.log2(Math.max(0.1, n))]} onChange={v => store.edit(() => store.setSpeed(c, 2 ** v))} />
    <Chips items={[0.25, 0.5, 1, 1.5, 2, 4].map(s => [String(s), String(s).replace('.', ',') + '×'])} v={String(Math.round(c.speed * 100) / 100)} onChange={v => store.edit(() => store.setSpeed(c, +v))} />
    <p class="hint">Jetzt {c.speed.toFixed(2).replace('.', ',')}×, {c.dur.toFixed(1).replace('.', ',')} s aus {srcSpan(c).toFixed(1).replace('.', ',')} s Material.</p>
    <Toggle label="Tonhöhe behalten" on={!!c.keepPitch} onChange={v => store.edit(() => { c.keepPitch = v })} />{c.kind === 'video' && <Toggle label="Rückwärts" on={!!c.reverse} onChange={v => store.edit(() => { c.reverse = v })} />}
    <h3>Tempo-Kurve</h3><div class="curves"><button class={c.curve ? '' : 'on'} onClick={() => store.edit(() => setCurve(c, undefined))}><svg viewBox="0 0 60 34"><path d="M4 17h52" /></svg>Gerade</button>{CURVES.map(q => <button key={q.id} class={c.curveId === q.id ? 'on' : ''} onClick={() => store.edit(() => setCurve(c, structuredClone(q.c), q.id))}><svg viewBox="0 0 60 34"><path d={'M' + q.c.map(([u, v]) => `${4 + u * 52} ${17 - Math.log2(v) * 6}`).join('L')} /></svg>{q.n}</button>)}</div>
    {c.curve && <SpeedGraph c={c} />}</>
}
function SpeedGraph({ c }: { c: Clip }) {
  useEmitter(store.tick)
  const ref = useRef<SVGSVGElement>(null), drag = useRef(-1), H = 140, W = 300, cu = c.curve!, y = (v: number) => H / 2 - Math.log2(v) * 20, X0 = 12, x = (u: number) => X0 + u * (W - X0 * 2)
  const at = (e: PointerEvent) => { const r = ref.current!.getBoundingClientRect(); return [Math.min(1, Math.max(0, (((e.clientX - r.left) / r.width) * W - X0) / (W - X0 * 2))), Math.min(10, Math.max(0.1, 2 ** ((H / 2 - ((e.clientY - r.top) / r.height) * H) / 20)))] }
  const down = (e: PointerEvent) => {
    const [u, v] = at(e); let i = cu.findIndex(p => Math.hypot(x(p[0]) - x(u), y(p[1]) - y(v)) < 16)
    store.beginDrag()
    if (i < 0) { const n = structuredClone(cu); i = n.findIndex(p => p[0] > u); if (i <= 0) return store.endDrag(); n.splice(i, 0, [u, v]); store.edit(() => setCurve(c, n, 'eigen')) }
    drag.current = i; ref.current!.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent) => { const i = drag.current; if (i < 0) return; const [u, v] = at(e), n = structuredClone(store.clip(c.id)!.curve!); n[i] = [i === 0 ? 0 : i === n.length - 1 ? 1 : Math.min(n[i + 1][0] - 0.02, Math.max(n[i - 1][0] + 0.02, u)), v]; store.edit(() => setCurve(c, n, 'eigen')) }
  const up = () => { if (drag.current >= 0) { drag.current = -1; store.endDrag() } }
  const dbl = (e: MouseEvent) => { const [u, v] = at(e as PointerEvent), i = cu.findIndex(p => Math.hypot(x(p[0]) - x(u), y(p[1]) - y(v)) < 16); if (i > 0 && i < cu.length - 1) store.edit(() => setCurve(c, cu.filter((_, q) => q !== i), 'eigen')) }
  const u = Math.min(1, Math.max(0, (store.time - c.start) / c.dur))
  return <><svg class="sgraph" ref={ref} viewBox={`0 0 ${W} ${H}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDblClick={dbl}>
    {[4, 2, 1, 0.5, 0.25].map(v => <g key={v}><line x1={0} x2={W} y1={y(v)} y2={y(v)} class={v === 1 ? 'one' : ''} /><text x={2} y={y(v) - 3}>{String(v).replace('.', ',')}×</text></g>)}
    <line x1={x(u)} x2={x(u)} y1={0} y2={H} class="ph" /><polyline points={cu.map(p => `${x(p[0])},${y(p[1])}`).join(' ')} />{cu.map((p, i) => <circle key={i} cx={x(p[0])} cy={y(p[1])} r={6} />)}</svg>
    <p class="hint">Punkte ziehen, auf die Linie tippen für einen neuen, doppelt tippen zum Löschen. Gerade: {speedAt(c, u * c.dur).toFixed(2).replace('.', ',')}×</p></>
}
function SoundTab({ c }: { c: Clip }) {
  return <><Prop c={c} k="vol" label="Lautstärke" min={0} max={2} step={0.01} unit={100} suffix=" %" /><Toggle label="Stumm" on={!!c.mute} onChange={v => store.edit(() => { for (const x of store.sels) x.mute = v })} />
    <Slider label="Einblenden" v={c.fadeIn} min={0} max={Math.min(10, c.dur)} step={0.05} def={0} suffix=" s" onChange={v => store.edit(() => { c.fadeIn = v }, 'fi' + c.id)} /><Slider label="Ausblenden" v={c.fadeOut} min={0} max={Math.min(10, c.dur)} step={0.05} def={0} suffix=" s" onChange={v => store.edit(() => { c.fadeOut = v }, 'fo' + c.id)} />
    <Prop c={c} k="pan" label="Links, rechts" min={-1} max={1} step={0.01} unit={100} /><h3>Klang</h3><Chips items={VOICES} v={c.afx ?? ''} onChange={v => { store.edit(() => { for (const x of store.sels) x.afx = v }); player.refresh() }} />
    {c.kind === 'video' && <button class="btn wide" onClick={() => store.detachAudio(c)}><Icon n="detach" s={17} /> Ton ablösen</button>}</>
}
function MaskTab({ c }: { c: Clip }) {
  const m = c.mask, set = (o: Partial<NonNullable<typeof m>>, k = '') => store.edit(() => { Object.assign(c.mask!, o) }, k && k + c.id)
  return <><Chips items={[['', 'Ohne'], ...MASKS]} v={m?.type ?? ''} onChange={v => store.edit(() => { c.mask = v ? { x: 0, y: 0, w: 0.6, h: 0.6, soft: 0.01, ...m, type: v } : undefined })} />
    {m && <><Slider label="Links, rechts" v={m.x} min={-0.7} max={0.7} step={0.005} def={0} unit={100} onChange={v => set({ x: v }, 'mx')} /><Slider label="Oben, unten" v={m.y} min={-0.7} max={0.7} step={0.005} def={0} unit={100} onChange={v => set({ y: v }, 'my')} />{m.type !== 'linear' && <><Slider label="Breite" v={m.w} min={0.02} max={1.5} step={0.005} def={0.6} unit={100} onChange={v => set({ w: v }, 'mw')} /><Slider label="Höhe" v={m.h} min={0.02} max={1.5} step={0.005} def={0.6} unit={100} onChange={v => set({ h: v }, 'mh')} /></>}<Slider label="Weiche Kante" v={m.soft} min={0} max={0.5} step={0.005} def={0.01} unit={100} onChange={v => set({ soft: v }, 'ms')} /><Toggle label="Umkehren" on={!!m.inv} onChange={v => set({ inv: v })} /></>}</>
}
export { curveInt }
