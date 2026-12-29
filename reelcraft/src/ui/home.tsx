import { useEffect, useRef, useState } from 'preact/hooks'
import { db, deleteProject, listProjects, type SavedProject } from '../core/db'
import { duration, uid } from '../core/model'
import { createFromTemplate, createProject, FORMATS, importFiles, openProject, readFiles, unpackProject } from '../core/session'
import { ACCEPT, hasWebCodecs } from '../core/media'
import { store } from '../core/store'
import { slotCount, TEMPLATEMAP, TEMPLATES, TEMPLATE_CATS } from '../lib/templates'
import { Chips, Modal, pickFiles, time } from './controls'
import { Icon } from './icons'
import { Live, templateLen, templateProject } from './thumbs'

/** The name is a clip: pull its ends and the letters stretch. */
function Wordmark() {
  const box = useRef<HTMLDivElement>(null), txt = useRef<HTMLSpanElement>(null), st = useRef({ a: 0, b: 1, w0: 1, w1: 1, W: 1 })
  const paint = () => {
    const s = st.current, w = Math.max(30, (s.b - s.a) * s.W), t = txt.current, clip = box.current?.firstElementChild as HTMLElement | null
    if (!t || !clip) return
    const inner = w - 2 * parseFloat(getComputedStyle(clip).paddingLeft), k = Math.min(1, Math.max(0, (inner - s.w0) / (s.w1 - s.w0)))
    t.style.fontStretch = `${50 + k * 100}%`
    t.style.transform = 'none'
    const real = t.offsetWidth || 1
    t.style.transform = `scaleX(${inner / real})`
    clip.style.left = s.a * s.W + 'px'; clip.style.width = w + 'px'
  }
  const measure = () => {
    const s = st.current, t = txt.current, b = box.current
    if (!t || !b) return
    s.W = b.clientWidth
    t.style.transform = 'none'
    t.style.fontStretch = '50%'; s.w0 = t.offsetWidth
    t.style.fontStretch = '150%'; s.w1 = t.offsetWidth
    paint()
  }
  const anim = useRef(0)
  const spring = (a1: number, b1: number, ms = 650) => {
    const s = st.current, a0 = s.a, b0 = s.b, t0 = performance.now()
    cancelAnimationFrame(anim.current)
    const go = () => { const u = Math.min(1, (performance.now() - t0) / ms), e = 1 + 2 ** (-10 * u) * Math.sin((u * 10 - 0.75) * (2 * Math.PI) / 3.6) * (u < 1 ? 1 : 0); s.a = a0 + (a1 - a0) * e; s.b = b0 + (b1 - b0) * e; paint(); if (u < 1) anim.current = requestAnimationFrame(go) }
    go()
  }
  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!calm) { st.current.a = 0; st.current.b = 0.35 }
    let on = true
    void document.fonts.load('800 80px Anybody').then(() => { if (!on) return; measure(); if (!calm) setTimeout(() => spring(0, 1, 900), 120) })
    const ro = new ResizeObserver(measure); ro.observe(box.current!)
    const fl = () => measure()
    document.fonts.addEventListener('loadingdone', fl)
    return () => { on = false; ro.disconnect(); cancelAnimationFrame(anim.current); document.fonts.removeEventListener('loadingdone', fl) }
  }, [])
  const grab = (side: 'a' | 'b') => (e: PointerEvent) => {
    e.preventDefault()
    const el = e.currentTarget as HTMLElement, s = st.current
    cancelAnimationFrame(anim.current)
    el.setPointerCapture(e.pointerId)
    const move = (q: PointerEvent) => { const x = (q.clientX - box.current!.getBoundingClientRect().left) / s.W; if (side === 'a') s.a = Math.min(s.b - 0.22, Math.max(0, x)); else s.b = Math.max(s.a + 0.22, Math.min(1, x)); paint() }
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); spring(0, 1) }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  }
  return <div class="wm" ref={box}><div class="wm-c"><i class="wm-h l" onPointerDown={grab('a')} /><h1><span ref={txt}>ReelCraft</span></h1><i class="wm-h r" onPointerDown={grab('b')} /></div></div>
}

