// Drawn sample pictures: placeholders in templates and the subject of all live previews.
import { rnd } from '../core/ease'

type G = CanvasRenderingContext2D
const W = 720, H = 960
const grad = (g: G, y0: number, y1: number, ...c: string[]) => {
  const s = g.createLinearGradient(0, y0, 0, y1)
  c.forEach((k, i) => s.addColorStop(i / (c.length - 1), k))
  return s
}
const sky = (g: G, ...c: string[]) => { g.fillStyle = grad(g, 0, H, ...c); g.fillRect(0, 0, W, H) }
const disc = (g: G, x: number, y: number, r: number, c: string | CanvasGradient) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() }
function ridge(g: G, y: number, amp: number, seed: number, fill: string | CanvasGradient, rough = 1) {
  g.fillStyle = fill
  g.beginPath()
  g.moveTo(0, H)
  for (let x = 0; x <= W; x += 6) {
    const n = Math.sin(x * 0.006 * rough + seed) * 0.5 + Math.sin(x * 0.017 * rough + seed * 2.3) * 0.28 + Math.sin(x * 0.045 * rough + seed * 4.1) * 0.12
    g.lineTo(x, y - n * amp)
  }
  g.lineTo(W, H)
  g.fill()
}
function person(g: G, x: number, y: number, s: number, c: string) {
  g.save(); g.translate(x, y); g.scale(s, s); g.fillStyle = c
  g.beginPath(); g.arc(0, -118, 17, 0, 7); g.fill()
  g.beginPath(); g.moveTo(-24, -92); g.quadraticCurveTo(0, -104, 24, -92); g.lineTo(20, -36); g.lineTo(24, 26); g.lineTo(9, 26); g.lineTo(1, -26); g.lineTo(-8, 26); g.lineTo(-24, 26); g.lineTo(-19, -36); g.closePath(); g.fill()
  g.lineWidth = 11; g.lineCap = 'round'; g.strokeStyle = c
  g.beginPath(); g.moveTo(-22, -86); g.lineTo(-36, -44); g.moveTo(22, -86); g.lineTo(37, -46); g.stroke()
  g.restore()
}
const DRAW: ((g: G) => void)[] = [
  g => { // dunes at sunset
    sky(g, '#3c1f5e', '#c2405a', '#ff8a4a', '#ffd38a')
    const s = g.createRadialGradient(470, 430, 20, 470, 430, 330); s.addColorStop(0, 'rgba(255,240,190,.95)'); s.addColorStop(1, 'rgba(255,180,90,0)'); g.fillStyle = s; g.fillRect(0, 0, W, H)
    disc(g, 470, 430, 78, '#fff3cf'); ridge(g, 600, 60, 1, '#a63d55', 0.7); ridge(g, 680, 80, 3, '#74294f', 0.6); ridge(g, 800, 90, 5.4, '#3d163d', 0.5)
    person(g, 260, 740, 1.05, '#1b0a22')
  },
  g => { // neon city street
    sky(g, '#0b0626', '#2a0f55', '#8a1f7a')
    for (let l = 0; l < 3; l++) for (let i = 0; i < 9; i++) {
      const w = 90 + rnd(i + l * 20) * 60, x = i * 92 - 40 + l * 25, h = 260 + rnd(i * 3 + l * 7) * 380 - l * 60, y = 800 - h
      g.fillStyle = ['#241052', '#170a3a', '#0c0522'][l]; g.fillRect(x, y, w, h + 200)
      for (let k = 0; k < h / 26; k++) for (let q = 0; q < w / 20; q++) if (rnd(k * 31 + q * 7 + i * 13 + l * 5) > 0.6) { g.fillStyle = ['#ffd36b', '#4df0ff', '#ff5fc8'][Math.floor(rnd(k + q * 3 + i) * 3)]; g.globalAlpha = 0.25 + l * 0.3; g.fillRect(x + 7 + q * 20, y + 12 + k * 26, 9, 13) }
      g.globalAlpha = 1
    }
    g.fillStyle = grad(g, 790, H, '#3a1160', '#0a0420'); g.fillRect(0, 790, W, 200)
    for (let i = 0; i < 40; i++) { g.fillStyle = ['#ff5fc8', '#4df0ff', '#ffd36b'][i % 3]; g.globalAlpha = 0.35; g.fillRect(rnd(i) * W, 800 + rnd(i + 9) * 150, 4 + rnd(i + 3) * 60, 3) } g.globalAlpha = 1
    person(g, 380, 860, 1.35, '#05020f')
  },
  g => { // sea and wave
    sky(g, '#8fd6f2', '#d9f3f2', '#fbe9c9'); disc(g, 190, 230, 58, '#fffbe8')
    ridge(g, 470, 26, 2, '#4f9fb8', 0.8); ridge(g, 540, 40, 4, '#1f7f9d', 0.9)
    g.fillStyle = '#0d5674'; g.beginPath(); g.moveTo(0, 660); g.bezierCurveTo(130, 620, 220, 420, 430, 400); g.bezierCurveTo(610, 390, 690, 520, 640, 590); g.bezierCurveTo(620, 500, 500, 490, 450, 590); g.bezierCurveTo(400, 720, 560, 760, W, 730); g.lineTo(W, H); g.lineTo(0, H); g.fill()
    g.strokeStyle = '#f3fdff'; g.lineWidth = 16; g.lineCap = 'round'; g.beginPath(); g.moveTo(330, 425); g.bezierCurveTo(520, 365, 700, 460, 645, 590); g.stroke()
    for (let i = 0; i < 60; i++) disc(g, 400 + rnd(i) * 300, 370 + rnd(i + 70) * 230, 2 + rnd(i + 5) * 9, 'rgba(255,255,255,.85)')
    ridge(g, 850, 36, 7, '#083f5a', 0.9)
  },
  g => { // mountains and lake
    sky(g, '#1d3f6e', '#6f9cc4', '#f0c6a4')
    for (const [x, y, s, a, b] of [[190, 330, 330, '#33506f', '#e9eef5'], [520, 260, 420, '#26415f', '#f5f7fb']] as [number, number, number, string, string][]) {
      g.fillStyle = a; g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y + s * 1.05); g.lineTo(x - s, y + s * 1.05); g.fill()
      g.fillStyle = b; g.beginPath(); g.moveTo(x, y); g.lineTo(x + s * 0.3, y + s * 0.315); g.lineTo(x + s * 0.16, y + s * 0.27); g.lineTo(x + s * 0.05, y + s * 0.38); g.lineTo(x - s * 0.08, y + s * 0.28); g.lineTo(x - s * 0.2, y + s * 0.36); g.lineTo(x - s * 0.28, y + s * 0.29); g.fill()
    }
    for (let l = 0; l < 2; l++) for (let i = 0; i < 26; i++) { const x = i * 30 - 10 + l * 12, h = 70 + rnd(i + l * 40) * 80, y = 690 + l * 26; g.fillStyle = ['#1d4a45', '#0f302f'][l]; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x + 24, y + 10); g.lineTo(x - 24, y + 10); g.fill() }
    g.fillStyle = grad(g, 710, H, '#5c86a6', '#16344f'); g.fillRect(0, 710, W, 260)
    for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(rnd(i) * W, 725 + i * 9, 40 + rnd(i + 4) * 160, 3) }
  },
  g => { // portrait
    sky(g, '#ff5a3c', '#ff3d6e'); disc(g, 360, 420, 300, '#ffb42e')
    g.fillStyle = '#20223f'; g.beginPath(); g.moveTo(90, H); g.bezierCurveTo(110, 720, 250, 690, 360, 690); g.bezierCurveTo(470, 690, 610, 720, 630, H); g.fill()
    g.fillStyle = '#d9875f'; g.fillRect(308, 590, 104, 130); g.beginPath(); g.ellipse(360, 480, 128, 158, 0, 0, 7); g.fillStyle = '#f2a679'; g.fill()
    g.fillStyle = '#2a1520'; g.beginPath(); g.moveTo(225, 470); g.bezierCurveTo(190, 260, 330, 250, 380, 268); g.bezierCurveTo(520, 270, 520, 400, 496, 480); g.bezierCurveTo(480, 400, 420, 378, 330, 392); g.bezierCurveTo(260, 402, 240, 430, 225, 470); g.fill()
    g.fillStyle = '#14152b'; g.beginPath(); g.roundRect(246, 440, 104, 62, 22); g.roundRect(370, 440, 104, 62, 22); g.fill(); g.fillRect(340, 456, 40, 10)
    g.fillStyle = '#4df0ff'; g.globalAlpha = 0.75; g.beginPath(); g.moveTo(262, 492); g.lineTo(300, 448); g.lineTo(322, 448); g.lineTo(284, 492); g.moveTo(386, 492); g.lineTo(424, 448); g.lineTo(446, 448); g.lineTo(408, 492); g.fill(); g.globalAlpha = 1
    g.strokeStyle = '#8d3b34'; g.lineWidth = 8; g.lineCap = 'round'; g.beginPath(); g.moveTo(322, 566); g.quadraticCurveTo(362, 592, 408, 558); g.stroke()
  },
  g => { // car at night
    sky(g, '#120c2c', '#3b1550', '#d1436b', '#ff9b54'); disc(g, 360, 520, 150, '#ffd277')
    ridge(g, 610, 40, 2.2, '#2a0f3b', 1.2); g.fillStyle = '#140a22'; g.fillRect(0, 640, W, 330)
    for (let i = 0; i < 7; i++) { g.fillStyle = '#ffce6b'; const y = 660 + i * i * 7, w = 8 + i * 5; g.fillRect(360 - w / 2, y, w, 8 + i * 6) }
    g.save(); g.translate(360, 760)
    g.fillStyle = '#e5322d'; g.beginPath(); g.moveTo(-190, 10); g.bezierCurveTo(-190, -46, -160, -62, -124, -66); g.lineTo(-82, -124); g.quadraticCurveTo(0, -142, 82, -124); g.lineTo(124, -66); g.bezierCurveTo(160, -62, 190, -46, 190, 10); g.lineTo(184, 66); g.lineTo(-184, 66); g.fill()
    g.fillStyle = '#1a1030'; g.beginPath(); g.moveTo(-100, -68); g.lineTo(-72, -112); g.quadraticCurveTo(0, -126, 72, -112); g.lineTo(100, -68); g.fill()
    g.fillStyle = '#0c0716'; g.fillRect(-176, 60, 62, 46); g.fillRect(114, 60, 62, 46); g.fillRect(-92, 14, 184, 34)
    for (const s of [-1, 1]) { const r = g.createRadialGradient(s * 142, -14, 4, s * 142, -14, 110); r.addColorStop(0, 'rgba(255,250,220,1)'); r.addColorStop(0.2, 'rgba(255,240,180,.8)'); r.addColorStop(1, 'rgba(255,220,140,0)'); g.fillStyle = r; g.fillRect(s * 142 - 110, -124, 220, 220) }
    g.restore()
  },
  g => { // still life, fruit on table
    sky(g, '#f7d9c4', '#f2b59a'); g.fillStyle = '#c7563f'; g.fillRect(0, 640, W, 330); g.fillStyle = 'rgba(60,10,10,.22)'; g.beginPath(); g.ellipse(390, 800, 250, 34, 0, 0, 7); g.fill()
    disc(g, 260, 660, 130, '#f28b1d'); disc(g, 222, 620, 40, 'rgba(255,255,255,.25)'); disc(g, 470, 690, 104, '#d92f3a'); disc(g, 440, 656, 30, 'rgba(255,255,255,.25)')
    g.fillStyle = '#3f7d3a'; g.beginPath(); g.ellipse(292, 520, 58, 22, -0.5, 0, 7); g.fill(); g.beginPath(); g.ellipse(506, 580, 44, 16, -0.6, 0, 7); g.fill()
    g.fillStyle = '#ffd84a'; g.beginPath(); g.ellipse(390, 760, 96, 66, 0.1, 0, 7); g.fill()
  },
  g => { // concert crowd
    sky(g, '#050312', '#1b0b4a', '#5a1fb0')
    for (let i = 0; i < 6; i++) { const x = 60 + i * 120, s = g.createLinearGradient(x, 0, x, 720); const c = ['255,80,160', '80,200,255', '255,200,80'][i % 3]; s.addColorStop(0, `rgba(${c},.75)`); s.addColorStop(1, `rgba(${c},0)`); g.fillStyle = s; g.beginPath(); g.moveTo(x - 8, 0); g.lineTo(x + 8, 0); g.lineTo(x + 130 - i * 40, 760); g.lineTo(x - 90 - i * 10, 760); g.fill() }
    person(g, 360, 640, 1.25, '#fff2e0'); g.fillStyle = '#0a0520'; g.fillRect(0, 660, W, 30)
    for (let r = 0; r < 3; r++) for (let i = 0; i < 12; i++) { const x = i * 66 + r * 30 - 20, y = 780 + r * 66; g.fillStyle = ['#150a35', '#0c0624', '#060314'][r]; g.beginPath(); g.arc(x, y, 32, 0, 7); g.fill(); g.fillRect(x - 42, y + 24, 84, 120); if (rnd(i + r * 9) > 0.45) { g.save(); g.translate(x + 26, y + 20); g.rotate(rnd(i + r) * 0.5 - 0.1); g.fillRect(-9, -112, 18, 120); g.restore() } }
  },
]
export const SCENES = DRAW.length
const cache = new Map<number, HTMLCanvasElement>()
export function scene(i: number): HTMLCanvasElement {
  i = ((i % SCENES) + SCENES) % SCENES
  let c = cache.get(i)
  if (!c) {
    c = document.createElement('canvas')
    c.width = W
    c.height = H
    DRAW[i](c.getContext('2d')!)
    cache.set(i, c)
  }
  return c
}
export const sceneRef = (i: number) => ({ id: `scene:${i % SCENES}`, name: `Platzhalter ${(i % SCENES) + 1}`, type: 'image' as const, w: W, h: H, dur: 4, hasAudio: false, size: 0, synth: `scene:${i % SCENES}` })
