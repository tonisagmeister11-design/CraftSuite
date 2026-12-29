import { ALL_FORMATS, BlobSource, CanvasSink, Input, type InputAudioTrack, type InputVideoTrack } from 'mediabunny'
import { db } from './db'
import { uid, type MediaRef, type Project } from './model'
import { Emitter, store } from './store'
import { analyse, type Analysis } from './analyse'
import { pcmOf } from './pcm'
import { synthInfo } from './synth'
import { scene } from '../lib/scenes'

export interface Asset {
  id: string; type: MediaRef['type']; blob?: Blob; synth?: string
  offset?: number // where the recording starts inside the file, same for picture and sound
  input?: Input; video?: InputVideoTrack; audio?: InputAudioTrack; canDecode?: boolean
  bitmap?: ImageBitmap | HTMLCanvasElement
  url?: string
  thumbs: Map<number, HTMLCanvasElement>; thumbStep: number; thumbing?: boolean
  an?: Analysis; analysing?: boolean; missing?: boolean
}
export const assets = new Map<string, Asset>()
const loading = new Map<string, Promise<Asset>>()
export const mediaReady = new Emitter()
export const hasWebCodecs = typeof VideoDecoder !== 'undefined'

const canvasFrom = (src: CanvasImageSource, w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height)
  return c
}
async function decodeImage(blob: Blob): Promise<ImageBitmap | HTMLCanvasElement> {
  const MAX = 3072
  try {
    const b = await createImageBitmap(blob, { imageOrientation: 'from-image' })
    if (Math.max(b.width, b.height) <= MAX) return b
    const k = MAX / Math.max(b.width, b.height)
    const c = canvasFrom(b, b.width * k, b.height * k)
    b.close()
    return c
  } catch {
    // SVG and formats only <img> can read (HEIC in Safari).
    const url = URL.createObjectURL(blob)
    try {
      const im = new Image()
      im.src = url
      await im.decode()
      const w = im.naturalWidth || 1024, h = im.naturalHeight || 1024
      const k = Math.min(1, MAX / Math.max(w, h)) * (blob.type.includes('svg') ? Math.max(1, 1024 / Math.max(w, h)) : 1)
      return canvasFrom(im, w * k, h * k)
    } finally { URL.revokeObjectURL(url) }
  }
}

/** Open the stored file of a media entry (once). */
export function load(ref: MediaRef): Promise<Asset> {
  const have = loading.get(ref.id)
  if (have) return have
  const p = (async () => {
    const a: Asset = { id: ref.id, type: ref.type, thumbs: new Map(), thumbStep: 1, synth: ref.synth }
    assets.set(ref.id, a)
    if (ref.synth?.startsWith('scene:')) a.bitmap = scene(+ref.synth.slice(6))
    else if (!ref.synth) {
      a.blob = await db.get<Blob>('media', ref.id).catch(() => undefined)
      if (!a.blob) {
        a.missing = true
        mediaReady.emit()
        return a
      }
      if (ref.type === 'image') a.bitmap = await decodeImage(a.blob)
      else {
        a.input = new Input({ source: new BlobSource(a.blob), formats: ALL_FORMATS })
        try {
          a.audio = (await a.input.getPrimaryAudioTrack()) ?? undefined
          if (ref.type === 'video') {
            a.video = (await a.input.getPrimaryVideoTrack()) ?? undefined
            a.canDecode = !!a.video && hasWebCodecs && (await a.video.canDecode())
          }
          a.offset = await startOf(a.video, a.audio)
        } catch { a.canDecode = false }
        if (ref.type === 'video' && !a.canDecode) a.url = URL.createObjectURL(a.blob)
      }
    }
    mediaReady.emit()
    if (ref.type === 'audio' || ref.hasAudio) void ensureAnalysis(ref, a)
    return a
  })()
  loading.set(ref.id, p)
  p.catch(() => loading.delete(ref.id))
  return p
}
export async function loadProjectMedia(p: Project) {
  await Promise.all(p.media.map(m => load(m).catch(() => null)))
}
export function unloadAll() {
  for (const a of assets.values()) {
    try { a.input?.dispose() } catch { /* already gone */ }
    if (a.url) URL.revokeObjectURL(a.url)
    if (a.bitmap instanceof ImageBitmap) a.bitmap.close()
  }
  assets.clear()
  loading.clear()
}

