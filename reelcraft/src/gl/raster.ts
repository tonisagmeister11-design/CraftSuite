// Canvas 2D rasterisers for text and shapes. They return tight pictures the GPU engine places as layers.
import { clamp } from '../core/ease'
import type { Clip, ShapeStyle, TextStyle } from '../core/model'
import { TEXTMAP, TLOOPMAP, gZero, type GMod } from './anims'

export interface Raster { canvas: HTMLCanvasElement; key: string; w: number; h: number; ver: number }
let versions = 0
const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter() : null
export const graphemes = (s: string) => (seg ? [...seg.segment(s)].map(x => x.segment) : Array.from(s))
const WEIGHT: Record<string, number> = { Montserrat: 800, Orbitron: 800, Oswald: 700, 'Playfair Display': 800, Syne: 800, Caveat: 700, UnifrakturCook: 700, 'Instrument Sans': 700, Anybody: 900 }
export const fontCss = (t: { font: string; italic?: boolean }, px: number) =>
  `${t.italic ? 'italic ' : ''}${WEIGHT[t.font] ?? 400} ${px}px "${t.font}", sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"`

interface Glyph { s: string; x: number; w: number; line: number; word: number; i: number }
const meas = document.createElement('canvas').getContext('2d')!

/** Width of the text in em, used to fit text into the frame. */
export function textWidth(t: TextStyle): number {
  meas.font = fontCss(t, 100)
  return Math.max(0, ...t.s.split('\n').map(l => meas.measureText(t.upper ? l.toUpperCase() : l).width / 100 + graphemes(l).length * t.spacing))
}

