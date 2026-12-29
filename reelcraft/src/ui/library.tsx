import { useMemo, useState } from 'preact/hooks'
import { FX, FX_CATS } from '../gl/fx'
import { GENS, GEN_CATS } from '../gl/gens'
import { LOOKS, LOOK_CATS } from '../gl/looks'
import { SHAPES } from '../gl/raster'
import { TRANS, TRANS_CATS } from '../gl/transitions'
import { addAdjust, addCues, addFx, addGen, addShape, addSynth, addText, joins, nearestJoin, parseCues, setTrans, snapToBeats, targets } from '../core/actions'
import { ai, autoCaptions } from '../core/ai'
import { preview } from '../core/audio'
import { ACCEPT, assets, load, mediaReady, thumb } from '../core/media'
import { duration, mediaOf, projectBeats, type Clip, type MediaRef } from '../core/model'
import { player } from '../core/player'
import { importFiles, placeMedia, readFiles } from '../core/session'
import { store, useEmitter, useStore } from '../core/store'
import { MUSIC, renderSynth, SFX, synthInfo } from '../core/synth'
import { fillSlots, putMedia } from '../lib/templates'
import { applyStyle, STYLES } from '../lib/presets'
import { TEXTS, TEXT_CATS } from '../lib/texts'
import { Chips, pickFiles, Seg, Slider, time, Toggle } from './controls'
import { Icon } from './icons'
import { demo, Live, setSubject } from './thumbs'
import { AiPanel } from './aipanel'

export const PANELS: [string, string, string][] = [['media', 'Medien', 'media'], ['audio', 'Ton', 'audio'], ['text', 'Text', 'text'], ['elements', 'Elemente', 'shapes'], ['fx', 'Effekte', 'fx'], ['look', 'Looks', 'look'], ['trans', 'Übergänge', 'trans'], ['ai', 'KI', 'ai']]
const Tile = ({ n, on, onClick, children }: { n: string; on?: boolean; onClick: () => void; children: preact.ComponentChildren }) =>
  <button class={'tile' + (on ? ' on' : '')} onClick={onClick}><span class="tile-p">{children}</span><span class="tile-n">{n}</span></button>
const Search = ({ v, set, ph }: { v: string; set: (v: string) => void; ph: string }) => <input class="search" type="search" placeholder={ph} value={v} onInput={e => set(e.currentTarget.value)} onKeyDown={e => e.stopPropagation()} aria-label={ph} />
const has = (n: string, q: string) => n.toLowerCase().includes(q.trim().toLowerCase())

export function Library({ id }: { id: string }) {
  switch (id) {
    case 'media': return <Media />
    case 'audio': return <Audio />
    case 'text': return <Texts />
    case 'elements': return <Elements />
    case 'fx': return <Effects />
    case 'look': return <Looks />
    case 'trans': return <Transitions />
    case 'ai': return <AiPanel />
  }
  return null
}

