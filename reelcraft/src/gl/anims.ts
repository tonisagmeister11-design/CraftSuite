import { EASES, clamp, rnd } from '../core/ease'

/** Offsets a preset adds to a layer. x/y are fractions of the frame, r/rx/ry degrees. */
export interface Mod { x: number; y: number; s: number; sx: number; sy: number; r: number; rx: number; ry: number; a: number; blur: number }
export const modZero = (): Mod => ({ x: 0, y: 0, s: 1, sx: 1, sy: 1, r: 0, rx: 0, ry: 0, a: 1, blur: 0 })
const E = (n: string) => EASES[n].f
const out = E('out'), expo = E('expo'), back = E('back'), elastic = E('elastic'), bounce = E('bounce')
const quick = (p: number) => clamp(p * 3)

export interface AnimDef { id: string; n: string; f: (p: number) => Partial<Mod> }
/** p runs 0 to 1, 1 = resting position. Played backwards as an out animation. */
export const LAYER_ANIMS: AnimDef[] = [
  { id: 'fade', n: 'Einblenden', f: p => ({ a: out(p) }) },
  { id: 'up', n: 'Von unten', f: p => ({ y: 0.35 * (1 - expo(p)), a: quick(p) }) },
  { id: 'down', n: 'Von oben', f: p => ({ y: -0.35 * (1 - expo(p)), a: quick(p) }) },
  { id: 'left', n: 'Von rechts', f: p => ({ x: 0.6 * (1 - expo(p)), a: quick(p) }) },
  { id: 'right', n: 'Von links', f: p => ({ x: -0.6 * (1 - expo(p)), a: quick(p) }) },
  { id: 'pop', n: 'Aufploppen', f: p => ({ s: Math.max(0, back(p)), a: clamp(p * 6) }) },
  { id: 'elastic', n: 'Gummi', f: p => ({ s: Math.max(0, elastic(p)), a: clamp(p * 8) }) },
  { id: 'zoomin', n: 'Heranzoomen', f: p => ({ s: 0.4 + 0.6 * expo(p), a: quick(p) }) },
  { id: 'zoomout', n: 'Einschlag', f: p => ({ s: 1 + 2.2 * (1 - expo(p)), a: quick(p), blur: 0.3 * (1 - expo(p)) }) },
  { id: 'slam', n: 'Hammer', f: p => { const q = clamp(p / 0.35); const k = p > 0.35 ? Math.exp(-(p - 0.35) * 9) : 0; return { s: p < 0.35 ? 3 - 2 * q * q * q : 1, x: k * 0.02 * Math.sin(p * 90), y: k * 0.02 * Math.cos(p * 77), a: clamp(q * 2) } } },
  { id: 'spin', n: 'Eindrehen', f: p => ({ r: -200 * (1 - expo(p)), s: 0.2 + 0.8 * expo(p), a: quick(p) }) },
  { id: 'swing', n: 'Einschwingen', f: p => ({ r: 35 * (1 - elastic(p)), a: quick(p) }) },
  { id: 'drop', n: 'Fallen lassen', f: p => ({ y: -0.7 * (1 - bounce(p)), a: clamp(p * 6) }) },
  { id: 'flipx', n: 'Klappe seitlich', f: p => ({ ry: 90 * (1 - back(p)), a: quick(p) }) },
  { id: 'flipy', n: 'Klappe vorn', f: p => ({ rx: -90 * (1 - back(p)), a: quick(p) }) },
  { id: 'tumble', n: '3D-Salto', f: p => ({ rx: 220 * (1 - expo(p)), ry: -120 * (1 - expo(p)), s: 0.3 + 0.7 * expo(p), a: quick(p) }) },
  { id: 'stretchx', n: 'Dehnen quer', f: p => ({ sx: Math.max(0, elastic(p)), sy: 1 + 0.4 * (1 - expo(p)), a: clamp(p * 8) }) },
  { id: 'stretchy', n: 'Dehnen hoch', f: p => ({ sy: Math.max(0, elastic(p)), sx: 1 + 0.3 * (1 - expo(p)), a: clamp(p * 8) }) },
  { id: 'blur', n: 'Schärfe ziehen', f: p => ({ blur: 1 - out(p), a: out(p), s: 1 + 0.08 * (1 - out(p)) }) },
  { id: 'whip', n: 'Peitsche', f: p => ({ x: 1.1 * (1 - expo(p)), r: 8 * (1 - expo(p)), blur: 0.6 * (1 - expo(p)) }) },
  { id: 'rise', n: 'Aufsteigen 3D', f: p => ({ rx: 55 * (1 - expo(p)), y: 0.4 * (1 - expo(p)), a: quick(p) }) },
  { id: 'jelly', n: 'Wackelpudding', f: p => { const k = Math.exp(-p * 5) * Math.sin(p * 26); return { sx: 1 + k * 0.35, sy: 1 - k * 0.35, a: clamp(p * 9) } } },
  { id: 'flick', n: 'Aufflackern', f: p => ({ a: p > 0.75 ? 1 : rnd(Math.floor(p * 18)) > 0.45 ? 1 : 0 }) },
  { id: 'glide', n: 'Sanft gleiten', f: p => ({ y: 0.06 * (1 - out(p)), a: out(p) }) },
  { id: 'corner', n: 'Aus der Ecke', f: p => ({ x: -0.6 * (1 - expo(p)), y: 0.5 * (1 - expo(p)), r: -40 * (1 - expo(p)), a: quick(p) }) },
  { id: 'step', n: 'Stop-Motion', f: p => { const q = Math.floor(p * 6) / 6; return { x: 0.25 * (1 - q), r: (rnd(Math.floor(p * 6)) - 0.5) * 14 * (1 - q), a: p > 0.05 ? 1 : 0 } } },
]
export const LAYERMAP = Object.fromEntries(LAYER_ANIMS.map(a => [a.id, a]))

