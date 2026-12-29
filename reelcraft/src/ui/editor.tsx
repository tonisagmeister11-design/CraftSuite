import { useEffect, useRef, useState } from 'preact/hooks'
import { duration, trackClips, isVisual, type Clip } from '../core/model'
import { player } from '../core/player'
import { closeProject, FORMATS, importFiles, save, saveState } from '../core/session'
import { ACCEPT } from '../core/media'
import { addText, setFormat } from '../core/actions'
import { meter } from '../core/audio'
import { store, useEmitter, useStore } from '../core/store'
import { Modal, pickFiles, time } from './controls'
import { ExportDialog } from './exportdlg'
import { Icon } from './icons'
import { Inspector, tabsFor } from './inspector'
import { Library, PANELS, showText } from './library'
import { Stage } from './stage'
import { fitZoom, setZoom, Timeline } from './timeline'

const B = ({ i, n, f, on, off, k, c }: { i: string; n: string; f: () => void; on?: boolean; off?: boolean; k?: string; c?: string }) =>
  <button class={'ib' + (on ? ' on' : '') + (c ? ' ' + c : '')} onClick={f} disabled={off} title={k ? `${n} (${k})` : n} aria-label={n} aria-pressed={on}><Icon n={i} /></button>
const marker = () => store.edit(p => { const i = p.markers.findIndex(m => Math.abs(m.t - store.time) < 0.05); if (i >= 0) p.markers.splice(i, 1); else p.markers.push({ t: store.time, c: '#ffc83d' } as typeof p.markers[0]) })
const jump = (d: number) => { const s = [0, duration(store.project), ...store.project.clips.flatMap(c => [c.start, c.start + c.dur])].sort((a, b) => a - b), t = d > 0 ? s.find(x => x > store.time + 0.01) : s.reverse().find(x => x < store.time - 0.01); if (t !== undefined) player.seek(t) }
const full = () => { const e = document.querySelector('.stage') as any; if (document.fullscreenElement) void document.exitFullscreen(); else if (e?.requestFullscreen) void e.requestFullscreen().catch(() => {}); else document.body.classList.toggle('max') }