function Media() {
  useStore(); useEmitter(mediaReady)
  const list = store.project.media.filter(m => !m.id.startsWith('slot:') && !m.id.startsWith('synth:'))
  const add = async () => { const f = await pickFiles(ACCEPT); if (f.length) await importFiles(f, 'main') }
  const use = (m: MediaRef) => {
    const c = store.sel
    if (c?.slot !== undefined && m.type !== 'audio') { store.edit(p => { for (const x of p.clips) if (x.slot === c.slot && x !== c) putMedia(x, m); putMedia(c, m) }); return }
    placeMedia(m, 'main')
  }
  const drop = (m: MediaRef) => {
    const n = store.project.clips.filter(c => c.media === m.id)
    if (n.length && !confirm(`„${m.name}“ wird im Video benutzt. Trotzdem entfernen?`)) return
    store.edit(p => { store.magnetic(() => { p.clips = p.clips.filter(c => c.media !== m.id) }); p.media = p.media.filter(x => x.id !== m.id); store.tidy() })
  }
  const open = store.project.clips.some(c => c.slot !== undefined)
  return <div class="pan">
    <button class="big" onClick={add}><Icon n="plus" /> Videos, Fotos, Musik</button>
    {open && <p class="hint">Diese Vorlage hat Platzhalter. Wähle einen in der Zeitleiste aus und tippe auf ein Bild, oder füge gleich mehrere ein. <button class="lnk" onClick={async () => { const f = await pickFiles('video/*,image/*'); if (!f.length) return; const refs = (await readFiles(f)).filter(r => r.type !== 'audio'); if (refs.length) { store.edit(p => fillSlots(p, refs)); refs.forEach(r => void load(r)) } }}>Alle Plätze füllen</button></p>}
    {list.length ? <div class="grid g3">{list.map(m => <div key={m.id} class="med" draggable onDragStart={e => { e.dataTransfer!.setData('text/reel-media', m.id); e.dataTransfer!.effectAllowed = 'copy' }}>
      <button class="med-b" onClick={() => use(m)} title={`${m.name} einfügen`}><MediaThumb m={m} /><em>{m.type === 'image' ? 'Foto' : time(m.dur)}</em></button>
      <span class="med-n">{m.name}</span><button class="med-x" onClick={() => drop(m)} aria-label={`${m.name} entfernen`}><Icon n="x" s={13} /></button>
      {m.type !== 'audio' && <button class="med-o" onClick={() => placeMedia(m, 'overlay')} title="Als Bild im Bild" aria-label="Als Bild im Bild"><Icon n="front" s={14} /></button>}
    </div>)}</div> : <p class="empty">Deine Dateien bleiben auf diesem Gerät. Nichts wird hochgeladen.</p>}
  </div>
}
function MediaThumb({ m }: { m: MediaRef }) {
  if (assets.get(m.id)?.missing) return <span class="med-i"><Icon n="x" /></span>
  if (m.type === 'audio') return <span class="med-i a"><Icon n="audio" s={26} /></span>
  const t = thumb(m, m.dur * 0.2)
  return <span class="med-i" ref={e => { if (e && t) { let c = e.querySelector('canvas'); if (!c) { c = document.createElement('canvas'); e.append(c) } c.width = t.width; c.height = t.height; c.getContext('2d')!.drawImage(t, 0, 0) } }} />
}

let playing = ''
function Audio() {
  useStore()
  const [tab, set] = useState<'m' | 's'>('m'), [, re] = useState(0)
  const [rec, setRec] = useState<{ stop: () => void } | null>(null)
  const listen = (id: string) => { player.pause(); if (playing === id) { preview(null); playing = '' } else { playing = id; re(n => n + 1); setTimeout(() => { if (playing === id) preview(renderSynth(id)) }, 20) } re(n => n + 1) }
  const beats = projectBeats(store.project).length
  const record = async () => {
    if (rec) return rec.stop()
    let st: MediaStream
    try { st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) } catch { store.toast('Kein Zugriff auf das Mikrofon. Erlaube es in den Einstellungen deines Browsers.', 'err'); return }
    const r = new MediaRecorder(st), parts: Blob[] = [], at = store.time
    r.ondataavailable = e => parts.push(e.data)
    r.onstop = async () => {
      st.getTracks().forEach(t => t.stop()); setRec(null); player.pause()
      const type = r.mimeType || 'audio/webm', f = new File(parts, `Aufnahme ${new Date().toLocaleTimeString('de-DE').replace(/:/g, '-')}.${type.includes('mp4') ? 'm4a' : 'webm'}`, { type: type.split(';')[0] })
      store.seek(at)
      await importFiles([f], 'main')
    }
    r.start(500)
    if (store.time < duration(store.project)) player.play()
    setRec({ stop: () => r.stop() })
  }
  return <div class="pan">
    <div class="row2"><button class="big" onClick={async () => { const f = await pickFiles('audio/*,video/*,.m4a,.flac'); if (f.length) void importFiles(f) }}><Icon n="plus" /> Eigene Musik</button><button class={'big' + (rec ? ' rec' : '')} onClick={record}><Icon n={rec ? 'stop' : 'mic'} /> {rec ? 'Fertig' : 'Aufnehmen'}</button></div>
    <Seg items={[['m', 'Musik'], ['s', 'Geräusche']]} v={tab} onChange={set} />
    <div class="list">{(tab === 'm' ? MUSIC : SFX).map(m => { const id = tab + ':' + m.id; return <div key={id} class="li"><button class="li-p" onClick={() => listen(id)} aria-label={`${m.n} anhören`}><Icon n={playing === id ? 'pause' : 'play'} s={16} /></button><span><b>{m.n}</b>{tab === 'm' && <small>{(m as typeof MUSIC[0]).mood}, {(m as typeof MUSIC[0]).bpm} BPM, {time(synthInfo(id).dur)}</small>}</span><button class="ib" onClick={() => { preview(null); playing = ''; addSynth(id) }} aria-label={`${m.n} einfügen`}><Icon n="plus" /></button></div> })}</div>
    <p class="hint">Musik und Geräusche sind eingebaut und frei nutzbar, auch für Veröffentlichungen.</p>
    {beats > 0 && <section class="beat"><h3>Im Takt schneiden</h3><p>{beats} Schläge erkannt.</p><div class="row2">
      <button class="btn" onClick={() => store.cutOnBeats(projectBeats(store.project).filter((_, i) => i % 2 === 0))}>Clips zerteilen</button>
      <button class="btn" onClick={() => { const n = snapToBeats(); store.toast(n ? `${n} Schnitte auf den Takt gelegt` : 'Keine Schnitte gefunden', n ? 'ok' : 'info') }}>Schnitte anpassen</button></div></section>}
  </div>
}