export interface LoopDef { id: string; n: string; f: (t: number, beat: number) => Partial<Mod> }
export const LOOPS: LoopDef[] = [
  { id: 'float', n: 'Schweben', f: t => ({ y: 0.012 * Math.sin(t * 2), r: 1.2 * Math.sin(t * 1.3) }) },
  { id: 'breathe', n: 'Atmen', f: t => ({ s: 1 + 0.05 * Math.sin(t * 2.6) }) },
  { id: 'kenburns', n: 'Kamerafahrt rein', f: t => ({ s: 1 + 0.05 * t }) },
  { id: 'kenburnso', n: 'Kamerafahrt raus', f: t => ({ s: 1 + 0.35 * Math.exp(-t * 0.28) }) },
  { id: 'panl', n: 'Schwenk links', f: t => ({ s: 1.18, x: 0.08 - 0.16 * clamp(t / 5) }) },
  { id: 'panr', n: 'Schwenk rechts', f: t => ({ s: 1.18, x: -0.08 + 0.16 * clamp(t / 5) }) },
  { id: 'pulse', n: 'Herzschlag', f: t => { const q = (t * 1.2) % 1; return { s: 1 + 0.12 * Math.exp(-q * 9) + 0.07 * (q > 0.22 ? Math.exp(-(q - 0.22) * 9) : 0) } } },
  { id: 'beat', n: 'Im Takt', f: (_, b) => ({ s: 1 + 0.16 * b }) },
  { id: 'beatrot', n: 'Kopfnicken im Takt', f: (t, b) => ({ s: 1 + 0.08 * b, r: 7 * b * (Math.floor(t * 2) % 2 ? 1 : -1) }) },
  { id: 'shake', n: 'Zittern', f: t => { const q = Math.floor(t * 24); return { x: (rnd(q) - 0.5) * 0.014, y: (rnd(q + 50) - 0.5) * 0.01, r: (rnd(q + 99) - 0.5) * 2 } } },
  { id: 'wiggle', n: 'Wackeln', f: t => ({ r: 6 * Math.sin(t * 9) }) },
  { id: 'swing', n: 'Pendeln', f: t => ({ r: 12 * Math.sin(t * 2.4), x: 0.02 * Math.sin(t * 2.4) }) },
  { id: 'spin', n: 'Drehen', f: t => ({ r: t * 90 }) },
  { id: 'coin', n: 'Münze', f: t => ({ ry: t * 180 }) },
  { id: 'card', n: '3D-Karte', f: t => ({ ry: 22 * Math.sin(t * 1.5), rx: 12 * Math.sin(t * 1.1 + 1) }) },
  { id: 'bounce', n: 'Hüpfen', f: t => { const q = (t * 1.6) % 1, h = 4 * q * (1 - q); return { y: -0.05 * h, sy: 1 - 0.14 * Math.exp(-q * 14), sx: 1 + 0.1 * Math.exp(-q * 14) } } },
  { id: 'jelly', n: 'Glibber', f: t => ({ sx: 1 + 0.05 * Math.sin(t * 7), sy: 1 - 0.05 * Math.sin(t * 7) }) },
  { id: 'stop', n: 'Stop-Motion', f: t => { const q = Math.floor(t * 6); return { r: (rnd(q) - 0.5) * 5, x: (rnd(q + 9) - 0.5) * 0.01, s: 1 + (rnd(q + 3) - 0.5) * 0.03 } } },
  { id: 'blink', n: 'Blinken', f: t => ({ a: (t * 1.6) % 1 < 0.6 ? 1 : 0.1 }) },
]
export const LOOPMAP = Object.fromEntries(LOOPS.map(a => [a.id, a]))