export function rasterText(c: Clip, prev: Raster | undefined, compW: number, compH: number, res: number, t: number, beat: number): Raster {
  const st = c.text!
  const din = c.tin && TEXTMAP[c.tin.id] ? Math.min(c.tin.dur, c.dur) : 0
  const dout = c.tout && TEXTMAP[c.tout.id] ? Math.min(c.tout.dur, c.dur) : 0
  const animIn = din > 0 && t < din, animOut = dout > 0 && t > c.dur - dout
  const loop = c.tloop && TLOOPMAP[c.tloop.id]
  const timed = animIn || animOut || !!loop || st.hlMode !== 'none'
  const key = JSON.stringify(st) + `|${compH}|${compW}|${res}|` + (timed ? t.toFixed(3) + JSON.stringify([c.tin, c.tout, c.tloop, c.dur]) + beat.toFixed(2) : 'still')
  if (prev && prev.key === key) return prev

  const text = st.upper ? st.s.toUpperCase() : st.s
  let px = Math.max(2, st.size * Math.min(compW, compH)) // relative to the short side, so it fits any format
  meas.font = fontCss(st, px)
  // Wrap at 92 % of the frame width; a single word that is still too long makes the text smaller.
  const maxW = compW * 0.92
  const widest = Math.max(1, ...text.split(/\s+/).map(w => meas.measureText(w).width + graphemes(w).length * st.spacing * px))
  if (widest > maxW) {
    px *= maxW / widest
    meas.font = fontCss(st, px)
  }
  const adv = (s: string) => meas.measureText(s).width + graphemes(s).length * st.spacing * px
  const lines: string[] = []
  for (const raw of (text || ' ').split('\n')) {
    let cur = ''
    for (const w of raw.split(' ')) {
      const next = cur ? cur + ' ' + w : w
      if (cur && adv(next) > maxW) {
        lines.push(cur)
        cur = w
      } else cur = next
    }
    lines.push(cur)
  }
  const widths = lines.map(adv)
  const tw = Math.max(1, ...widths), lh = px * st.lh
  const th = lh * lines.length
  const anim = !!(din || dout || loop)
  const margin = px * (0.35 + st.strokeW + st.shadowB * 1.2 + Math.max(Math.abs(st.shadowX), Math.abs(st.shadowY)) + (st.bg ? st.bgPad : 0) + (anim ? 1.1 : 0))
  const W = tw + margin * 2, H = th + margin * 2
  const k = Math.min(res, 4096 / W, 4096 / H)
  const canvas = prev?.canvas ?? document.createElement('canvas')
  const cw = Math.max(2, Math.ceil(W * k)), ch = Math.max(2, Math.ceil(H * k))
  const g = canvas.getContext('2d')!
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw
    canvas.height = ch
  } else {
    g.setTransform(1, 0, 0, 1, 0, 0)
    g.clearRect(0, 0, cw, ch)
  }
  g.setTransform(k, 0, 0, k, margin * k, margin * k)
  g.font = fontCss(st, px)
  g.textBaseline = 'alphabetic'
  g.lineJoin = 'round'
  g.miterLimit = 2

  // Layout: one glyph per grapheme, positions from prefix widths so kerning is kept.
  const glyphs: Glyph[] = []
  let ci = 0, wi = 0
  lines.forEach((l, li) => {
    const x0 = st.align === 'left' ? 0 : st.align === 'right' ? tw - widths[li] : (tw - widths[li]) / 2
    let acc = '', n = 0
    for (const s of graphemes(l)) {
      const x = meas.measureText(acc).width + n * st.spacing * px
      acc += s
      n++
      const w = meas.measureText(acc).width + n * st.spacing * px - x
      if (s === ' ') wi++
      else glyphs.push({ s, x: x0 + x, w, line: li, word: wi, i: ci++ })
    }
    wi++
  })
  const wordIds = [...new Set(glyphs.map(q => q.word))]
  const wordNo = new Map(wordIds.map((w, i) => [w, i]))
  const N = { char: Math.max(1, glyphs.length), word: Math.max(1, wordIds.length), line: lines.length }
  const w01 = clamp(t / Math.max(0.01, c.dur), 0, 0.9999)
  const cur = Math.min(N.word - 1, Math.floor(w01 * N.word))

  if (st.bg) {
    const pad = st.bgPad * px, r = st.bgR * px
    const a = (animIn ? clamp((t / din) * 2) : 1) * (animOut ? clamp(((c.dur - t) / dout) * 2) : 1)
    g.globalAlpha = a
    g.fillStyle = st.bg
    lines.forEach((l, li) => {
      if (!l.trim()) return
      const x0 = st.align === 'left' ? 0 : st.align === 'right' ? tw - widths[li] : (tw - widths[li]) / 2
      g.beginPath()
      g.roundRect(x0 - pad, li * lh - pad * 0.35, widths[li] + pad * 2, lh + pad * 0.7, r)
      g.fill()
    })
    g.globalAlpha = 1
  }

  const base = (li: number) => li * lh + lh * 0.5 + px * 0.36
  const mods = glyphs.map(q => {
    const m = gZero()
    const add = (o: Partial<GMod>) => {
      m.x += o.x ?? 0; m.y += o.y ?? 0; m.s *= o.s ?? 1; m.sx *= o.sx ?? 1; m.sy *= o.sy ?? 1; m.r += o.r ?? 0; m.a *= o.a ?? 1
      if (o.ch) m.ch = o.ch
      if (o.col) m.col = o.col
      if (o.clip) m.clip = true
    }
    const run = (id: string, p: number, rev: boolean) => {
      const d = TEXTMAP[id]
      const n = N[d.by]
      let i = d.by === 'char' ? q.i : d.by === 'word' ? wordNo.get(q.word)! : q.line
      if (rev) i = n - 1 - i
      const u = d.ov ?? 0.45
      const st0 = n > 1 ? ((1 - u) * i) / (n - 1) : 0
      add(d.f(clamp((p - st0) / u), i, n, t))
    }
    if (animIn) run(c.tin!.id, t / din, false)
    if (animOut) run(c.tout!.id, (c.dur - t) / dout, true)
    if (loop) add(loop.f(t * (c.tloop!.dur || 1), loop.by === 'word' ? wordNo.get(q.word)! : q.i, N[loop.by], beat, w01))
    return m
  })

  // Pivot for word and line animations is the word or line centre.
  const byIn = animIn ? TEXTMAP[c.tin!.id].by : animOut ? TEXTMAP[c.tout!.id].by : loop?.by ?? 'char'
  const centre = new Map<number, [number, number]>()
  if (byIn !== 'char') for (const q of glyphs) {
    const id = byIn === 'word' ? q.word : q.line
    const e = centre.get(id)
    centre.set(id, e ? [Math.min(e[0], q.x), Math.max(e[1], q.x + q.w)] : [q.x, q.x + q.w])
  }
  const draw = (pass: 'stroke' | 'fill') => {
    glyphs.forEach((q, j) => {
      const m = mods[j]
      if (m.a <= 0.003 || !m.s || !m.sx || !m.sy) return
      const cy = q.line * lh + lh * 0.5
      let cx = q.x + q.w / 2
      if (byIn !== 'char') {
        const e = centre.get(byIn === 'word' ? q.word : q.line)!
        cx = (e[0] + e[1]) / 2
      }
      g.save()
      g.globalAlpha = m.a
      if (m.clip) {
        g.beginPath()
        g.rect(-margin, q.line * lh - px * 0.12, W, lh + px * 0.24)
        g.clip()
      }
      g.translate(cx + m.x * px, cy + m.y * px)
      if (m.r) g.rotate((m.r * Math.PI) / 180)
      g.scale(m.s * m.sx, m.s * m.sy)
      g.translate(-cx, -cy)
      const s = m.ch ?? q.s
      if (pass === 'stroke') {
        g.strokeStyle = st.stroke
        g.lineWidth = st.strokeW * px * 2
        g.strokeText(s, q.x, base(q.line))
      } else {
        let col: string | CanvasGradient = m.col ?? st.color
        if (st.color2 && !m.col) {
          const gr = g.createLinearGradient(0, cy - px * 0.42, 0, cy + px * 0.42)
          gr.addColorStop(0, st.color)
          gr.addColorStop(1, st.color2)
          col = gr
        }
        if (st.hlMode === 'word' && wordNo.get(q.word) === cur) col = st.hl
        g.fillStyle = col
        g.fillText(s, q.x, base(q.line))
      }
      g.restore()
    })
  }
  if (st.hlMode === 'box') {
    const ws = glyphs.filter(q => wordNo.get(q.word) === cur)
    if (ws.length) {
      const x0 = ws[0].x, x1 = ws[ws.length - 1].x + ws[ws.length - 1].w
      const q = w01 * N.word - cur
      const e = 1 + 0.25 * Math.exp(-q * 10)
      const cx = (x0 + x1) / 2, cy = ws[0].line * lh + lh / 2
      g.save()
      g.translate(cx, cy)
      g.scale(e, e)
      g.fillStyle = st.hl
      g.beginPath()
      g.roundRect((x0 - x1) / 2 - px * 0.12, -px * 0.56, x1 - x0 + px * 0.24, px * 1.12, px * 0.16)
      g.fill()
      g.restore()
    }
  }
  const sh = st.shadowB > 0 || st.shadowX !== 0 || st.shadowY !== 0
  if (sh) {
    g.shadowColor = st.shadow
    g.shadowBlur = st.shadowB * px * k
    g.shadowOffsetX = st.shadowX * px * k
    g.shadowOffsetY = st.shadowY * px * k
  }
  if (st.strokeW > 0) {
    draw('stroke')
    g.shadowColor = 'transparent'
    draw('fill')
  } else {
    draw('fill')
    // A second pass makes glows strong enough to read as light.
    if (st.shadowB > 0.25 && !st.shadowX && !st.shadowY) draw('fill')
  }
  g.shadowColor = 'transparent'
  return { canvas, key, w: W, h: H, ver: ++versions }
}