/** Move past the entry animation so the new text can be seen. */
export const showText = (c: Clip[]) => { if (c[0] && !player.audio.running) store.seek(c[0].start + Math.min(1.1, c[0].dur * 0.5)) }
function Texts() {
  const [cat, set] = useState('Titel'), [cap, setCap] = useState(false)
  if (cap) return <Captions back={() => setCap(false)} />
  return <div class="pan">
    <div class="row2"><button class="big" onClick={() => { showText(addText('plain')); store.set({ insp: 'text', sheet: store.ui.mobile ? 'i:text' : '' }) }}><Icon n="plus" /> Text</button><button class="big" onClick={() => setCap(true)}><Icon n="cc" /> Untertitel</button></div>
    <Chips items={TEXT_CATS.map(c => [c, c])} v={cat} onChange={set} />
    <div class="grid g2">{TEXTS.filter(t => t.cat === cat).map(t => <Tile key={t.id} n={t.n} onClick={() => { showText(addText(t.id)); store.set({ insp: 'text', sheet: '' }) }}><Live make={demo.text(t.id)} len={3} from={1.5} ratio={1} width={150} auto /></Tile>)}</div>
  </div>
}
function Captions({ back }: { back: () => void }) {
  useEmitter(ai.change)
  const [txt, set] = useState(''), [style, setStyle] = useState('subkara'), [n, setN] = useState(4)
  const go = async () => { try { await autoCaptions(style, n); back() } catch (e) { store.toast((e as Error).message, 'err') } }
  return <div class="pan">
    <button class="lnk" onClick={back}><Icon n="back" s={16} /> Alle Texte</button>
    <Chips items={TEXTS.filter(t => t.cat === 'Untertitel').map(t => [t.id, t.n])} v={style} onChange={setStyle} />
    <Slider label="Wörter pro Zeile" v={n} min={1} max={8} step={1} def={4} onChange={setN} />
    <section class="beat"><h3>Aus der Sprache</h3><p>{ai.key ? 'Der Ton deines Videos geht an Groq und kommt als Text zurück.' : 'Dafür brauchst du einen kostenlosen Groq-Key. Verbinde ihn im KI-Bereich.'}</p>
      {ai.key ? <button class="btn pri" disabled={!!ai.busy} onClick={go}>{ai.busy || 'Sprache erkennen'}</button> : <button class="btn pri" onClick={() => store.set(store.ui.mobile ? { sheet: 'ai' } : { panel: 'ai' })}>Groq verbinden</button>}</section>
    <section class="beat"><h3>Selbst schreiben</h3><p>Füge deinen Text oder eine SRT-Datei ein. Ohne Zeiten wird er über das Video verteilt.</p>
      <textarea rows={5} value={txt} onInput={e => set(e.currentTarget.value)} onKeyDown={e => e.stopPropagation()} placeholder="Hier steht, was gesagt wird …" />
      <div class="row2"><button class="btn" onClick={async () => { const [f] = await pickFiles('.srt,.vtt,.txt', false); if (f) set(await f.text()) }}>Datei öffnen</button>
        <button class="btn pri" disabled={!txt.trim()} onClick={() => { const d = duration(store.project) || 10; const q = parseCues(txt, 0, d, n); if (q.length) { addCues(q, style); back() } else store.toast('Darin habe ich keinen Text gefunden', 'err') }}>Setzen</button></div></section>
  </div>
}

