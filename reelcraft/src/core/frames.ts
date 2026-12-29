// Delivers the right video picture for a clip at a time. One decoder per visible clip, preview and export alike.
import { VideoSampleSink, type VideoSample } from 'mediabunny'
import { end, isTimed, mediaOf, projectBeats, srcSpan, srcTime, type Clip, type Project } from './model'
import { assets, type Asset } from './media'
import { BANDS, BAND_FPS } from './analyse'
import type { Frame, Provider } from '../gl/engine'

interface Reader { want(t: number): Promise<void>; frame(): Frame | null; close(): void; t: number; used: number }

/** Forward playback with a running decoder; jumps restart it at the nearest key frame. */
class Decoder implements Reader {
  t = -1
  used = 0
  private it: AsyncGenerator<VideoSample, void, unknown> | null = null
  private cur: VideoSample | null = null
  private next: VideoSample | null = null
  private ended = false
  private job: Promise<void> | null = null
  private closed = false
  private startAt = 0
  private isFirst = false
  private first: number | null = null
  private n = 0
  constructor(private a: Asset, private dur: number, private onFrame: () => void, private id: string) {}
  want(t: number): Promise<void> {
    this.t = Math.max(0, Math.min(t, this.dur - 0.001))
    return (this.job ??= this.run().finally(() => { this.job = null }))
  }
  private async run() {
    this.first ??= await this.a.video!.getFirstTimestamp()
    while (!this.closed) {
      const goal = this.t + this.first + 1e-4
      const back = !!this.cur && goal < this.cur.timestamp && !(this.isFirst && goal >= this.startAt)
      const jump = !!this.cur && !this.ended && goal > (this.next ?? this.cur).timestamp + 1
      if (!this.it || back || jump) {
        await this.stop()
        if (this.closed) return
        this.it = new VideoSampleSink(this.a.video!).samples(goal)
        this.startAt = goal
        this.ended = false
        const r = await this.it.next()
        if (this.closed) { if (!r.done) r.value.close(); return }
        if (r.done) { this.ended = true; return }
        this.setCur(r.value)
        this.isFirst = true
      } else if (this.next && this.next.timestamp <= goal) {
        const x = this.next
        this.next = null
        this.setCur(x)
        this.isFirst = false
      } else if (this.next || this.ended) return
      if (!this.next && !this.ended) {
        const r = await this.it.next()
        if (this.closed) { if (!r.done) r.value.close(); return }
        if (r.done) this.ended = true
        else this.next = r.value
      }
    }
  }
  private setCur(s: VideoSample) {
    this.cur?.close()
    this.cur = s
    this.n++
    this.onFrame()
  }
  private async stop() {
    const it = this.it
    this.it = null
    this.next?.close()
    this.next = null
    // cur stays visible until the new picture is there.
    try { await it?.return() } catch { /* decoder already closed */ }
  }
  frame(): Frame | null {
    const s = this.cur
    if (!s) return null
    let vf: VideoFrame | null = null
    return {
      key: `${this.id}:${this.n}`, w: s.rotation % 180 ? s.displayHeight : s.displayWidth, h: s.rotation % 180 ? s.displayWidth : s.displayHeight, rot: s.rotation,
      src: () => (vf = s.toVideoFrame()),
      alt: () => {
        const c = document.createElement('canvas')
        c.width = s.codedWidth
        c.height = s.codedHeight
        c.getContext('2d')!.drawImage((vf ??= s.toVideoFrame()) as unknown as CanvasImageSource, 0, 0, c.width, c.height)
        return c
      },
      done: () => vf?.close(),
    }
  }
  close() {
    this.closed = true
    const c = this.cur
    this.cur = null
    void this.stop()
    c?.close()
  }
}

/** Backwards playback: decode half a second at a time and keep it as small pictures. */
class Backwards implements Reader {
  t = -1
  used = 0
  private map = new Map<number, { t: number; c: HTMLCanvasElement }[]>()
  private jobs = new Map<number, Promise<void>>()
  private shown = ''
  private closed = false
  constructor(private a: Asset, private dur: number, private onFrame: () => void, private id: string, private maxH: number) {}
  async want(t: number) {
    this.t = Math.max(0, Math.min(t, this.dur - 0.001))
    const k = Math.floor(this.t / 0.5)
    for (const q of this.map.keys()) if (Math.abs(q - k) > 2) this.map.delete(q)
    const a = this.fill(k)
    if (k > 0) void a.then(() => this.fill(k - 1))
    await a
  }
  private fill(k: number): Promise<void> {
    if (this.map.has(k)) return Promise.resolve()
    const have = this.jobs.get(k)
    if (have) return have
    const j = (async () => {
      const list: { t: number; c: HTMLCanvasElement }[] = []
      const first = await this.a.video!.getFirstTimestamp()
      for await (const s of new VideoSampleSink(this.a.video!).samples(k * 0.5 + first, (k + 1) * 0.5 + first)) {
        if (this.closed) { s.close(); return }
        const z = Math.min(1, this.maxH / Math.min(s.displayWidth, s.displayHeight))
        const c = document.createElement('canvas')
        c.width = Math.round(s.displayWidth * z)
        c.height = Math.round(s.displayHeight * z)
        s.draw(c.getContext('2d')!, 0, 0, c.width, c.height)
        list.push({ t: s.timestamp - first, c })
        s.close()
      }
      this.map.set(k, list)
      this.onFrame()
    })().catch(() => {}).finally(() => this.jobs.delete(k))
    this.jobs.set(k, j)
    return j
  }
  frame(): Frame | null {
    const list = this.map.get(Math.floor(this.t / 0.5))
    if (!list?.length) return null
    let f = list[0]
    for (const q of list) if (q.t <= this.t + 1e-4) f = q
    this.shown = `${this.id}:r${f.t.toFixed(4)}`
    return { key: this.shown, w: f.c.width, h: f.c.height, rot: 0, src: () => f.c }
  }
  close() { this.closed = true; this.map.clear() }
}

