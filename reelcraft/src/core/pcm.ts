// Chunked access to decoded audio, so long files never sit in memory as a whole.
import { AudioSampleSink } from 'mediabunny'
import type { Asset } from './media'
import { renderSynth } from './synth'

export interface Chunk { ch: Float32Array[]; n: number }
export interface Pcm { rate: number; size: number; chunk(i: number): Promise<Chunk>; peek(i: number): Chunk | undefined }
const SEC = 2
const cache = new WeakMap<Asset, Promise<Pcm>>()
const lru: { map: Map<number, Chunk>; k: number }[] = []
const LIMIT = 48
const keep = (map: Map<number, Chunk>, k: number, c: Chunk) => {
  map.set(k, c)
  lru.push({ map, k })
  while (lru.length > LIMIT) {
    const o = lru.shift()!
    o.map.delete(o.k)
  }
}
const whole = (ch: Float32Array[], rate: number): Pcm => {
  const size = Math.round(rate * SEC)
  const at = (i: number): Chunk => {
    const o = i * size
    const c = ch.map(x => x.subarray(Math.max(0, o), Math.max(0, o + size)))
    return { ch: c, n: c[0].length }
  }
  return { rate, size, chunk: async i => at(i), peek: at }
}

export function pcmOf(a: Asset, dur: number): Promise<Pcm> {
  const have = cache.get(a)
  if (have) return have
  const p = (async (): Promise<Pcm> => {
    if (a.synth) {
      await new Promise(r => setTimeout(r))
      return whole(renderSynth(a.synth), 48000)
    }
    const tr = a.audio
    if (tr && typeof AudioDecoder !== 'undefined' ? await tr.canDecode() : tr && /^pcm/.test(String(await tr.getCodec()))) {
      const rate = await tr!.getSampleRate(), nch = Math.min(2, await tr!.getNumberOfChannels())
      const first = a.offset ?? 0 // sound before the zero point is encoder padding
      const sink = new AudioSampleSink(tr!)
      const size = Math.round(rate * SEC)
      const map = new Map<number, Chunk>(), wait = new Map<number, Promise<Chunk>>()
      const get = (i: number): Promise<Chunk> => {
        const c = map.get(i)
        if (c) return Promise.resolve(c)
        const w = wait.get(i)
        if (w) return w
        const job = (async () => {
          const ch = Array.from({ length: nch }, () => new Float32Array(size))
          const t0 = (i * size) / rate
          if (i >= 0 && t0 < dur + 0.1) for await (const s of sink.samples(t0 + first, t0 + first + SEC)) {
            const at = Math.round((s.timestamp - first - t0) * rate)
            const n = s.numberOfFrames
            const from = Math.max(0, -at), to = Math.min(n, size - at)
            if (to > from) for (let k = 0; k < nch; k++) s.copyTo(ch[k].subarray(at + from, at + to), { format: 'f32-planar', planeIndex: k, frameOffset: from, frameCount: to - from })
            s.close()
          }
          const r = { ch, n: size }
          keep(map, i, r)
          return r
        })().finally(() => wait.delete(i))
        wait.set(i, job)
        return job
      }
      return { rate, size, chunk: get, peek: i => map.get(i) }
    }
    // No WebCodecs audio: let the browser decode the whole file.
    const b = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await a.blob!.arrayBuffer())
    return whole(Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i)), b.sampleRate)
  })()
  cache.set(a, p)
  p.catch(() => cache.delete(a))
  return p
}