const EMOJI = '😂 🔥 ❤️ 😍 😭 💀 👀 🙏 💯 ✨ 🤯 😎 🥳 👏 💪 🚀 ⚡ 🎉 🎬 🎵 📍 👇 👉 ✅ ❌ ❓ ⭐ 💸 🏆 ⚽ 🏎️ 🌍 🌈 ☀️ 🌙 🍕 🐱 🐶 👑 💎'.split(' ')
function Elements() {
  const [cat, set] = useState('Formen')
  const gens = GENS.filter(g => g.cat === cat)
  const bg = cat === 'Hintergrund'
  return <div class="pan">
    <Chips items={['Formen', 'Emojis', ...GEN_CATS].map(c => [c, c])} v={cat} onChange={set} />
    {cat === 'Formen' && <div class="grid g3">{Object.entries(SHAPES).map(([k, s]) => <Tile key={k} n={s.n} onClick={() => addShape(k)}><Live make={demo.shape(k)} len={2} from={1.2} ratio={1} width={100} /></Tile>)}</div>}
    {cat === 'Emojis' && <div class="emo">{EMOJI.map(e => <button key={e} onClick={() => { const [c] = addText('plain', [e]); store.edit(() => { const x = store.clip(c.id)!; x.text!.size = 0.28; x.ain = { id: 'elastic', dur: 0.7 } }) }}>{e}</button>)}</div>}
    {bg && <p class="hint">Als eigener Clip auf der Hauptspur, zum Beispiel hinter Texten.</p>}
    {gens.length > 0 && <div class="grid g3">{gens.map(g => <Tile key={g.id} n={g.n} onClick={() => bg ? addGen(g.id, true) : addGen(g.id, false, 0, Math.max(3, duration(store.project)))}><Live make={demo.gen(g.id, g.blend)} len={8} from={1.3} auto /></Tile>)}</div>}
  </div>
}