export function Editor() {
  useStore()
  useEffect(() => { const t = setTimeout(fitZoom, 60); addEventListener('keydown', keys); return () => { clearTimeout(t); removeEventListener('keydown', keys) } }, [])
  // The phone's back button leaves the sheet first, then the project.
  useEffect(() => { history.pushState({ rc: 1 }, ''); const f = () => { if (store.ui.dialog || store.ui.sheet) { store.set({ dialog: '', sheet: '' }); history.pushState({ rc: 1 }, '') } else void closeProject() }; addEventListener('popstate', f); return () => removeEventListener('popstate', f) }, [])
  const full = store.project.clips.length > 0, was = useRef(full)
  useEffect(() => { if (full && !was.current) fitZoom(); was.current = full }, [full])
  useEffect(() => () => document.body.classList.remove('max'), [])
  const paste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); void importFiles(f) } }
  useEffect(() => { addEventListener('paste', paste); return () => removeEventListener('paste', paste) }, [])
  return <>{store.ui.mobile ? <Phone /> : <Desk />}{store.ui.dialog === 'export' && <ExportDialog />}{store.ui.dialog === 'keys' && <Keys />}{store.ui.dialog === 'format' && <Modal title="Format" onClose={() => store.set({ dialog: '' })}><div class="fmts xl">{FORMATS.map(([k, n, w, h]) => <button key={k} class={store.project.w * h === store.project.h * w ? 'on' : ''} onClick={() => { setFormat(w, h); store.set({ dialog: '' }) }}><i style={{ aspectRatio: `${w}/${h}` }} /><b>{k}</b><small>{n}</small></button>)}</div></Modal>}</>
}
const Clock = () => { useEmitter(store.tick); return <span class="clock"><b>{time(store.time, true)}</b> / {time(duration(store.project), true)}</span> }
const leave = () => history.back()
const fmtName = () => FORMATS.find(([, , w, h]) => store.project.w * h === store.project.h * w)?.[0] ?? `${store.project.w}×${store.project.h}`
function Meter() {
  const r = useRef<HTMLCanvasElement>(null)
  useEffect(() => { let raf = 0, l = 0; const b = new Uint8Array(512); const run = () => { raf = requestAnimationFrame(run); const c = r.current!; let v = 0; const m = meter; if (m && player.audio.running) { m.getByteTimeDomainData(b); for (const x of b) v = Math.max(v, Math.abs(x - 128) / 128) } l = Math.max(v, l * 0.88); const g = c.getContext('2d')!; g.clearRect(0, 0, 60, 6); g.fillStyle = 'rgba(246,241,234,.14)'; g.fillRect(0, 0, 60, 6); g.fillStyle = l > 0.96 ? '#ff4a1c' : '#35c46a'; g.fillRect(0, 0, 60 * Math.min(1, l), 6) }; run(); return () => cancelAnimationFrame(raf) }, [])
  return <canvas ref={r} width={60} height={6} class="meter" aria-hidden="true" />
}
function Desk() {
  const u = store.ui, [h, setH] = useState(() => +(localStorage.getItem('rc.tl') ?? 0) || Math.round(Math.min(330, innerHeight * 0.36)))
  const drag = (e: PointerEvent) => { const el = e.currentTarget as HTMLElement, y = e.clientY, h0 = h; el.setPointerCapture(e.pointerId); const mv = (q: PointerEvent) => { const n = Math.max(150, Math.min(innerHeight - 300, h0 + y - q.clientY)); setH(n); localStorage.setItem('rc.tl', String(n)) }; const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up) }; el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up) }
  return <div class="desk" style={{ gridTemplateRows: `52px minmax(0,1fr) ${h}px` }}>
    <header class="top"><B i="back" n="Zur Übersicht" f={leave} /><input class="pname" value={store.project.name} aria-label="Projektname" onInput={e => { const v = e.currentTarget.value.slice(0, 80); store.edit(p => { p.name = v }, 'name') }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur() }} /><small class="saved">{saveState === 'error' ? 'Nicht gespeichert' : saveState === 'dirty' ? 'Speichert …' : 'Gespeichert'}</small>
      <span class="sp" /><B i="undo" n="Rückgängig" k="Strg Z" f={() => store.undo()} off={!store.canUndo} /><B i="redo" n="Wiederholen" k="Strg ⇧ Z" f={() => store.redo()} off={!store.canRedo} /><button class="btn" onClick={() => store.set({ dialog: 'format' })}>{fmtName()}</button><button class={'btn' + (u.panel === 'ai' ? ' on' : '')} onClick={() => store.set({ panel: 'ai' })}><Icon n="ai" s={17} /> KI</button><B i="settings" n="Tastenkürzel" k="?" f={() => store.set({ dialog: 'keys' })} /><button class="btn pri" onClick={() => store.set({ dialog: 'export' })} disabled={!store.project.clips.length}><Icon n="export" s={17} /> Exportieren</button></header>
    <div class="mid"><nav class="rail" aria-label="Bibliothek">{PANELS.map(([k, n, i]) => <button key={k} class={u.panel === k ? 'on' : ''} aria-pressed={u.panel === k} onClick={() => store.set({ panel: k })}><Icon n={i} s={21} /><span>{n}</span></button>)}</nav>
      <aside class="lib" key={u.panel}><Library id={u.panel} /></aside>
      <main class="cen"><Stage /><div class="trans"><Meter /><span class="sp" /><B i="prev" n="Zum vorigen Schnitt" k="↑" f={() => jump(-1)} /><button class="play" onClick={() => player.toggle()} aria-label={u.playing ? 'Pause' : 'Abspielen'} title="Leertaste"><Icon n={u.playing ? 'pause' : 'play'} s={22} /></button><B i="next" n="Zum nächsten Schnitt" k="↓" f={() => jump(1)} /><Clock /><span class="sp" /><B i="loop" n="Endlos abspielen" on={player.loop} f={() => { player.loop = !player.loop; store.change.emit() }} /><B i="full" n="Vollbild" k="F" f={full} /></div></main>
      <aside class="ins"><Inspector /></aside></div>
    <section class="bot"><div class="grab" onPointerDown={drag} aria-hidden="true" /><div class="tbar"><B i="split" n="Teilen" k="S" f={() => store.splitAt()} /><B i="trash" n="Löschen" k="Entf" f={() => store.remove()} off={!u.sel.length} /><B i="dup" n="Duplizieren" k="Strg D" f={() => store.duplicate()} off={!u.sel.length} /><B i="marker" n="Markierung" k="M" f={marker} /><span class="sep" /><B i="magnet" n="Lücken automatisch schließen" on={u.magnet} f={() => { store.set({ magnet: !u.magnet }); if (store.ui.magnet) store.edit(() => store.magnetic(() => {})) }} /><B i="snap" n="Einrasten" k="N" on={u.snap} f={() => store.set({ snap: !u.snap })} /><span class="sp" /><B i="zoomout" n="Kleiner" k="−" f={() => setZoom(u.zoom / 1.35)} /><B i="fit" n="Alles zeigen" k="⇧ Z" f={fitZoom} /><B i="zoomin" n="Größer" k="+" f={() => setZoom(u.zoom * 1.35)} /></div><Timeline /></section>
  </div>
}
function Phone() {
  const u = store.ui, c = store.sel ?? store.sels[0], s = u.sheet, ins = s.startsWith('i:'), bar = useRef<HTMLElement>(null)
  useEffect(() => { if (s && ins && !c) store.set({ sheet: '' }) }, [s, c?.id])
  useEffect(() => { bar.current?.scrollTo({ left: 0 }) }, [c?.id])
  const add = async () => { const f = await pickFiles(ACCEPT); if (f.length) void importFiles(f) }
  const title = ins ? tabsFor(c).find(t => 'i:' + t[0] === s)?.[1] ?? '' : PANELS.find(p => p[0] === s)?.[1] ?? (s === 'project' ? 'Projekt' : '')
  const tool = (i: string, n: string, f: () => void, cl = '') => <button key={n} class={cl} onClick={f}><Icon n={i} s={22} /><span>{n}</span></button>
  return <div class={'phone' + (s ? ' open' : '')}>
    <header class="top"><B i="back" n="Zur Übersicht" f={leave} /><button class="fmt" onClick={() => store.set({ sheet: '', dialog: 'format' })}>{fmtName()}</button><span class="sp" /><B i="undo" n="Rückgängig" f={() => store.undo()} off={!store.canUndo} /><B i="redo" n="Wiederholen" f={() => store.redo()} off={!store.canRedo} /><button class="btn pri" onClick={() => store.set({ dialog: 'export', sheet: '' })} disabled={!store.project.clips.length}>Export</button></header>
    <Stage />
    <div class="trans"><Clock /><button class="play" onClick={() => player.toggle()} aria-label={u.playing ? 'Pause' : 'Abspielen'}><Icon n={u.playing ? 'pause' : 'play'} s={24} /></button><span class="tr-r"><button class="ib ai-b" onClick={() => store.set({ sheet: s === 'ai' ? '' : 'ai' })} aria-label="KI"><Icon n="ai" /></button><B i="full" n="Vollbild" f={full} /></span></div>
    <section class="bot"><Timeline />{!s && <button class="fab" onClick={add} aria-label="Videos oder Fotos hinzufügen"><Icon n="plus" s={24} /></button>}</section>
    <nav class="tools" ref={bar} aria-label="Werkzeuge">{c ? <>
      {tool('back', 'Zurück', () => store.set({ sel: [], sheet: '' }), 'bk')}{tool('split', 'Teilen', () => store.splitAt())}
      {tabsFor(c).map(([k, n, i]) => tool(i, n, () => store.set({ sheet: 'i:' + k, kfKey: '' }), s === 'i:' + k ? 'on' : ''))}
      {(c.kind === 'video' || c.kind === 'image') && tool('look', 'Looks', () => store.set({ sheet: 'look' }))}
      {tool('dup', 'Doppeln', () => store.duplicate())}{c.kind === 'video' && tool('freeze', 'Standbild', () => store.freeze())}{c.kind === 'video' && tool('reverse', 'Rückwärts', () => store.edit(() => { c.reverse = !c.reverse }))}{c.kind === 'video' && tool('detach', 'Ton lösen', () => store.detachAudio(c))}
      {isVisual(c) && store.project.tracks.filter(t => t.kind === 'video').length > 0 && !store.track(c.track)?.main && tool('front', 'Nach vorn', () => front(c))}
      {tool('trash', 'Löschen', () => { store.remove(); store.set({ sheet: '' }) })}</> : <>{PANELS.map(([k, n, i]) => tool(i, n, () => store.set({ sheet: k }), s === k ? 'on' : ''))}{tool('settings', 'Projekt', () => store.set({ sheet: 'project' }), s === 'project' ? 'on' : '')}</>}</nav>
    {s && <Sheet key={ins ? 'i' + c?.id : 'l'} title={title} tabs={ins ? tabsFor(c).map(([k, n]) => ['i:' + k, n]) : s === 'project' || s === 'ai' ? [] : PANELS.filter(q => q[0] !== 'ai').map(([k, n]) => [k, n])} s={s}>{ins ? <Inspector tab={s.slice(2)} /> : s === 'project' ? <ProjectOnly /> : <Library id={s} />}</Sheet>}
  </div>
}
/** Bottom sheet: pull it down to close, switch tools in its header. */
function Sheet({ title, tabs, s, children }: { title: string; tabs: string[][]; s: string; children: preact.ComponentChildren }) {
  const ref = useRef<HTMLDivElement>(null), y0 = useRef(0)
  useEffect(() => { const r = ref.current?.querySelector('.stabs'), o = r?.querySelector<HTMLElement>('.on'); if (r && o) r.scrollTo({ left: o.offsetLeft - r.clientWidth / 2 + o.offsetWidth / 2, behavior: 'smooth' }); ref.current?.querySelector('.sheet-b')?.scrollTo({ top: 0 }) }, [s])
  const down = (e: PointerEvent) => {
    y0.current = e.clientY
    const el = ref.current!, move = (q: PointerEvent) => { const d = q.clientY - y0.current; if (d > 8) el.style.transform = `translateY(${d - 8}px)` }
    const up = (q: PointerEvent) => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (q.clientY - y0.current > 80) store.set({ sheet: '' }); else el.style.transform = '' }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up)
  }
  return <div class="sheet" ref={ref} role="dialog" aria-label={title}><header onPointerDown={down}>{tabs.length ? <div class="stabs" role="tablist">{tabs.map(([k, n]) => <button key={k} role="tab" aria-selected={k === s} class={k === s ? 'on' : ''} onClick={() => store.set({ sheet: k, kfKey: '' })}>{n}</button>)}</div> : <h2>{title}</h2>}<button class="ib" onClick={() => store.set({ sheet: '' })} aria-label="Fertig"><Icon n="check" s={22} /></button></header><div class="sheet-b" key={s}>{children}</div></div>
}
const ProjectOnly = () => { useEffect(() => { if (store.ui.sel.length) store.select([]) }, []); return <Inspector /> }
function front(c: Clip) {
  store.edit(p => { const vs = p.tracks.filter(t => t.kind === 'video'), i = vs.findIndex(t => t.id === c.track), n = vs[i + 1]; const id = n && store.free(n.id, c.start, c.dur, [c.id]) ? n.id : store.addTrack('video').id; c.track = id; store.tidy() })
  void trackClips
}
const LIST: [string, string][] = [['Leertaste', 'Abspielen, Pause'], ['S', 'Teilen'], ['Entf', 'Löschen'], ['Strg Z / Strg ⇧ Z', 'Rückgängig, Wiederholen'], ['Strg C / X / V', 'Kopieren, Ausschneiden, Einfügen'], ['Strg ⇧ V', 'Stil einfügen'], ['Strg D', 'Duplizieren'], ['Strg A', 'Alles auswählen'], ['← / →', 'Ein Bild zurück, vor (mit ⇧ zehn)'], ['↑ / ↓', 'Voriger, nächster Schnitt'], ['Pos1 / Ende', 'Anfang, Ende'], ['M', 'Markierung setzen'], ['Q / W', 'Clip links, rechts vom Abspielkopf kürzen'], ['T', 'Text hinzufügen'], ['N', 'Einrasten an, aus'], ['+ / −', 'Zeitleiste zoomen'], ['⇧ Z', 'Alles zeigen'], ['F', 'Vollbild'], ['Strg K', 'KI fragen'], ['Strg E', 'Exportieren'], ['Strg Mausrad', 'Über der Vorschau: Element vergrößern'], ['Alt beim Ziehen', 'Ohne Einrasten']]
const Keys = () => <Modal title="Tastenkürzel" onClose={() => store.set({ dialog: '' })} wide><dl class="keys">{LIST.map(([k, n]) => <div key={k}><dt><kbd>{k}</kbd></dt><dd>{n}</dd></div>)}</dl></Modal>
function cutSide(left: boolean) {
  const t = store.time, c = store.sel && t > store.sel.start && t < store.sel.start + store.sel.dur ? store.sel : trackClips(store.project, store.main.id).find(c => t > c.start + 0.03 && t < c.start + c.dur - 0.03)
  if (!c || store.locked(c)) return store.toast('Setze den Abspielkopf in einen Clip')
  store.beginDrag(); store.splitAt(t, [c.id])
  const o = trackClips(store.project, c.track).find(x => x.id !== c.id && Math.abs(x.start - t) < 0.01), start = c.start
  store.remove([left ? c.id : o?.id ?? ''].filter(Boolean))
  if (left && o && !store.ui.magnet) store.edit(() => { o.start = t })
  store.endDrag()
  if (left && store.ui.magnet) store.seek(start)
}
function keys(e: KeyboardEvent) {
  const el = e.target as HTMLElement
  if (el.closest('input,textarea,select,[contenteditable]') || !store.open) return
  const c = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), f = 1 / store.project.fps
  if (store.ui.dialog || store.ui.busy) return
  const map: Record<string, () => void> = c ? {
    z: () => e.shiftKey ? store.redo() : store.undo(), y: () => store.redo(), c: () => store.copy(), x: () => { store.copy(); store.remove() }, v: () => e.shiftKey ? store.pasteStyle() : store.paste(), d: () => store.duplicate(), a: () => store.select(store.project.clips.map(c => c.id)),
    s: () => { void save().then(() => store.toast('Gespeichert', 'ok')) }, e: () => { if (store.project.clips.length) store.set({ dialog: 'export' }) }, k: () => { store.set(store.ui.mobile ? { sheet: 'ai' } : { panel: 'ai' }); setTimeout(() => (document.querySelector('.ai-in textarea, #gk') as HTMLElement | null)?.focus(), 50) },
  } : {
    ' ': () => player.toggle(), s: () => store.splitAt(), delete: () => store.remove(), backspace: () => store.remove(), m: marker, n: () => store.set({ snap: !store.ui.snap }), f: full, q: () => cutSide(true), w: () => cutSide(false),
    t: () => { showText(addText('plain')); store.set({ insp: 'text' }) }, '+': () => setZoom(store.ui.zoom * 1.35), '=': () => setZoom(store.ui.zoom * 1.35), '-': () => setZoom(store.ui.zoom / 1.35), z: () => { if (e.shiftKey) fitZoom() },
    arrowleft: () => { player.pause(); store.seek(store.time - f * (e.shiftKey ? 10 : 1)) }, arrowright: () => { player.pause(); store.seek(store.time + f * (e.shiftKey ? 10 : 1)) }, arrowup: () => jump(-1), arrowdown: () => jump(1), home: () => player.seek(0), end: () => player.seek(duration(store.project)), '?': () => store.set({ dialog: 'keys' }), escape: () => store.set({ sel: [], sheet: '' }),
  }
  // Native paste brings files from the clipboard; only paste clips when we copied some.
  const fn = map[k]
  if (!fn) return
  if (c && k === 'v' && !store.hasClipboard) return
  e.preventDefault()
  fn()
}