// ---------- shapes ----------
type Path = (g: CanvasRenderingContext2D, w: number, h: number, r: number) => void
const poly = (n: number, inner = 0): Path => (g, w, h) => {
  const m = inner ? n * 2 : n
  for (let i = 0; i <= m; i++) {
    const a = (i / m) * Math.PI * 2 - Math.PI / 2, r = inner && i % 2 ? inner : 1
    const x = (Math.cos(a) * r * w) / 2, y = (Math.sin(a) * r * h) / 2
    i ? g.lineTo(x, y) : g.moveTo(x, y)
  }
  g.closePath()
}
const pts = (list: number[][], close = true): Path => (g, w, h) => {
  list.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h)))
  if (close) g.closePath()
}
export const SHAPES: Record<string, { n: string; p: Path; open?: boolean }> = {
  rect: { n: 'Rechteck', p: (g, w, h, r) => g.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * Math.min(0.5, r)) },
  circle: { n: 'Kreis', p: (g, w, h) => g.ellipse(0, 0, w / 2, h / 2, 0, -Math.PI / 2, Math.PI * 1.5) },
  tri: { n: 'Dreieck', p: poly(3) },
  dia: { n: 'Raute', p: poly(4) },
  hex: { n: 'Sechseck', p: poly(6) },
  star: { n: 'Stern', p: poly(5, 0.45) },
  burst: { n: 'Knall', p: poly(14, 0.78) },
  spark: { n: 'Funkeln', p: (g, w, h) => { g.moveTo(0, -h / 2); g.quadraticCurveTo(0, 0, w / 2, 0); g.quadraticCurveTo(0, 0, 0, h / 2); g.quadraticCurveTo(0, 0, -w / 2, 0); g.quadraticCurveTo(0, 0, 0, -h / 2); g.closePath() } },
  heart: { n: 'Herz', p: (g, w, h) => { g.moveTo(0, h * 0.5); g.bezierCurveTo(-w * 0.75, -h * 0.02, -w * 0.45, -h * 0.68, 0, -h * 0.26); g.bezierCurveTo(w * 0.45, -h * 0.68, w * 0.75, -h * 0.02, 0, h * 0.5); g.closePath() } },
  arrow: { n: 'Pfeil', p: pts([[-0.5, -0.14], [0.08, -0.14], [0.08, -0.4], [0.5, 0], [0.08, 0.4], [0.08, 0.14], [-0.5, 0.14]]) },
  bolt: { n: 'Blitz', p: pts([[0.12, -0.5], [-0.34, 0.08], [-0.03, 0.08], [-0.14, 0.5], [0.34, -0.12], [0.03, -0.12]]) },
  check: { n: 'Haken', p: pts([[-0.42, 0.05], [-0.12, 0.35], [0.42, -0.32]], false), open: true },
  cross: { n: 'Kreuz', p: (g, w, h) => { g.moveTo(-w * 0.35, -h * 0.35); g.lineTo(w * 0.35, h * 0.35); g.moveTo(w * 0.35, -h * 0.35); g.lineTo(-w * 0.35, h * 0.35) }, open: true },
  bubble: { n: 'Sprechblase', p: (g, w, h) => { const r = Math.min(w, h) * 0.18, b = h * 0.28; g.moveTo(-w / 2 + r, -h / 2); g.arcTo(w / 2, -h / 2, w / 2, b, r); g.arcTo(w / 2, b, -w / 2, b, r); g.lineTo(-w * 0.12, b); g.lineTo(-w * 0.3, h / 2); g.lineTo(-w * 0.28, b); g.arcTo(-w / 2, b, -w / 2, -h / 2, r); g.arcTo(-w / 2, -h / 2, w / 2, -h / 2, r); g.closePath() } },
  line: { n: 'Linie', p: pts([[-0.5, 0], [0.5, 0]], false), open: true },
  under: { n: 'Unterstrich', p: (g, w, h) => { g.moveTo(-w / 2, h * 0.1); g.quadraticCurveTo(-w * 0.1, -h * 0.35, w / 2, -h * 0.1); g.quadraticCurveTo(0, h * 0.05, -w * 0.3, h * 0.35) }, open: true },
  scrib: { n: 'Kringel', p: (g, w, h) => { for (let i = 0; i <= 90; i++) { const a = (i / 90) * Math.PI * 4.3 - 2.4, r = 0.44 + 0.03 * Math.sin(i * 0.11) - i * 0.0007; const x = Math.cos(a) * r * w, y = Math.sin(a) * r * h; i ? g.lineTo(x, y) : g.moveTo(x, y) } }, open: true },
  curve: { n: 'Pfeil handgemalt', p: (g, w, h) => { g.moveTo(-w * 0.45, h * 0.35); g.bezierCurveTo(-w * 0.35, -h * 0.45, w * 0.2, -h * 0.45, w * 0.38, h * 0.18); g.moveTo(w * 0.14, h * 0.05); g.lineTo(w * 0.39, h * 0.26); g.lineTo(w * 0.47, -h * 0.1) }, open: true },
  frame: { n: 'Fokus-Ecken', p: (g, w, h) => { const a = w / 2, b = h / 2, l = Math.min(w, h) * 0.22; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(x * a, y * (b - l)); g.lineTo(x * a, y * b); g.lineTo(x * (a - l), y * b) } }, open: true },
  wavel: { n: 'Wellenlinie', p: (g, w, h) => { for (let i = 0; i <= 80; i++) { const x = (i / 80 - 0.5) * w, y = (Math.sin((i / 80) * Math.PI * 8) * h) / 3; i ? g.lineTo(x, y) : g.moveTo(x, y) } }, open: true },
  bar: { n: 'Fortschrittsbalken', p: (g, w, h) => g.roundRect(-w / 2, -h / 2, w, h, h / 2) },
}
export function rasterShape(s: ShapeStyle, prev: Raster | undefined, compH: number, res: number, draw: number): Raster {
  const key = JSON.stringify(s) + `|${compH}|${res}|${draw.toFixed(3)}`
  if (prev && prev.key === key) return prev
  const d = SHAPES[s.type] ?? SHAPES.rect
  const w = Math.max(1, s.w * compH), h = Math.max(1, s.h * compH)
  const lw = (d.open ? Math.max(s.strokeW, 0.004) : s.strokeW) * compH
  const m = lw + 4, W = w + m * 2, H = h + m * 2
  const k = Math.min(res, 4096 / W, 4096 / H)
  const canvas = prev?.canvas ?? document.createElement('canvas')
  canvas.width = Math.max(2, Math.ceil(W * k))
  canvas.height = Math.max(2, Math.ceil(H * k))
  const g = canvas.getContext('2d')!
  g.setTransform(k, 0, 0, k, (W / 2) * k, (H / 2) * k)
  g.lineCap = g.lineJoin = 'round'
  if (s.type === 'bar') {
    g.beginPath()
    d.p(g, w, h, s.radius)
    g.globalAlpha = 0.28
    g.fillStyle = s.fill
    g.fill()
    g.globalAlpha = 1
    g.clip()
    g.beginPath()
    g.roundRect(-w / 2, -h / 2, w * clamp(draw), h, h / 2)
    g.fill()
  } else {
    g.beginPath()
    d.p(g, w, h, s.radius)
    if (!d.open) {
      g.fillStyle = s.fill
      if (s.fill) {
        // While an outline draws itself on, the fill fades in at the end.
        g.globalAlpha = lw > 0 ? clamp(draw * 3 - 2) : clamp(draw)
        g.fill()
        g.globalAlpha = 1
      }
    }
    if (lw > 0 && draw > 0.001) {
      g.strokeStyle = d.open ? s.fill : s.stroke
      g.lineWidth = lw
      if (draw < 0.999) {
        const len = (w + h) * (s.type === 'scrib' ? 4 : 2.2)
        g.setLineDash([len * draw, len])
      }
      g.stroke()
    }
  }
  return { canvas, key, w: W, h: H, ver: ++versions }
}