function Target({ all, set }: { all: boolean; set: (v: boolean) => void }) {
  return <Seg items={[['c', 'Auf den Clip'], ['a', 'Auf alles']]} v={all ? 'a' : 'c'} onChange={v => set(v === 'a')} />
}
function Effects() {
  useStore(); useEmitter(mediaReady); setSubject()
  const [cat, set] = useState('Stile'), [q, setQ] = useState(''), [all, setAll] = useState(false)
  const list = useMemo(() => q.trim() ? FX.filter(f => has(f.n, q)) : FX.filter(f => f.cat === cat), [cat, q])
  const c = targets()[0]
  const style = (id: string) => {
    if (all) { const s = STYLES.find(s => s.id === id)!; addAdjust(s.fx.map(([type, p]) => ({ type, p })), s.look?.[0]); return }
    const t = targets()
    if (!t.length) return store.toast('Füge zuerst ein Video oder Foto hinzu')
    store.edit(() => t.forEach(c => applyStyle(c, id)))
  }
  return <div class="pan">
    <Search v={q} set={setQ} ph="Effekt suchen" /><Target all={all} set={setAll} />
    {!q && <Chips items={['Stile', ...FX_CATS].map(c => [c, c])} v={cat} onChange={set} />}
    {!q && cat === 'Stile' ? <div class="grid g3">{STYLES.map(s => <Tile key={s.id} n={s.n} onClick={() => style(s.id)}><Live make={demo.style(s.id)} len={6} from={0.52} auto /></Tile>)}</div>
      : <div class="grid g3">{list.map(f => { const have = !all && c?.fx.find(x => x.type === f.id); return <Tile key={f.id} n={f.n} on={!!have} onClick={() => { if (have && c) store.edit(() => { c.fx = c.fx.filter(x => x !== have); for (const k of Object.keys(c.kf)) if (k.startsWith(`fx:${have.id}:`)) delete c.kf[k] }); else addFx(f.id, all ? 'all' : 'clip') }}><Live make={demo.fx(f.id)} len={6} from={0.52} auto /></Tile> })}{!list.length && <p class="empty">Kein Effekt mit diesem Namen.</p>}</div>}
  </div>
}
function Looks() {
  useStore(); useEmitter(mediaReady); setSubject()
  const [cat, set] = useState('Kino'), [all, setAll] = useState(false)
  const t = targets(), c = t[0]
  const go = (id: string) => {
    if (all) { store.edit(p => { for (const c of p.clips) if (c.kind === 'video' || c.kind === 'image') c.look = id ? { id, amt: 1 } : undefined }); return }
    if (!t.length) return store.toast('Füge zuerst ein Video oder Foto hinzu')
    store.edit(() => t.forEach(c => { if (!id || c.look?.id === id) delete c.look; else c.look = { id, amt: c.look?.amt ?? 1 } }))
  }
  return <div class="pan"><Target all={all} set={setAll} /><Chips items={LOOK_CATS.map(c => [c, c])} v={cat} onChange={set} />
    {c?.look && !all && <Slider label="Stärke" v={c.look.amt} min={0} max={1} step={0.01} def={1} unit={100} suffix=" %" onChange={v => store.edit(() => { for (const c of targets()) if (c.look) c.look.amt = v })} />}
    <div class="grid g3"><Tile n="Ohne" on={!c?.look} onClick={() => go('')}><span class="no" /></Tile>{LOOKS.filter(l => l.cat === cat).map(l => <Tile key={l.id} n={l.n} on={c?.look?.id === l.id} onClick={() => go(l.id)}><Live make={demo.look(l.id)} from={0.5} /></Tile>)}</div></div>
}
function Transitions() {
  useStore(); useEmitter(mediaReady); setSubject()
  const [cat, set] = useState('Beliebt'), js = joins(store.project), j = nearestJoin()
  const go = (id: string) => { if (!j) return store.toast('Ein Übergang braucht zwei Clips hintereinander'); store.edit(() => setTrans(j, j.trans?.id === id ? '' : id)); if (j.trans) { const a = Math.max(0, j.start - j.trans.dur / 2 - 0.4); store.seek(a); player.play(); const stop = j.start + j.trans.dur / 2 + 0.4; const off = store.tick.on(() => { if (store.time > stop) { off(); player.pause() } if (!player.audio.running) off() }) } }
  return <div class="pan">
    {j ? <p class="hint">Schnitt {js.indexOf(j) + 1} von {js.length}, bei {time(j.start, true)}. Tippe in der Zeitleiste auf einen Schnitt, um ihn zu wählen.</p> : <p class="hint">Ein Übergang braucht zwei Clips hintereinander auf der Hauptspur.</p>}
    {j?.trans && <><Slider label="Dauer" v={j.trans.dur} min={0.1} max={2} step={0.05} def={0.6} suffix=" s" onChange={v => store.edit(() => setTrans(j, j.trans!.id, v))} /><div class="row2"><button class="btn" onClick={() => { const { id, dur } = j.trans!; store.edit(() => js.forEach(c => setTrans(c, id, dur))); store.toast(`Auf ${js.length} Schnitte gelegt`, 'ok') }}>Auf alle Schnitte</button><button class="btn" onClick={() => store.edit(() => js.forEach(c => delete c.trans))}>Alle entfernen</button></div></>}
    <Chips items={TRANS_CATS.map(c => [c, c])} v={cat} onChange={set} />
    <div class="grid g3">{TRANS.filter(t => t.cat === cat).map(t => <Tile key={t.id} n={t.n} on={j?.trans?.id === t.id} onClick={() => go(t.id)}><Live make={demo.trans(t.id)} len={2} from={0.95} auto /></Tile>)}</div>
  </div>
}
export { Toggle, mediaOf }
