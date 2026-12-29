import { Engine } from '../gl/engine'
import { Playback } from './audio'
import { Frames } from './frames'
import { mediaReady } from './media'
import { duration } from './model'
import { store } from './store'

/** Ties clock, decoders and engine together for the live preview. */
class Player {
  engine: Engine | null = null
  frames = new Frames(() => store.project, () => { this.dirty = true })
  audio = new Playback()
  dirty = true
  quality = 1 // 1 = up to 1080 lines on the short side, lowered automatically when the device is slow
  loop = false
  paused = false // while exporting
  error = ''
  private raf = 0
  private slow = 0
  private lastDraw = 0
  private off: (() => void)[] = []

  attach(canvas: HTMLCanvasElement) {
    this.detach()
    this.error = ''
    try { this.engine = new Engine(canvas, this.frames) } catch (e) { this.error = String((e as Error).message ?? e); return }
    this.size()
    const mark = () => { this.dirty = true }
    this.off = [store.saved.on(mark), store.tick.on(mark), mediaReady.on(mark), store.change.on(mark)]
    document.fonts?.addEventListener('loadingdone', this.fonts)
    this.dirty = true
    const run = () => {
      this.raf = requestAnimationFrame(run)
      this.frame()
    }
    this.raf = requestAnimationFrame(run)
  }
  private fonts = () => { this.engine?.dropRasters(); this.dirty = true }
  detach() {
    cancelAnimationFrame(this.raf)
    this.pause()
    for (const f of this.off) f()
    this.off = []
    document.fonts?.removeEventListener('loadingdone', this.fonts)
    this.frames.close()
    this.engine?.dispose()
    this.engine = null
  }
  size() {
    const p = store.project
    const cap = (store.ui.mobile ? 720 : 1080) * this.quality
    const k = Math.min(1, cap / Math.min(p.w, p.h))
    this.engine?.resize(p.w * k, p.h * k)
  }
  private frame() {
    const e = this.engine
    if (!e || this.paused) return
    const p = store.project
    if (this.audio.running) {
      const t = this.audio.time, d = duration(p)
      if (t >= d) {
        if (this.loop && d > 0.1) {
          store.seek(0)
          this.audio.start(() => store.project, 0)
        } else {
          this.pause()
          store.seek(d)
        }
      } else {
        store.time = t
        store.tick.emit()
      }
    }
    if (!this.dirty) return
    this.dirty = false
    const t0 = performance.now()
    this.size()
    // At the very end show the last picture instead of black.
    const d = duration(p)
    const t = d > 0 && store.time >= d - 1e-6 ? Math.max(0, d - 0.5 / p.fps) : store.time
    try {
      e.render(p, t)
      this.error = ''
    } catch (err) {
      console.error(err)
      this.error = String((err as Error).message ?? err)
    }
    this.frames.housekeeping(p, t, this.audio.running)
    // Slow device: lower the preview resolution (the export is not affected).
    const gap = t0 - this.lastDraw
    this.lastDraw = t0
    if (this.audio.running && gap < 500) {
      this.slow = gap > 45 ? this.slow + 1 : Math.max(0, this.slow - 0.5)
      if (this.slow > 25 && this.quality > 0.34) {
        this.quality = Math.max(0.33, this.quality * 0.7)
        this.slow = 0
      }
    }
  }
  play() {
    const d = duration(store.project)
    if (!d) return
    if (store.time >= d - 0.03) store.seek(0)
    this.slow = 0
    this.audio.start(() => store.project, store.time)
    store.set({ playing: true })
  }
  pause() {
    if (this.audio.running) {
      this.audio.stop()
      store.set({ playing: false })
    }
  }
  toggle() { this.audio.running ? this.pause() : this.play() }
  /** Jump; keeps playing when it was playing. */
  seek(t: number) {
    const was = this.audio.running
    if (was) this.audio.stop()
    store.seek(t)
    if (was) this.audio.start(() => store.project, store.time)
  }
  /** Restart audio after an edit during playback so the change is heard at once. */
  refresh() { if (this.audio.running) this.seek(this.audio.time) }
  snapshot(h = 240): string {
    try {
      const c = this.engine?.canvas as HTMLCanvasElement | undefined
      if (!c || !c.width) return ''
      const o = document.createElement('canvas')
      o.height = h
      o.width = Math.round((h * c.width) / c.height)
      o.getContext('2d')!.drawImage(c, 0, 0, o.width, o.height)
      return o.toDataURL('image/jpeg', 0.72)
    } catch { return '' }
  }
}
export const player = new Player()
if (typeof window !== 'undefined') (window as any).__player = player