async function ensureAnalysis(ref: MediaRef, a: Asset) {
  if (a.an || a.analysing) return
  a.analysing = true
  try {
    a.an = ref.synth ? undefined : await db.get<Analysis>('analysis', ref.id)
    if (!a.an) {
      a.an = await analyse(pcmOf(a, ref.dur), ref.dur, ref.type === 'audio' && !ref.synth)
      if (!ref.synth) await db.put('analysis', ref.id, a.an).catch(() => {})
    }
    if (a.an.beats && !ref.beats) {
      // Not an undoable edit: write it into the current project directly.
      const m = store.project.media.find(m => m.id === ref.id) ?? ref
      m.beats = ref.beats = a.an.beats
      m.bpm = ref.bpm = a.an.bpm
      store.touch()
    }
  } catch (e) {
    if (assets.get(ref.id) === a) console.warn('analysis', e)
  } finally {
    a.analysing = false
    mediaReady.emit()
  }
}

const EXT: Record<string, MediaRef['type']> = { mp4: 'video', mov: 'video', m4v: 'video', webm: 'video', mkv: 'video', ts: 'video', mp3: 'audio', wav: 'audio', m4a: 'audio', aac: 'audio', ogg: 'audio', opus: 'audio', flac: 'audio', png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', avif: 'image', heic: 'image', heif: 'image', svg: 'image', bmp: 'image' }
export const ACCEPT = 'video/*,audio/*,image/*,.mkv,.mov,.m4a,.flac'

async function startOf(...t: (InputVideoTrack | InputAudioTrack | null | undefined)[]) {
  const s = await Promise.all(t.filter(x => !!x).map(x => x.getFirstTimestamp()))
  return s.length ? Math.max(0, Math.min(...s)) : 0
}
async function probeElement(blob: Blob): Promise<{ w: number; h: number; dur: number } | null> {
  const url = URL.createObjectURL(blob)
  const v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  try {
    return await new Promise(ok => {
      const to = setTimeout(() => ok(null), 8000)
      v.onloadeddata = () => { clearTimeout(to); ok(v.videoWidth && Number.isFinite(v.duration) ? { w: v.videoWidth, h: v.videoHeight, dur: v.duration } : null) }
      v.onerror = () => { clearTimeout(to); ok(null) }
      v.src = url
      v.load()
    })
  } finally {
    v.removeAttribute('src')
    v.load()
    URL.revokeObjectURL(url)
  }
}

/** Read a file into the library. Throws with a message for people when the file cannot be used. */
export async function importFile(file: File): Promise<MediaRef> {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  let type = (file.type.split('/')[0] as MediaRef['type']) || EXT[ext]
  if (!['video', 'audio', 'image'].includes(type)) type = EXT[ext]
  if (!type) throw new Error(`„${file.name}“ ist kein Video, Bild oder Ton.`)
  const ref: MediaRef = { id: uid(), name: file.name.replace(/\.[^.]+$/, ''), type, w: 0, h: 0, dur: 0, hasAudio: false, size: file.size }
  // Copy the bytes: files picked from cloud folders may vanish later.
  const blob = new Blob([file], { type: file.type })
  if (type === 'image') {
    let b
    try { b = await decodeImage(blob) } catch { throw new Error(`„${file.name}“: Dieses Bildformat kann dein Browser nicht lesen.`) }
    ref.w = b.width
    ref.h = b.height
    ref.dur = 4
    if (b instanceof ImageBitmap) b.close()
  } else {
    const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
    try {
      const v = type === 'video' ? await input.getPrimaryVideoTrack().catch(() => null) : null
      const a = await input.getPrimaryAudioTrack().catch(() => null)
      if (type === 'video' && !v && a) type = ref.type = 'audio'
      ref.hasAudio = !!a
      if (v || a) ref.dur = (await input.computeDuration()) - (await startOf(v, a))
      if (v) {
        ref.w = await v.getDisplayWidth()
        ref.h = await v.getDisplayHeight()
      }
      if (ref.type === 'video' && !(v && hasWebCodecs && (await v.canDecode()))) {
        const q = await probeElement(blob)
        if (!q) throw new Error(`„${file.name}“: Diesen Video-Codec${v ? ` (${(await v.getCodec()) ?? 'unbekannt'})` : ''} kann dein Browser nicht abspielen. Speichere das Video als MP4 (H.264).`)
        Object.assign(ref, q)
      }
      if (ref.type === 'audio' && !ref.dur) {
        const buf = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await blob.arrayBuffer()).catch(() => null)
        if (!buf) throw new Error(`„${file.name}“: Dieses Tonformat kann dein Browser nicht lesen.`)
        ref.dur = buf.duration
      }
    } finally { input.dispose() }
    if (!(ref.dur > 0)) throw new Error(`„${file.name}“ ist leer oder beschädigt.`)
  }
  try { await db.put('media', ref.id, blob) } catch { throw new Error('Kein Speicherplatz mehr im Browser. Lösche alte Projekte und versuche es noch einmal.') }
  return ref
}
export function synthRef(id: string): MediaRef {
  const i = synthInfo(id)
  return { id: 'synth:' + id, name: i.name, type: 'audio', w: 0, h: 0, dur: i.dur, hasAudio: true, size: 0, synth: id, bpm: i.bpm, beats: i.beats }
}

