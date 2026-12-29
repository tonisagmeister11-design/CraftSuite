// One-tap building blocks: complete styles, camera moves made of keyframes and speed curves.
import { FXMAP } from '../gl/fx'
import { GENMAP } from '../gl/gens'
import { hexNum } from '../gl/glsl'
import { uid, type Clip, type Fx, type KF } from '../core/model'
import type { Ease } from '../core/ease'

export type FxIn = [string, Record<string, number | string>?]
const params = (def: { ps: { k: string; def: number }[] }, p: Record<string, number | string> = {}) =>
  Object.fromEntries(def.ps.map(q => { const v = p[q.k]; return [q.k, v === undefined ? q.def : typeof v === 'string' ? hexNum(v) : v] }))
export const mkFx = (type: string, p?: Record<string, number | string>): Fx => ({ id: uid(), type, on: true, p: params(FXMAP[type], p) })
export const mkGen = (type: string, p?: Record<string, number | string>) => ({ type, p: params(GENMAP[type], p) })

// ---------- complete styles: look + effects ----------
export interface StyleDef { id: string; n: string; look?: [string, number]; fx: FxIn[]; g?: Record<string, number> }
export const STYLES: StyleDef[] = [
  { id: 'phonk', n: 'Phonk Edit', look: ['phonk', 1], fx: [['beatZoom', { amt: 0.5 }], ['beatShake', { amt: 0.45 }], ['beatRgb', { amt: 0.5 }]] },
  { id: 'anime', n: 'Anime Edit', look: ['crisp', 1], fx: [['beatZoom', { amt: 0.55 }], ['glow', { amt: 0.7 }], ['beatBlur', { amt: 0.45 }]] },
  { id: 'vhsn', n: 'VHS Nacht', look: ['dv', 0.8], fx: [['vhs'], ['scanl', { amt: 0.25 }]] },
  { id: 'cine', n: 'Kinofilm', look: ['teal', 0.85], fx: [['bars'], ['grain', { amt: 0.18 }], ['vign', { amt: 0.35 }]] },
  { id: 'dreams', n: 'Tagtraum', look: ['dreamy', 0.9], fx: [['dream', { amt: 0.7 }], ['leak', { amt: 0.45 }]] },
  { id: 'club', n: 'Club', look: ['cyber', 0.9], fx: [['beatHue', { amt: 0.5 }], ['beatRgb', { amt: 0.6 }], ['glow', { amt: 0.8 }]] },
  { id: 'oldfilm', n: 'Stummfilm', look: ['noir', 0.8], fx: [['film'], ['flicker', { amt: 0.25 }], ['vign', { amt: 0.6 }]] },
  { id: 'super8', n: 'Super 8', look: ['kodak', 1], fx: [['film', { amt: 0.35 }], ['leak', { amt: 0.5 }], ['handheld', { amt: 0.4 }]] },
  { id: 'comics', n: 'Comicheft', look: ['pop', 0.8], fx: [['comic'], ['half', { amt: 0.35 }]] },
  { id: 'hack', n: 'Gehackt', look: ['matrix', 0.9], fx: [['glitch', { amt: 0.5 }], ['scanl', { amt: 0.35 }], ['rgb', { amt: 0.35 }]] },
  { id: 'hologram', n: 'Hologramm', fx: [['duo', { col2: '#001a33', col: '#7df9ff' }], ['scanl', { amt: 0.5 }], ['rgb', { amt: 0.4 }], ['flicker', { amt: 0.2 }]] },
  { id: 'riso', n: 'Riso-Poster', fx: [['risograph']] },
  { id: 'gameb', n: 'Handheld 1989', fx: [['gameboy']] },
  { id: 'toy', n: 'Spielzeugwelt', look: ['pop', 0.7], fx: [['tilt']] },
  { id: 'horror', n: 'Gefundene Aufnahme', look: ['horror', 1], fx: [['handheld', { amt: 0.7 }], ['vhs', { amt: 0.5 }], ['vign', { amt: 0.7 }]] },
  { id: 'gold', n: 'Goldener Abend', look: ['golden', 1], fx: [['rays', { amt: 0.7 }], ['glow', { amt: 0.4 }]] },
  { id: 'noirs', n: 'Detektiv', look: ['noir', 1], fx: [['bars'], ['grain', { amt: 0.3 }]] },
  { id: 'crystal', n: 'Glasprisma', look: ['ice', 0.6], fx: [['prism'], ['glow', { amt: 0.5 }]] },
].map(s => ({ ...s, fx: (s.fx as FxIn[]).filter(f => FXMAP[f[0]]) })) as StyleDef[]
export const STYLEMAP = Object.fromEntries(STYLES.map(s => [s.id, s]))
export function applyStyle(c: Clip, id: string) {
  const s = STYLEMAP[id]
  if (!s) return
  for (const f of c.fx) for (const k of Object.keys(c.kf)) if (k.startsWith(`fx:${f.id}:`)) delete c.kf[k]
  c.fx = s.fx.map(([t, p]) => mkFx(t, p))
  c.look = s.look ? { id: s.look[0], amt: s.look[1] } : undefined
}