/** Per glyph offsets; x/y in em. ch replaces the character, col the colour. */
export interface GMod { x: number; y: number; s: number; sx: number; sy: number; r: number; a: number; ch?: string; col?: string; clip?: boolean }
export const gZero = (): GMod => ({ x: 0, y: 0, s: 1, sx: 1, sy: 1, r: 0, a: 1 })
export interface TAnimDef { id: string; n: string; by: 'char' | 'word' | 'line'; ov?: number; f: (p: number, i: number, n: number, t: number) => Partial<GMod> }
const GL = '#%&@$?!<>/\\=+*XZ01'
/** ov = share of the total time one unit takes (rest is stagger). */
export const TEXT_IN: TAnimDef[] = [
  { id: 'type', n: 'Schreibmaschine', by: 'char', ov: 0.01, f: p => ({ a: p > 0 ? 1 : 0 }) },
  { id: 'tup', n: 'Buchstaben hoch', by: 'char', f: p => ({ y: 0.9 * (1 - expo(p)), a: quick(p) }) },
  { id: 'tdown', n: 'Buchstaben runter', by: 'char', f: p => ({ y: -0.9 * (1 - expo(p)), a: quick(p) }) },
  { id: 'mask', n: 'Aus der Zeile', by: 'char', f: p => ({ y: 1.15 * (1 - expo(p)), clip: true }) },
  { id: 'maskw', n: 'Zeile aufziehen', by: 'line', ov: 0.7, f: p => ({ y: 1.15 * (1 - expo(p)), clip: true }) },
  { id: 'tpop', n: 'Plopp', by: 'char', f: p => ({ s: Math.max(0, back(p)), a: clamp(p * 6) }) },
  { id: 'wpop', n: 'Wort-Plopp', by: 'word', f: p => ({ s: Math.max(0, back(p)), a: clamp(p * 6) }) },
  { id: 'wup', n: 'Wort für Wort hoch', by: 'word', f: p => ({ y: 0.7 * (1 - expo(p)), a: quick(p) }) },
  { id: 'wslam', n: 'Wort-Hammer', by: 'word', ov: 0.3, f: p => ({ s: 1 + 2.4 * (1 - expo(p)), a: quick(p) }) },
  { id: 'tslam', n: 'Buchstaben-Hammer', by: 'char', f: p => ({ s: 1 + 3 * (1 - expo(p)), a: quick(p) }) },
  { id: 'tspin', n: 'Wirbel', by: 'char', f: p => ({ r: -220 * (1 - expo(p)), s: expo(p), a: quick(p) }) },
  { id: 'tflip', n: 'Umklappen', by: 'char', f: p => ({ sy: back(p), a: quick(p) }) },
  { id: 'tturn', n: 'Drehtür', by: 'char', f: p => ({ sx: Math.max(0, back(p)), a: quick(p) }) },
  { id: 'tdrop', n: 'Regen', by: 'char', f: (p, i) => ({ y: -3 * (1 - bounce(p)) * (0.7 + 0.6 * rnd(i)), r: 40 * (rnd(i + 5) - 0.5) * (1 - bounce(p)), a: clamp(p * 6) }) },
  { id: 'telastic', n: 'Gummiband', by: 'char', f: p => ({ sy: Math.max(0, elastic(p)), sx: 1 + 0.5 * (1 - expo(p)), a: clamp(p * 8) }) },
  { id: 'tslide', n: 'Reinfahren', by: 'char', f: p => ({ x: 2.2 * (1 - expo(p)), a: quick(p) }) },
  { id: 'tscatter', n: 'Zusammenfliegen', by: 'char', ov: 0.8, f: (p, i) => ({ x: (rnd(i * 3) - 0.5) * 9 * (1 - expo(p)), y: (rnd(i * 7 + 1) - 0.5) * 7 * (1 - expo(p)), r: (rnd(i + 2) - 0.5) * 500 * (1 - expo(p)), a: quick(p) }) },
  { id: 'thack', n: 'Hacker', by: 'char', ov: 0.35, f: (p, i, _, t) => ({ a: p > 0 ? 1 : 0, ch: p < 1 ? GL[Math.floor(rnd(i * 13 + Math.floor(t * 22)) * GL.length)] : undefined }) },
  { id: 'tflick', n: 'Neon-Zünden', by: 'char', ov: 0.6, f: (p, i) => ({ a: p >= 0.8 ? 1 : rnd(Math.floor(p * 14) + i * 31) > 0.55 ? 1 : 0.06 }) },
  { id: 'twave', n: 'La-Ola', by: 'char', f: p => ({ y: -Math.sin(p * Math.PI) * 0.8, a: quick(p) }) },
  { id: 'tzig', n: 'Zickzack', by: 'char', f: (p, i) => ({ y: (i % 2 ? 1 : -1) * 1.4 * (1 - expo(p)), a: quick(p) }) },
  { id: 'lines', n: 'Zeilen von links', by: 'line', ov: 0.6, f: (p, i) => ({ x: (i % 2 ? 6 : -6) * (1 - expo(p)), a: quick(p) }) },
  { id: 'tfade', n: 'Sanft einblenden', by: 'char', ov: 0.5, f: p => ({ a: out(p) }) },
  { id: 'center', n: 'Aus der Mitte', by: 'char', ov: 0.9, f: (p, i, n) => ({ x: ((n - 1) / 2 - i) * 0.5 * (1 - expo(p)), a: quick(p) }) },
]
export const TEXTMAP = Object.fromEntries(TEXT_IN.map(a => [a.id, a]))
export interface TLoopDef { id: string; n: string; by: 'char' | 'word'; f: (t: number, i: number, n: number, beat: number, w01: number) => Partial<GMod> }
export const TEXT_LOOP: TLoopDef[] = [
  { id: 'wave', n: 'Welle', by: 'char', f: (t, i) => ({ y: 0.14 * Math.sin(t * 5 - i * 0.55) }) },
  { id: 'bounce', n: 'Hüpfwelle', by: 'char', f: (t, i) => ({ y: -0.28 * Math.max(0, Math.sin(t * 5 - i * 0.5)) }) },
  { id: 'jitter', n: 'Krakel', by: 'char', f: (t, i) => { const q = Math.floor(t * 9) + i * 17; return { x: (rnd(q) - 0.5) * 0.08, y: (rnd(q + 3) - 0.5) * 0.08, r: (rnd(q + 7) - 0.5) * 9 } } },
  { id: 'rainbow', n: 'Regenbogen', by: 'char', f: (t, i) => ({ col: `hsl(${(i * 26 - t * 160) % 360} 95% 60%)` }) },
  { id: 'beat', n: 'Beat-Hüpfer', by: 'char', f: (_, i, __, b) => ({ s: 1 + 0.25 * b, y: -0.12 * b * (i % 2 ? 1 : 0) }) },
  { id: 'swing', n: 'Schaukeln', by: 'char', f: (t, i) => ({ r: 12 * Math.sin(t * 4 - i * 0.4) }) },
  { id: 'flick', n: 'Neon-Flackern', by: 'char', f: (t, i) => ({ a: rnd(Math.floor(t * 11) + i * 53) > 0.94 ? 0.25 : 1 }) },
  { id: 'glitch', n: 'Zeichen-Glitch', by: 'char', f: (t, i) => { const q = Math.floor(t * 14); return rnd(q * 3 + i * 7) > 0.93 ? { ch: GL[Math.floor(rnd(q + i) * GL.length)], x: 0.08, col: '#35f0ff' } : {} } },
  { id: 'stretch', n: 'Kaugummi', by: 'char', f: (t, i) => ({ sy: 1 + 0.35 * Math.sin(t * 4 - i * 0.6) }) },
  { id: 'coin', n: 'Drehende Buchstaben', by: 'char', f: (t, i) => ({ sx: Math.cos(clamp(((t * 0.8 - i * 0.05) % 1.8) * 1.4) * Math.PI * 2) }) },
  { id: 'words', n: 'Ein Wort nach dem anderen', by: 'word', f: (_, i, n, __, w) => { const k = Math.min(n - 1, Math.floor(w * n)), q = w * n - k; return { a: i === k ? 1 : 0, s: 1 + 0.35 * Math.exp(-q * 9) } } },
  { id: 'read', n: 'Mitlesen', by: 'word', f: (_, i, n, __, w) => ({ a: w * n >= i ? 1 : 0.28 }) },
]
export const TLOOPMAP = Object.fromEntries(TEXT_LOOP.map(a => [a.id, a]))
