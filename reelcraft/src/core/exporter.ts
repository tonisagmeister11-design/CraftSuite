import {
  AudioSample, AudioSampleSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, StreamTarget, WavOutputFormat, WebMOutputFormat,
  canEncodeAudio, canEncodeVideo, type AudioCodec, type VideoCodec,
} from 'mediabunny'
import { registerAacEncoder } from '@mediabunny/aac-encoder'
import { Engine } from '../gl/engine'
import { Mixer, SR } from './audio'
import { Frames } from './frames'
import { loadProjectMedia } from './media'
import { duration, type Project } from './model'

export interface ExportOpts { short: number; fps: number; quality: number; format: 'mp4' | 'hevc' | 'webm' | 'wav' | 'png'; time?: number }
export interface Result { blob: Blob; name: string; w: number; h: number }
export interface Progress { done: number; total: number; stage: string; fps: number }
export class Cancelled extends Error { constructor() { super('Abgebrochen') } }

export const outSize = (p: Project, short: number): [number, number] => {
  const k = short / Math.min(p.w, p.h), e = (x: number) => Math.max(2, Math.round((x * k) / 2) * 2)
  return [e(p.w), e(p.h)]
}
export const bitrate = (w: number, h: number, fps: number, q: number, c: VideoCodec) =>
  Math.round(w * h * fps ** 0.75 * [0.12, 0.24, 0.42][q] * (c === 'avc' || c === 'vp8' ? 1 : 0.65) * 2.6)

async function pickVideo(f: ExportOpts['format'], w: number, h: number, fps: number, q: number): Promise<VideoCodec | null> {
  const order: VideoCodec[] = f === 'hevc' ? ['hevc', 'avc', 'av1', 'vp9'] : f === 'webm' ? ['vp9', 'av1', 'vp8'] : ['avc', 'hevc', 'av1', 'vp9']
  for (const c of order) if (await canEncodeVideo(c, { width: w, height: h, bitrate: bitrate(w, h, fps, q, c) } as any).catch(() => false)) return c
  return null
}
export const canExport = typeof VideoEncoder !== 'undefined'
export async function supportsHevc() { return canExport && canEncodeVideo('hevc', { width: 1920, height: 1080 }).catch(() => false) }

let aac = false
async function pickAudio(webm: boolean): Promise<AudioCodec | null> {
  if (webm) return (await canEncodeAudio('opus').catch(() => false)) ? 'opus' : null
  if (await canEncodeAudio('aac').catch(() => false)) return 'aac'
  if (!aac) { registerAacEncoder(); aac = true }
  if (await canEncodeAudio('aac').catch(() => false)) return 'aac'
  return (await canEncodeAudio('opus').catch(() => false)) ? 'opus' : null
}

