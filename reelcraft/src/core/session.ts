// Opening, saving and sharing projects.
import { buildTemplate, fillSlots } from '../lib/templates'
import { db, type SavedProject } from './db'
import { assets, importFile, load, loadProjectMedia, unloadAll } from './media'
import { newClip, newProject, sliceClip, trackClips, uid, type Clip, type MediaRef, type Project } from './model'
import { player } from './player'
import { store } from './store'

export const FORMATS: [string, string, number, number][] = [
  ['9:16', 'Reels, TikTok, Shorts', 1080, 1920], ['16:9', 'YouTube, Kino', 1920, 1080], ['1:1', 'Quadrat', 1080, 1080],
  ['4:5', 'Instagram-Beitrag', 1080, 1350], ['4:3', 'Retro', 1440, 1080], ['21:9', 'Breitbild', 2520, 1080],
]
let timer = 0
let saving: Promise<void> = Promise.resolve()
export let saveState: 'saved' | 'dirty' | 'error' = 'saved'
export function save(): Promise<void> {
  clearTimeout(timer)
  timer = 0
  if (!store.open) return saving
  const project = structuredClone(store.project), thumb = player.snapshot()
  saving = saving.then(async () => {
    try {
      const old = thumb ? null : await db.get<SavedProject>('projects', project.id)
      await db.put('projects', project.id, { project, thumb: thumb || old?.thumb || '' })
      saveState = timer ? 'dirty' : 'saved'
      store.change.emit()
    } catch (e) {
      console.error(e)
      if (saveState !== 'error') store.toast('Speichern fehlgeschlagen: Der Browser hat keinen Platz mehr.', 'err')
      saveState = 'error'
    }
  })
  return saving
}
store.saved.on(() => {
  if (!store.open) return
  if (saveState === 'saved') saveState = 'dirty'
  clearTimeout(timer)
  timer = window.setTimeout(() => void save(), 900)
})
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.hidden && timer) void save() })
  window.addEventListener('pagehide', () => { if (timer) void save() })
}

export async function openProject(p: Project) {
  unloadAll()
  store.load(p)
  void navigator.storage?.persist?.()
  await loadProjectMedia(p)
  const gone = p.media.filter(m => assets.get(m.id)?.missing)
  if (gone.length) store.toast(`${gone.length} Datei${gone.length > 1 ? 'en fehlen' : ' fehlt'} in diesem Browser`, 'err')
  store.saved.emit()
}
export async function closeProject() {
  player.pause()
  await save()
  store.open = false
  player.detach()
  unloadAll()
  store.change.emit()
}
export const createProject = (w: number, h: number) => openProject(newProject(w, h, 30, `Video ${new Date().toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}`))

/** Read files one after the other and report the ones that did not work. */
export async function readFiles(files: File[]): Promise<MediaRef[]> {
  const out: MediaRef[] = [], bad: string[] = []
  for (let i = 0; i < files.length; i++) {
    store.set({ busy: files.length > 1 ? `Lese Datei ${i + 1} von ${files.length}` : 'Lese Datei' })
    try { out.push(await importFile(files[i])) } catch (e) { bad.push((e as Error).message) }
  }
  store.set({ busy: '' })
  if (bad.length) store.toast(bad[0] + (bad.length > 1 ? ` (und ${bad.length - 1} weitere)` : ''), 'err')
  return out
}
export async function createFromTemplate(id: string, files: File[] = []) {
  const media = files.length ? await readFiles(files) : []
  if (files.length && !media.length) return
  const p = buildTemplate(id)
  const pics = media.filter(m => m.type !== 'audio')
  fillSlots(p, pics)
  await openProject(p)
}

export const clipFor = (m: MediaRef, start = 0): Clip =>
  newClip(m.type === 'audio' ? 'audio' : m.type, '', start, m.type === 'image' ? 4 : m.dur, { media: m.id, name: m.name })

export type Where = 'library' | 'main' | 'overlay'
export function placeMedia(m: MediaRef, where: Where = 'main', at = store.time) {
  store.edit(p => { if (!p.media.some(x => x.id === m.id)) p.media.push(m) })
  void load(m)
  if (where === 'library') return
  const c = clipFor(m, m.type === 'audio' || where === 'overlay' ? at : 0)
  if (where === 'overlay' && m.type !== 'audio') c.p.scale = 0.6
  if (m.type === 'audio' || where === 'overlay') store.add(c)
  else {
    // The first clip decides: insert at the playhead, or append when the playhead is at the end.
    const list = trackClips(store.project, store.main.id)
    store.add(c, { main: true, at: list.length ? at : 0 })
  }
}
export async function importFiles(files: File[], where: Where = 'main') {
  const refs = await readFiles(files)
  if (!refs.length) return
  const wasDrag = store.project.clips.length === 0
  store.beginDrag()
  // An empty project takes over the shape of the first video or photo when it is clearly different.
  const first = refs.find(r => r.w)
  if (wasDrag && where === 'main' && first && store.project.name.startsWith('Video ')) {
    const land = first.w > first.h * 1.1, p = store.project
    if (land !== p.w > p.h && p.w !== p.h && first.w !== first.h) [p.w, p.h] = [p.h, p.w]
  }
  const from = store.time
  let at = from
  for (const r of refs) {
    placeMedia(r, where, r.type === 'audio' ? from : at)
    if (where === 'main' && r.type !== 'audio') { const c = store.sel; if (c) at = c.start + c.dur }
  }
 
  // Music that is longer than the pictures ends with them; it can be pulled longer again.
  const pics = trackClips(store.project, store.main.id), last = pics[pics.length - 1]
  if (last) store.edit(p => { for (const c of p.clips) if (c.kind === 'audio' && refs.some(r => r.id === c.media)) { const d = last.start + last.dur - c.start; if (d > 1 && d < c.dur) { sliceClip(c, 0, d); c.fadeOut = Math.min(1, d / 4) } } })
  store.endDrag()
  if (refs.length > 1) store.select([])
}

// ---------- project files: move a project between phone and PC ----------
const MAGIC = 'REELCRAFT1\n'
export async function packProject(p: Project): Promise<Blob> {
  const files: { id: string; size: number; type: string }[] = [], blobs: Blob[] = []
  for (const m of p.media) {
    if (m.synth) continue
    const b = await db.get<Blob>('media', m.id)
    if (!b) continue
    files.push({ id: m.id, size: b.size, type: b.type })
    blobs.push(b)
  }
  const head = new TextEncoder().encode(JSON.stringify({ project: p, files }))
  return new Blob([MAGIC, String(head.length).padStart(12, '0'), head, ...blobs], { type: 'application/octet-stream' })
}
export async function unpackProject(f: Blob): Promise<Project> {
  const n = MAGIC.length + 12
  const intro = await f.slice(0, n).text()
  if (!intro.startsWith(MAGIC)) throw new Error('Das ist keine ReelCraft-Projektdatei.')
  const len = +intro.slice(MAGIC.length)
  let data: { project: Project; files: { id: string; size: number; type: string }[] }
  try { data = JSON.parse(await f.slice(n, n + len).text()) } catch { throw new Error('Die Projektdatei ist beschädigt.') }
  const p = data.project
  if (!p || !Array.isArray(p.clips) || !Array.isArray(p.tracks) || !Array.isArray(p.media)) throw new Error('Die Projektdatei ist beschädigt.')
  let at = n + len
  for (const x of data.files) {
    await db.put('media', x.id, new Blob([await f.slice(at, at + x.size).arrayBuffer()], { type: x.type }))
    at += x.size
  }
  p.id = uid()
  return p
}
export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