export function Home() {
  const [list, setList] = useState<SavedProject[] | null>(null), [cat, set] = useState('Alle'), [tpl, setTpl] = useState(''), [make, setMake] = useState(false)
  const load = () => listProjects().then(setList).catch(() => setList([]))
  useEffect(() => { void load() }, [])
  const files = async () => { const f = await pickFiles(ACCEPT); if (!f.length) return; await createProject(1080, 1920); await importFiles(f) }
  const project = async () => { const [f] = await pickFiles('', false); if (!f) return; store.set({ busy: 'Projekt wird geöffnet' }); try { const p = await unpackProject(f); store.set({ busy: '' }); await openProject(p) } catch (e) { store.set({ busy: '' }); store.toast((e as Error).message, 'err') } }
  const shown = cat === 'Alle' ? TEMPLATES : TEMPLATES.filter(t => t.cat === cat)
  return <div class="home" onDragOver={e => e.preventDefault()} onDrop={async e => { e.preventDefault(); const f = [...(e.dataTransfer?.files ?? [])]; if (f.length) { await createProject(1080, 1920); await importFiles(f) } }}>
    <header class="hero"><Wordmark />
      <div class="hero-b"><p>Schneiden, animieren, Effekte. Direkt im Browser, ohne Konto und ohne Wasserzeichen.</p>
        <div class="hero-a"><button class="cta" onClick={files}><Icon n="plus" s={22} /> Neues Video</button><button class="cta alt" onClick={() => setMake(true)}>Leeres Projekt</button></div></div>
      {!hasWebCodecs && <p class="hero-w">Dieser Browser ist zu alt zum Exportieren. Am besten läuft ReelCraft in Chrome, Edge oder Safari ab 16.4.</p>}
    </header>
    {list && list.length > 0 && <section class="projs"><h2>Weitermachen</h2><div class="proj-r">{list.map(({ project: p, thumb }) => <Project key={p.id} s={{ project: p, thumb }} reload={load} />)}<button class="proj-o" onClick={project}><Icon n="folder" /> Projektdatei öffnen</button></div></section>}
    <section class="tpls"><div class="tpls-h"><h2>Vorlagen</h2><Chips items={['Alle', ...TEMPLATE_CATS].map(c => [c, c])} v={cat} onChange={set} /></div>
      <div class="wall">{shown.map(t => <button key={t.id} class="tp" onClick={() => setTpl(t.id)}><Live make={templateProject(t.id)} len={Math.min(14, templateLen(t.id))} from={1.6} auto ratio={t.h / t.w} width={190} /><span><b>{t.n}</b><small>{time(templateLen(t.id))}</small></span></button>)}</div></section>
    <footer class="foot">{(!list || !list.length) && <button class="lnk" onClick={project}><Icon n="folder" s={16} /> Projektdatei öffnen</button>}<p>Deine Videos bleiben auf diesem Gerät. Browserdaten löschen entfernt auch deine Projekte, sichere wichtige als Projektdatei.</p></footer>
    {tpl && <TemplateDialog id={tpl} close={() => setTpl('')} />}
    {make && <Modal title="Leeres Projekt" onClose={() => setMake(false)}><div class="fmts xl">{FORMATS.map(([k, n, w, h]) => <button key={k} onClick={() => { setMake(false); void createProject(w, h) }}><i style={{ aspectRatio: `${w}/${h}` }} /><b>{k}</b><small>{n}</small></button>)}</div></Modal>}
  </div>
}
function Project({ s, reload }: { s: SavedProject; reload: () => void }) {
  const p = s.project, [m, set] = useState(false)
  useEffect(() => { if (!m) return; const f = (e: Event) => { if (!(e.target as HTMLElement).closest('.proj-m')) set(false) }; addEventListener('pointerdown', f, true); return () => removeEventListener('pointerdown', f, true) }, [m])
  return <div class="proj"><button class="proj-b" onClick={() => void openProject(p)} style={{ aspectRatio: `${p.w}/${p.h}` }} aria-label={`${p.name} öffnen`}>{s.thumb ? <img src={s.thumb} alt="" /> : <span />}</button>
    <div class="proj-t"><span><b>{p.name}</b><small>{time(duration(p))}, {new Date(p.updated).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}</small></span><button class="ib" onClick={() => set(!m)} aria-label="Mehr"><Icon n="more" s={18} /></button></div>
    {m && <div class="proj-m menu"><button onClick={async () => { const n = prompt('Neuer Name', p.name); set(false); if (n?.trim()) { await db.put('projects', p.id, { project: { ...p, name: n.trim().slice(0, 80) }, thumb: s.thumb }); reload() } }}><Icon n="pen" s={16} /><span>Umbenennen</span></button><button onClick={async () => { const q = structuredClone(p); q.id = uid(); q.name += ' (Kopie)'; q.updated = Date.now(); await db.put('projects', q.id, { project: q, thumb: s.thumb }); set(false); reload() }}><Icon n="dup" s={16} /><span>Duplizieren</span></button><button onClick={async () => { set(false); if (confirm(`„${p.name}“ endgültig löschen?`)) { await deleteProject(p.id); reload() } }}><Icon n="trash" s={16} /><span>Löschen</span></button></div>}</div>
}
export function TemplateDialog({ id, close }: { id: string; close: () => void }) {
  const t = TEMPLATEMAP[id], p = templateProject(id)(), n = slotCount(p), [busy, set] = useState(false)
  const go = async (pick: boolean) => {
    const f = pick ? await pickFiles('video/*,image/*') : []
    if (pick && !f.length) return
    set(true)
    try { await createFromTemplate(id, f); if (store.open) { close(); if (!pick && n) store.toast('Tippe auf einen Platzhalter, um dein eigenes Video einzusetzen') } } catch (e) { store.toast((e as Error).message, 'err') }
    set(false)
  }
  void readFiles
  return <Modal title={t.n} onClose={close} wide><div class="td"><div class={'td-p' + (t.w > t.h ? ' land' : '')}><Live make={templateProject(id)} len={templateLen(id)} from={1.6} auto ratio={t.h / t.w} width={t.w > t.h ? 460 : 300} /></div>
    <div class="td-i"><p>{n ? `Platz für ${n} ${n === 1 ? 'Clip' : 'Clips'}` : 'Reine Animation, ohne eigene Clips'}. Dauer {time(templateLen(id))}, mit Musik. Texte, Schnitte und Effekte kannst du danach alle ändern.</p>{t.tip && <p class="hint">{t.tip}</p>}
      {n > 0 && <button class="btn pri xl" disabled={busy} onClick={() => go(true)}>{busy ? 'Moment …' : 'Videos oder Fotos wählen'}</button>}<button class={'btn xl' + (n ? '' : ' pri')} disabled={busy} onClick={() => go(false)}>{n ? 'Erst mal ansehen' : 'Verwenden'}</button>{n > 1 && <p class="hint">Weniger als {n}? Dann werden sie wiederholt.</p>}</div></div></Modal>
}