/** Fallback for browsers without WebCodecs or codecs only the <video> element can play. */
class Element implements Reader {
  t = -1
  used = 0
  private v = document.createElement('video')
  private n = 0
  private job: Promise<void> | null = null
  private ready: Promise<unknown>
  constructor(a: Asset, private dur: number, private onFrame: () => void, private id: string) {
    this.v.muted = true
    this.v.playsInline = true
    this.v.preload = 'auto'
    this.ready = new Promise(ok => { this.v.onloadeddata = ok; this.v.onerror = ok; setTimeout(ok, 6000) })
    this.v.src = a.url!
    this.v.load()
  }
  want(t: number) {
    this.t = Math.max(0, Math.min(t, this.dur - 0.05))
    return (this.job ??= this.run().finally(() => { this.job = null }))
  }
  private async run() {
    await this.ready
    for (let i = 0; i < 3; i++) {
      const t = this.t
      if (Math.abs(this.v.currentTime - t) > 0.012 || !this.n) {
        this.v.currentTime = t
        await new Promise<void>(ok => { const to = setTimeout(ok, 2500); this.v.onseeked = () => { clearTimeout(to); ok() } })
        this.n++
        this.onFrame()
      }
      if (this.t === t) break
    }
  }
  frame(): Frame | null {
    if (!this.n || this.v.readyState < 2) return null
    return { key: `${this.id}:e${this.n}`, w: this.v.videoWidth, h: this.v.videoHeight, rot: 0, src: () => this.v }
  }
  close() { this.v.removeAttribute('src'); this.v.load() }
}

export class Frames implements Provider {
  private rs = new Map<string, Reader>()
  private tick = 0
  constructor(private getProject: () => Project, private onFrame: () => void, private exporting = false) {}
  private reader(c: Clip): Reader | null {
    const a = c.media ? assets.get(c.media) : undefined
    if (!a || a.missing || (!a.video && !a.url)) return null
    const key = c.id + (c.reverse ? 'r' : '') + c.media
    let r = this.rs.get(key)
    if (!r) {
      const dur = mediaOf(this.getProject(), c)?.dur ?? 1
      const cb = () => this.onFrame()
      r = !a.canDecode ? new Element(a, dur, cb, c.id) : c.reverse ? new Backwards(a, dur, cb, c.id, this.exporting ? 1080 : 540) : new Decoder(a, dur, cb, c.id)
      this.rs.set(key, r)
    }
    r.used = this.tick
    return r
  }
  frame(c: Clip, t: number): Frame | null {
    const a = c.media ? assets.get(c.media) : undefined
    if (!a) return null
    if (c.kind === 'image') return a.bitmap ? { key: 'i' + c.media, w: a.bitmap.width, h: a.bitmap.height, rot: 0, src: () => a.bitmap! } : null
    const r = this.reader(c)
    if (!r) return null
    if (!this.exporting) void r.want(t).catch(e => console.warn('decode', e))
    return r.frame()
  }
  /** Get clips that start soon ready and close decoders that are far away. */
  housekeeping(p: Project, t: number, playing: boolean) {
    this.tick++
    if (playing) for (const c of p.clips) {
      if (c.kind !== 'video' || c.start <= t || c.start > t + 0.9) continue
      if (this.rs.size > 7) break
      void this.reader(c)?.want(srcTime(c, 0)).catch(() => {})
    }
    for (const [k, r] of this.rs) if (this.tick - r.used > (this.rs.size > 5 ? 20 : 90)) {
      r.close()
      this.rs.delete(k)
    }
  }
  /** Export: wait until every picture needed at time t is decoded. */
  async prepare(p: Project, t: number, margin: number) {
    this.tick++
    await Promise.all(p.clips.map(async c => {
      if (c.kind !== 'video' || t < c.start - margin || t > end(c) + margin) return
      const tr = p.tracks.find(x => x.id === c.track)
      if (tr?.hide) return
      const r = this.reader(c)
      if (r) await r.want(srcTime(c, t - c.start))
    }))
    for (const [k, r] of this.rs) if (r.used !== this.tick) {
      r.close()
      this.rs.delete(k)
    }
  }
  close() {
    for (const r of this.rs.values()) r.close()
    this.rs.clear()
  }
  spectrum(p: Project, t: number): Float32Array | null {
    const out = new Float32Array(BANDS)
    let any = false
    for (const c of p.clips) {
      if (!isTimed(c) || c.mute || t < c.start || t >= end(c)) continue
      if (p.tracks.find(x => x.id === c.track)?.mute) continue
      const an = c.media ? assets.get(c.media)?.an : undefined
      if (!an) continue
      any = true
      const f = Math.round(srcTime(c, t - c.start) * BAND_FPS)
      const g = Math.min(1, c.p.vol ?? 1)
      for (let i = 0; i < BANDS; i++) {
        // Smooth over neighbours in time so bars fall softly.
        const v = Math.max(an.bands[f * BANDS + i] ?? 0, (an.bands[(f - 1) * BANDS + i] ?? 0) * 0.8, (an.bands[(f - 2) * BANDS + i] ?? 0) * 0.6)
        out[i] = Math.max(out[i], (v / 255) * g)
      }
    }
    return any ? out : null
  }
}
export { projectBeats, srcSpan }