// ---------- camera moves: written as real keyframes, so everything stays editable ----------
type K = [number, number, Ease?][]
export interface MoveDef { id: string; n: string; kf: Record<string, K>; blur?: number; round?: number }
/** Times 0..1 are relative to the clip length; values are absolute, positions relative to the current one. */
export const MOVES: MoveDef[] = [
  { id: 'zin', n: 'Langsam ran', kf: { scale: [[0, 1], [1, 1.35]] } },
  { id: 'zout', n: 'Langsam weg', kf: { scale: [[0, 1.4], [1, 1]] } },
  { id: 'crash', n: 'Crash-Zoom', kf: { scale: [[0, 1], [0.35, 1, 'expo'], [0.5, 1.9], [1, 2]] }, blur: 0.6 },
  { id: 'panr', n: 'Fahrt nach rechts', kf: { scale: [[0, 1.3], [1, 1.3]], x: [[0, 0.13, 'linear'], [1, -0.13]] } },
  { id: 'panl', n: 'Fahrt nach links', kf: { scale: [[0, 1.3], [1, 1.3]], x: [[0, -0.13, 'linear'], [1, 0.13]] } },
  { id: 'panu', n: 'Fahrt nach oben', kf: { scale: [[0, 1.3], [1, 1.3]], y: [[0, -0.13, 'linear'], [1, 0.13]] } },
  { id: 'dutch', n: 'Schräglage', kf: { scale: [[0, 1.15], [1, 1.4]], rot: [[0, -5], [1, 6]] } },
  { id: 'punch3', n: 'Drei Schläge', kf: { scale: [[0, 1, 'hold'], [0.33, 1.25, 'hold'], [0.66, 1.6]] } },
  { id: 'stepin', n: 'Näher, näher', kf: { scale: [[0, 1], [0.28, 1, 'expo'], [0.36, 1.3], [0.62, 1.3, 'expo'], [0.7, 1.7], [1, 1.75]] }, blur: 0.4 },
  { id: 'orbit', n: '3D-Umrundung', kf: { ry: [[0, -28], [1, 28]], scale: [[0, 0.82], [0.5, 0.9], [1, 0.82]] }, round: 0.05 },
  { id: 'tiltin', n: '3D-Aufrichten', kf: { rx: [[0, 62, 'expo'], [0.5, 0]], scale: [[0, 0.7, 'expo'], [0.5, 1]] } },
  { id: 'cardfly', n: 'Karte fliegt vorbei', kf: { x: [[0, 1.2, 'expo'], [0.3, 0.02], [0.7, -0.02, 'in'], [1, -1.2]], ry: [[0, -60, 'expo'], [0.3, 0], [0.7, 0, 'in'], [1, 60]], scale: [[0, 0.75], [1, 0.75]] }, blur: 0.5, round: 0.06 },
  { id: 'spinzoom', n: 'Wirbel-Einstieg', kf: { rot: [[0, -360, 'expo'], [0.45, 0]], scale: [[0, 0.1, 'expo'], [0.45, 1]] }, blur: 0.7 },
  { id: 'drop3', n: 'Reinfallen', kf: { y: [[0, -1.2, 'bounce'], [0.4, 0]] }, blur: 0.2 },
  { id: 'heartb', n: 'Doppelschlag', kf: { scale: [[0, 1, 'out'], [0.1, 1.18, 'out'], [0.2, 1, 'out'], [0.3, 1.18, 'out'], [0.45, 1]] } },
  { id: 'fadezoom', n: 'Auftauchen', kf: { op: [[0, 0], [0.25, 1]], scale: [[0, 1.25, 'out'], [1, 1]] } },
]
export const MOVEMAP = Object.fromEntries(MOVES.map(m => [m.id, m]))
export function applyMove(c: Clip, id: string) {
  const m = MOVEMAP[id]
  if (!m) return
  // Positions and sizes build on where the layer sits now.
  const big = c.kind === 'video' || c.kind === 'image'
  for (const old of ['scale', 'x', 'y', 'rot', 'rx', 'ry', 'op']) if (m.kf[old] === undefined) continue; else delete c.kf[old]
  const s0 = big ? 1 : 1
  for (const k in m.kf) {
    const b = k === 'x' || k === 'y' ? c.p[k] ?? 0 : 0
    const mul = k === 'scale' ? (c.p.scale ?? 1) * s0 : 1
    c.kf[k] = m.kf[k].map(([t, v, e]): KF => ({ t: t * c.dur, v: v * mul + b, e: e ?? 'smooth' }))
  }
  if (m.blur) c.blur = m.blur
  if (m.round && !c.p.round) c.p.round = m.round
}

// ---------- speed curves ----------
export const CURVES: { id: string; n: string; c: [number, number][] }[] = [
  { id: 'hero', n: 'Held', c: [[0, 1.8], [0.3, 1.8], [0.42, 0.35], [0.62, 0.35], [0.74, 1.8], [1, 1.8]] },
  { id: 'montage', n: 'Montage', c: [[0, 0.8], [0.2, 3.2], [0.35, 0.5], [0.55, 0.5], [0.72, 3.2], [1, 0.8]] },
  { id: 'bullet', n: 'Bullet Time', c: [[0, 3.5], [0.32, 3.5], [0.4, 0.2], [0.66, 0.2], [0.74, 3.5], [1, 3.5]] },
  { id: 'jump', n: 'Sprung', c: [[0, 0.6], [0.4, 0.6], [0.5, 4.5], [0.6, 0.6], [1, 0.6]] },
  { id: 'flashin', n: 'Schnell rein', c: [[0, 4.5], [0.3, 2.5], [0.5, 0.7], [1, 0.7]] },
  { id: 'flashout', n: 'Schnell raus', c: [[0, 0.7], [0.5, 0.7], [0.7, 2.5], [1, 4.5]] },
  { id: 'velocity', n: 'Velocity', c: [[0, 2.6], [0.18, 0.3], [0.36, 2.6], [0.54, 0.3], [0.72, 2.6], [0.88, 0.3], [1, 2.6]] },
  { id: 'heartbeat', n: 'Herzschlag', c: [[0, 0.6], [0.2, 2.4], [0.34, 0.6], [0.5, 2.4], [0.64, 0.6], [1, 0.6]] },
]