export async function exportProject(p: Project, o: ExportOpts, canvas: HTMLCanvasElement, onProgress: (p: Progress) => void, signal: AbortSignal, file?: FileSystemWritableFileStream): Promise<Result> {
  p = structuredClone(p)
  const dur = duration(p)
  const safe = p.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Video'
  const check = () => { if (signal.aborted) throw new Cancelled() }
  if (o.format !== 'png' && dur < 0.04) throw new Error('Das Projekt ist leer.')
  onProgress({ done: 0, total: 1, stage: 'Medien laden', fps: 0 })
  await loadProjectMedia(p)
  await document.fonts.ready
  check()
  const mixer = new Mixer()
  const audible = p.clips.some(c => (c.kind === 'audio' || c.kind === 'video') && !c.mute)

  if (o.format === 'wav') {
    const target = new BufferTarget()
    const out = new Output({ format: new WavOutputFormat(), target })
    const src = new AudioSampleSource({ codec: 'pcm-s16' })
    out.addAudioTrack(src)
    await out.start()
    const total = Math.round(dur * SR)
    for (let s = 0; s < total; s += SR) {
      if (signal.aborted) { await out.cancel(); throw new Cancelled() }
      await addAudio(src, mixer, p, s, Math.min(SR, total - s))
      onProgress({ done: s, total, stage: 'Ton mischen', fps: 0 })
    }
    await out.finalize()
    return { blob: new Blob([target.buffer!], { type: 'audio/wav' }), name: safe + '.wav', w: 0, h: 0 }
  }

  const [w, h] = outSize(p, o.short)
  const frames = new Frames(() => p, () => {}, true)
  const engine = new Engine(canvas, frames)
  let out: Output | null = null
  try {
    if (Math.max(w, h) > engine.limit) throw new Error('Diese Auflösung ist für deine Grafikkarte zu groß.')
    engine.resize(w, h)
    const margin = Math.max(0.05, ...p.clips.map(c => (c.trans?.dur ?? 0) / 2 + 0.05))
    if (o.format === 'png') {
      const t = Math.min(o.time ?? 0, Math.max(0, dur - 0.5 / p.fps))
      await frames.prepare(p, t, margin)
      engine.render(p, t)
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/png'))
      if (!blob) throw new Error('Bild konnte nicht gespeichert werden.')
      return { blob, name: safe + '.png', w, h }
    }
    if (!canExport) throw new Error('Dein Browser kann keine Videos schreiben. Nimm Chrome, Edge oder Safari ab Version 16.4.')
    const codec = await pickVideo(o.format, w, h, o.fps, o.quality)
    if (!codec) throw new Error('Diese Auflösung schafft der Video-Encoder deines Geräts nicht. Wähle eine kleinere.')
    const webm = o.format === 'webm' || codec === 'vp8'
    const acodec = audible ? await pickAudio(webm) : null
    const ext = webm ? 'webm' : 'mp4', mime = webm ? 'video/webm' : 'video/mp4'
    const target = file ? new StreamTarget(file as any, { chunked: true }) : new BufferTarget()
    out = new Output({ format: webm ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: file ? false : 'in-memory' }), target })
    const vs = new CanvasSource(canvas, { codec, bitrate: bitrate(w, h, o.fps, o.quality, codec), keyFrameInterval: 2, latencyMode: 'quality' } as any)
    out.addVideoTrack(vs, { frameRate: o.fps })
    const as = acodec ? new AudioSampleSource({ codec: acodec, bitrate: 192000 }) : null
    if (as) out.addAudioTrack(as)
    await out.start()
    const total = Math.max(1, Math.round(dur * o.fps)), aTotal = Math.round((total / o.fps) * SR)
    let aPos = 0, mark = performance.now(), markN = 0, speed = 0
    for (let i = 0; i < total; i++) {
      check()
      if (engine.lost) throw new Error('Die Grafikkarte hat abgebrochen. Schließe andere Apps und versuche es noch einmal.')
      const t = i / o.fps
      while (as && aPos < aTotal && aPos / SR <= t + 0.5) {
        const n = Math.min(SR / 2, aTotal - aPos)
        await addAudio(as, mixer, p, aPos, n)
        aPos += n
      }
      await frames.prepare(p, t, margin)
      engine.render(p, t)
      await vs.add(t, 1 / o.fps)
      const now = performance.now()
      if (now - mark > 250) {
        speed = ((i + 1 - markN) * 1000) / (now - mark)
        mark = now
        markN = i + 1
        onProgress({ done: i + 1, total, stage: 'Rendern', fps: speed })
        await new Promise(r => setTimeout(r)) // let the page breathe
      }
    }
    while (as && aPos < aTotal) {
      const n = Math.min(SR / 2, aTotal - aPos)
      await addAudio(as, mixer, p, aPos, n)
      aPos += n
    }
    onProgress({ done: total, total, stage: 'Datei schreiben', fps: speed })
    await out.finalize()
    const blob = target instanceof BufferTarget ? new Blob([target.buffer!], { type: mime }) : new Blob([], { type: mime })
    return { blob, name: `${safe}.${ext}`, w, h }
  } catch (e) {
    if (out && out.state !== 'finalized') await out.cancel().catch(() => {})
    throw e
  } finally {
    frames.close()
    engine.dispose()
  }
}
async function addAudio(src: AudioSampleSource, m: Mixer, p: Project, s: number, n: number) {
  const [l, r] = await m.mix(p, s, n)
  const data = new Float32Array(n * 2)
  data.set(l, 0)
  data.set(r, n)
  const a = new AudioSample({ data, format: 'f32-planar', numberOfChannels: 2, sampleRate: SR, timestamp: s / SR })
  await src.add(a)
  a.close()
}