// ---------- thumbnails for the timeline and library ----------
export function thumb(ref: MediaRef, t: number): HTMLCanvasElement | null {
  const a = assets.get(ref.id)
  if (!a) return null
  if (ref.type === 'image') {
    let c = a.thumbs.get(0)
    if (!c && a.bitmap) {
      const k = 120 / a.bitmap.height
      c = canvasFrom(a.bitmap, a.bitmap.width * k, 120)
      a.thumbs.set(0, c)
    }
    return c ?? null
  }
  if (ref.type !== 'video') return null
  if (!a.thumbing && !a.thumbs.size && (a.canDecode || a.url)) void makeThumbs(ref, a)
  const i = Math.round(t / a.thumbStep)
  for (let d = 0; d < 40; d++) {
    const c = a.thumbs.get(i - d) ?? a.thumbs.get(i + d)
    if (c) return c
  }
  return null
}
async function makeThumbs(ref: MediaRef, a: Asset) {
  a.thumbing = true
  const n = Math.min(60, Math.max(2, Math.ceil(ref.dur / 0.6)))
  a.thumbStep = ref.dur / n
  try {
    if (a.canDecode && a.video) {
      const first = a.offset ?? 0
      const sink = new CanvasSink(a.video, { height: 120, fit: 'contain', poolSize: 0 })
      const order = Array.from({ length: n }, (_, i) => i)
      let k = 0
      for await (const f of sink.canvasesAtTimestamps(order.map(i => first + i * a.thumbStep + 0.01))) {
        if (f) a.thumbs.set(k, canvasFrom(f.canvas as HTMLCanvasElement, f.canvas.width, f.canvas.height))
        k++
        if (k === 1 || k % 6 === 0) mediaReady.emit()
      }
    } else if (a.url) {
      const v = document.createElement('video')
      v.muted = true
      v.playsInline = true
      v.src = a.url
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = no })
      for (let i = 0; i < Math.min(12, n); i++) {
        v.currentTime = (i * ref.dur) / 12
        await new Promise(ok => { v.onseeked = ok; setTimeout(ok, 1500) })
        a.thumbs.set(Math.round((i * n) / 12), canvasFrom(v, (120 * v.videoWidth) / v.videoHeight, 120))
      }
    }
  } catch (e) { if (assets.get(ref.id) === a) console.warn('thumbs', e) }
  mediaReady.emit()
}
