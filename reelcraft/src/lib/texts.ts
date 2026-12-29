// Text templates. A template may consist of several layers (for example a bar plus two lines).
import { DEF_SHAPE, DEF_TEXT, newClip, type Anim, type Clip, type Fx, type ShapeStyle, type TextStyle } from '../core/model'
import { mkFx, type FxIn } from './presets'

export interface Part {
  t?: Partial<TextStyle>; sh?: Partial<ShapeStyle>
  p?: Record<string, number>; in?: [string, number]; out?: [string, number]; loop?: string
  ain?: [string, number]; aout?: [string, number]; aloop?: string; fx?: FxIn[]; blend?: string; at?: number
}
export interface TextDef { id: string; n: string; cat: string; parts: Part[]; dur?: number }
export const TEXT_CATS = ['Titel', 'Social', 'Neon & Glow', 'Untertitel', 'Bauchbinde', 'Retro', 'Verspielt', 'Kino']
const T = (id: string, n: string, cat: string, ...parts: Part[]): TextDef => ({ id, n, cat, parts })
const out: [string, number] = ['tfade', 0.35]

export const TEXTS: TextDef[] = [
  // Titel
  T('plain', 'Einfach', 'Titel', { t: { s: 'Dein Text', font: 'Montserrat', size: 0.1 } }),
  T('poster', 'Plakat', 'Titel', { t: { s: 'GROSS\nUND LAUT', font: 'Anton', size: 0.24, lh: 0.98 }, in: ['mask', 0.8], out }),
  T('massive', 'Massiv', 'Titel', { t: { s: 'WUCHT', font: 'Dela Gothic One', size: 0.2, color: '#ffc83d' }, in: ['tslam', 0.6], out }),
  T('outline', 'Umriss', 'Titel', { t: { s: 'KONTUR', font: 'Archivo Black', size: 0.2, color: '#ffffff00', stroke: '#ffffff', strokeW: 0.022 }, in: ['tup', 0.7], out }),
  T('duo', 'Zweifarbig', 'Titel', { t: { s: 'Neue Serie', font: 'Syne', size: 0.14, color: '#ff4a1c', color2: '#ffc83d' }, in: ['tfade', 0.8], out }),
  T('stack', 'Echo-Stapel', 'Titel',
    { t: { s: 'ECHO', font: 'Anton', size: 0.26, color: '#ffffff00', stroke: '#ff4a1c', strokeW: 0.012 }, p: { y: -0.075, op: 0.55 }, in: ['tup', 0.7], out },
    { t: { s: 'ECHO', font: 'Anton', size: 0.26, color: '#ffffff00', stroke: '#ffc83d', strokeW: 0.012 }, p: { y: 0.075, op: 0.55 }, in: ['tdown', 0.7], out },
    { t: { s: 'ECHO', font: 'Anton', size: 0.26 }, in: ['tpop', 0.5], out }),
  T('slab', 'Farbblock', 'Titel', { t: { s: 'NEU HIER', font: 'Archivo Black', size: 0.12, color: '#141213', bg: '#ffc83d', bgPad: 0.35, bgR: 0 }, p: { rot: -4 }, ain: ['stretchx', 0.7], aout: ['stretchx', 0.4] }),
  T('chapter', 'Kapitel', 'Titel',
    { t: { s: 'KAPITEL 01', font: 'Instrument Sans', size: 0.036, spacing: 0.22 }, p: { y: -0.07 }, in: ['tfade', 0.6], out },
    { sh: { type: 'line', w: 0.36, h: 0.02, stroke: '#ffffff', strokeW: 0.004, fill: '#ffffff' }, p: { y: -0.035 }, ain: ['stretchx', 0.8], aout: ['fade', 0.3] },
    { t: { s: 'Der Anfang', font: 'Playfair Display', size: 0.12, shadow: '#000000', shadowB: 0.16 }, p: { y: 0.03 }, in: ['mask', 0.9], out }),
  T('bignum', 'Riesenzahl', 'Titel',
    { t: { s: '1', font: 'Anton', size: 0.6, color: '#ff4a1c' }, p: { y: -0.04 }, ain: ['slam', 0.5], aout: ['zoomout', 0.3] },
    { t: { s: 'Platz eins', font: 'Montserrat', size: 0.08, shadow: '#000000', shadowB: 0.16 }, p: { y: 0.2 }, in: ['wup', 0.6], out }),
  T('glass', 'Milchglas', 'Titel', { t: { s: 'Klar gesagt', font: 'Montserrat', size: 0.09, bg: '#ffffff33', bgPad: 0.5, bgR: 0.4 }, ain: ['rise', 0.7], aout: ['fade', 0.3] }),
  // Social
  T('tiktok', 'Kurzvideo klassisch', 'Social', { t: { s: 'das glaubt mir keiner', font: 'Montserrat', size: 0.072, bg: '#ffffff', color: '#111111', bgPad: 0.35, bgR: 0.35 }, ain: ['pop', 0.4] }),
  T('hook', 'Hook', 'Social', { t: { s: 'WARTE BIS\nZUM ENDE', font: 'Montserrat', size: 0.115, color: '#ffffff', stroke: '#000000', strokeW: 0.02, hl: '#ffe14a', hlMode: 'word' }, in: ['wslam', 0.7], out }),
  T('creator', 'Creator fett', 'Social', { t: { s: 'KRASS', font: 'Montserrat', size: 0.17, color: '#ffe14a', stroke: '#000000', strokeW: 0.03, shadow: '#000000', shadowY: 0.05 }, ain: ['elastic', 0.7], aloop: 'wiggle' }),
  T('follow', 'Folgen', 'Social', { t: { s: '+ Folgen', font: 'Montserrat', size: 0.075, bg: '#ff2d55', bgPad: 0.5, bgR: 0.5 }, p: { y: 0.28 }, ain: ['pop', 0.5], aloop: 'pulse', aout: ['pop', 0.3] }),
  T('swipe', 'Hochwischen', 'Social',
    { sh: { type: 'arrow', fill: '#ffffff', w: 0.12, h: 0.08 }, p: { rot: -90, y: 0.27 }, ain: ['fade', 0.3], aloop: 'bounce' },
    { t: { s: 'Link in der Bio', font: 'Montserrat', size: 0.06 }, p: { y: 0.35 }, in: ['tup', 0.6], out }),
  T('comment', 'Kommentar', 'Social',
    { sh: { type: 'bubble', fill: '#ffffff', w: 0.78, h: 0.3 }, ain: ['pop', 0.5], aout: ['pop', 0.3] },
    { t: { s: 'Wie hast du das\ngemacht?', font: 'Instrument Sans', size: 0.066, color: '#141213' }, p: { y: -0.016 }, in: ['type', 0.9], out: ['tfade', 0.2], at: 0.2 }),
  T('price', 'Preis-Knaller', 'Social',
    { sh: { type: 'burst', fill: '#ff2d55', w: 0.56, h: 0.56 }, ain: ['spin', 0.7], aloop: 'breathe', aout: ['pop', 0.3] },
    { t: { s: 'NUR\n9,99 €', font: 'Archivo Black', size: 0.1, lh: 1 }, p: { rot: -8 }, ain: ['slam', 0.5], aout: ['pop', 0.3], at: 0.3 }),
  T('poll', 'Frage', 'Social', { t: { s: 'A oder B?', font: 'Syne', size: 0.13, bg: '#4c7dff', bgPad: 0.4, bgR: 0.2 }, ain: ['flipy', 0.6], aloop: 'float', aout: ['flipy', 0.4] }),
  T('pov', 'POV', 'Social', { t: { s: 'POV: es ist 3 Uhr nachts', font: 'Instrument Sans', size: 0.06, shadow: '#000000', shadowB: 0.25 }, p: { y: -0.3 }, in: ['tfade', 0.5], out }),
  // Neon & Glow
  T('neonp', 'Neon Pink', 'Neon & Glow', { t: { s: 'Open late', font: 'Pacifico', size: 0.17, color: '#ffe3f1' }, fx: [['neon', { col: '#ff3ea5', amt: 1.9 }]], in: ['tflick', 1], loop: 'flick', out }),
  T('neonc', 'Neon Röhre', 'Neon & Glow', { t: { s: 'MITTERNACHT', font: 'Monoton', size: 0.105, color: '#d9fbff' }, fx: [['neon', { col: '#22d8ff', amt: 1.7 }]], in: ['tflick', 1.1], out }),
  T('neong', 'Laser', 'Neon & Glow', { t: { s: 'LASER', font: 'Orbitron', size: 0.16, color: '#ffffff00', stroke: '#b6ff3d', strokeW: 0.012 }, fx: [['neon', { col: '#7dff2a', amt: 1.8 }]], in: ['tslide', 0.7], out }),
  T('fire', 'Glut', 'Neon & Glow', { t: { s: 'FEUER', font: 'Anton', size: 0.25, color: '#fff1b0', color2: '#ff4a1c' }, fx: [['heat', { amt: 0.5 }], ['neon', { col: '#ff5a1c', amt: 1.4 }]], in: ['tup', 0.7], out }),
  T('holo', 'Hologramm', 'Neon & Glow', { t: { s: 'SYSTEM BEREIT', font: 'Orbitron', size: 0.085, color: '#7df9ff' }, fx: [['glitch', { amt: 0.3 }], ['scanl', { amt: 0.4 }], ['neon', { col: '#22d8ff', amt: 1 }]], in: ['thack', 0.9], out }),
  T('chrome', 'Chrom', 'Neon & Glow', { t: { s: 'CHROM', font: 'Righteous', size: 0.2, color: '#f7fbff', color2: '#7c8fb0', stroke: '#1c2640', strokeW: 0.012 }, fx: [['flare', { amt: 0.5 }]], in: ['tturn', 0.8], out }),
  T('softglow', 'Sanftes Leuchten', 'Neon & Glow', { t: { s: 'golden', font: 'Playfair Display', italic: true, size: 0.15, color: '#fff3d6', shadow: '#000000', shadowB: 0.16 }, fx: [['neon', { col: '#ffb13d', amt: 0.9, rad: 0.7 }]], in: ['tfade', 1], out }),
  // Untertitel
  T('subclean', 'Untertitel klar', 'Untertitel', { t: { s: 'So sehen Untertitel aus', font: 'Montserrat', size: 0.06, stroke: '#000000', strokeW: 0.012 }, p: { y: 0.3 } }),
  T('subbox', 'Untertitel Kasten', 'Untertitel', { t: { s: 'So sehen Untertitel aus', font: 'Instrument Sans', size: 0.055, bg: '#000000b8', bgPad: 0.35, bgR: 0.2 }, p: { y: 0.32 } }),
  T('subkara', 'Mitlese-Wörter', 'Untertitel', { t: { s: 'JEDES WORT ZÄHLT HIER', font: 'Montserrat', size: 0.085, stroke: '#000000', strokeW: 0.02, hl: '#4dff88', hlMode: 'word' }, p: { y: 0.18 }, ain: ['pop', 0.18] }),
  T('subhl', 'Wort-Kasten', 'Untertitel', { t: { s: 'das Wort wird markiert', font: 'Montserrat', size: 0.08, hl: '#8b5cff', hlMode: 'box', shadow: '#000000', shadowB: 0.2 }, p: { y: 0.18 } }),
  T('subone', 'Ein Wort', 'Untertitel', { t: { s: 'eins nach dem anderen', font: 'Anton', size: 0.18, upper: true, stroke: '#000000', strokeW: 0.018 }, p: { y: 0.12 }, loop: 'words' }),
  T('subread', 'Mitlesen', 'Untertitel', { t: { s: 'Der Text wird beim Sprechen hell', font: 'Instrument Sans', size: 0.07 }, p: { y: 0.25 }, loop: 'read' }),
  T('subyellow', 'Arthouse', 'Untertitel', { t: { s: '— Und dann war es still.', font: 'Instrument Sans', italic: true, size: 0.05, color: '#ffe45c', shadow: '#000000', shadowB: 0.12 }, p: { y: 0.36 } }),
  // Bauchbinde
  T('lower1', 'Name + Rolle', 'Bauchbinde',
    { sh: { type: 'rect', fill: '#ff4a1c', w: 0.62, h: 0.11, radius: 0 }, p: { x: -0.16, y: 0.29 }, ain: ['right', 0.6], aout: ['right', 0.4] },
    { t: { s: 'Alex Beispiel', font: 'Montserrat', size: 0.056 }, p: { x: -0.16, y: 0.29 }, in: ['mask', 0.7], out: ['tfade', 0.2], at: 0.15 },
    { t: { s: 'Regie & Schnitt', font: 'Instrument Sans', size: 0.038, bg: '#141213', bgPad: 0.4, bgR: 0 }, p: { x: -0.2, y: 0.345 }, ain: ['right', 0.6], aout: ['fade', 0.2], at: 0.25 }),
  T('lower2', 'Linie & Name', 'Bauchbinde',
    { sh: { type: 'line', stroke: '#ffffff', fill: '#ffffff', strokeW: 0.006, w: 0.5, h: 0.02 }, p: { y: 0.33 }, ain: ['stretchx', 0.7], aout: ['stretchx', 0.3] },
    { t: { s: 'Sam Muster', font: 'Playfair Display', size: 0.08 }, p: { y: 0.29 }, in: ['mask', 0.8], out },
    { t: { s: 'Fotografie', font: 'Instrument Sans', size: 0.036, spacing: 0.12 }, p: { y: 0.36 }, in: ['tfade', 0.8], out, at: 0.2 }),
  T('place', 'Ort', 'Bauchbinde',
    { t: { s: 'LISSABON', font: 'Bebas Neue', size: 0.15, spacing: 0.06, shadow: '#000000', shadowB: 0.15 }, p: { y: 0.23 }, in: ['mask', 0.9], out },
    { t: { s: '38.72° N  9.13° W', font: 'Major Mono Display', size: 0.036 }, p: { y: 0.31 }, in: ['type', 0.9], out, at: 0.3 }),
  T('breaking', 'Eilmeldung', 'Bauchbinde',
    { t: { s: 'EILMELDUNG', font: 'Oswald', size: 0.06, bg: '#d0021b', bgPad: 0.35, bgR: 0 }, p: { x: -0.24, y: 0.27 }, ain: ['right', 0.5], aout: ['fade', 0.2] },
    { t: { s: 'Katze besetzt Schreibtisch', font: 'Oswald', size: 0.062, color: '#141213', bg: '#ffffff', bgPad: 0.35, bgR: 0 }, p: { y: 0.335 }, ain: ['stretchx', 0.6], aout: ['fade', 0.2], at: 0.2 }),
  // Retro
  T('vhs', 'VHS Play', 'Retro', { t: { s: 'PLAY >\n14. JUL 1996', font: 'Press Start 2P', size: 0.045, align: 'left', lh: 1.6 }, p: { x: -0.18, y: -0.34 }, fx: [['vhs', { amt: 0.6 }]] }),
  T('pixel', '8-Bit', 'Retro', { t: { s: 'PRESS START', font: 'Press Start 2P', size: 0.066, color: '#ffe14a', shadow: '#d0021b', shadowX: 0.12, shadowY: 0.12 }, aloop: 'blink' }),
  T('synth', 'Synthwave', 'Retro', { t: { s: 'Miami 84', font: 'Permanent Marker', size: 0.16, color: '#ffd9f3', color2: '#ff3ea5' }, p: { rot: -6 }, fx: [['neon', { col: '#ff2fa8', amt: 1.2 }]], in: ['tslide', 0.7], out }),
  T('groovy', 'Siebziger', 'Retro', { t: { s: 'Groovy', font: 'Shrikhand', size: 0.22, color: '#ff7a2f', stroke: '#fff0cf', strokeW: 0.03, shadow: '#8a2c0d', shadowX: 0.05, shadowY: 0.07 }, in: ['tpop', 0.7], loop: 'wave', out }),
  T('typew', 'Schreibmaschine', 'Retro', { t: { s: 'Akte 23, streng geheim.', font: 'Special Elite', size: 0.07, color: '#141213', bg: '#efe6d2', bgPad: 0.4, bgR: 0 }, in: ['type', 1.6], out }),
  T('fraktur', 'Fraktur', 'Retro', { t: { s: 'Mitternacht', font: 'UnifrakturCook', size: 0.18, color: '#efe6d2' }, in: ['tfade', 0.9], out }),
  T('arcade', 'Game Over', 'Retro', { t: { s: 'GAME OVER', font: 'Press Start 2P', size: 0.08, color: '#ff3b3b' }, fx: [['glitch', { amt: 0.4 }]], in: ['tdrop', 0.9], out }),
  // Verspielt
  T('comicpow', 'Comic POW', 'Verspielt',
    { sh: { type: 'burst', fill: '#ffe14a', stroke: '#141213', strokeW: 0.012, w: 0.7, h: 0.5 }, ain: ['elastic', 0.8], aout: ['pop', 0.3] },
    { t: { s: 'POW!', font: 'Bangers', size: 0.24, color: '#ff2d3f', stroke: '#141213', strokeW: 0.018 }, p: { rot: -8 }, ain: ['slam', 0.5], aloop: 'wiggle', aout: ['pop', 0.3], at: 0.08 }),
  T('bubble', 'Hüpfburg', 'Verspielt', { t: { s: 'juhu!', font: 'Shrikhand', size: 0.2, color: '#ffffff', stroke: '#ff5fa2', strokeW: 0.045 }, in: ['tpop', 0.7], loop: 'bounce', out }),
  T('rainbow', 'Regenbogen', 'Verspielt', { t: { s: 'BUNT BUNT', font: 'Dela Gothic One', size: 0.13 }, in: ['tpop', 0.7], loop: 'rainbow', out }),
  T('hand', 'Handgemalt', 'Verspielt',
    { t: { s: 'schau mal', font: 'Caveat', size: 0.17, shadow: '#000000', shadowB: 0.16 }, in: ['type', 0.7], loop: 'jitter', out },
    { sh: { type: 'under', stroke: '#ffc83d', strokeW: 0.012, w: 0.5, h: 0.06, fill: '#ffc83d' }, p: { y: 0.065 }, ain: ['stretchx', 0.5], aout: ['fade', 0.2], at: 0.4 }),
  T('sticker', 'Aufkleber', 'Verspielt', { t: { s: 'mega!', font: 'Pacifico', size: 0.17, color: '#ff4a1c' }, p: { rot: -7 }, fx: [['outline', { col: '#ffffff' }], ['shadow']], ain: ['elastic', 0.8], aloop: 'float', aout: ['pop', 0.3] }),
  T('marker', 'Marker', 'Verspielt', { t: { s: 'WICHTIG', font: 'Permanent Marker', size: 0.14, color: '#141213', bg: '#d8ff3d', bgPad: 0.2, bgR: 0.05 }, p: { rot: -3 }, ain: ['stretchx', 0.6], aout: ['fade', 0.25] }),
  T('gum', 'Kaugummi', 'Verspielt', { t: { s: 'DEHNBAR', font: 'Anton', size: 0.2, color: '#ff8fc4' }, in: ['telastic', 0.8], loop: 'stretch', out }),
  T('spinw', 'Drehbuchstaben', 'Verspielt', { t: { s: 'WIRBEL', font: 'Righteous', size: 0.18, color: '#1fe0c0' }, in: ['tspin', 0.8], loop: 'coin', out }),
  // Kino
  T('cinema', 'Kinotitel', 'Kino', { t: { s: 'DER LETZTE SOMMER', font: 'Bebas Neue', size: 0.12, spacing: 0.24 }, aloop: 'breathe', in: ['tfade', 1.4], out: ['tfade', 0.8] }),
  T('trailer', 'Trailer', 'Kino', { t: { s: 'DIESEN HERBST', font: 'Bebas Neue', size: 0.14, spacing: 0.14, color: '#fff7e6', color2: '#c79a5b' }, fx: [['rays', { amt: 0.8, cy: 0.5 }]], ain: ['blur', 0.8], aloop: 'kenburns', aout: ['fade', 0.5] }),
  T('elegant', 'Elegant', 'Kino', { t: { s: 'Für immer', font: 'Playfair Display', italic: true, size: 0.14, shadow: '#000000', shadowB: 0.16 }, in: ['mask', 1.1], out: ['tfade', 0.6] }),
  T('fashion', 'Magazin', 'Kino', { t: { s: 'VOGUE-GEFÜHL', font: 'Abril Fatface', size: 0.13 }, in: ['maskw', 0.9], out }),
  T('credits', 'Abspann', 'Kino', { t: { s: 'Regie\nAlex Beispiel\n\nKamera\nSam Muster\n\nMusik\nKim Klang', font: 'Playfair Display', size: 0.06, lh: 1.35 }, ain: ['fade', 0.6], aout: ['fade', 0.6], aloop: 'panu' }),
  T('minimal', 'Reduziert', 'Kino', { t: { s: 'zwei Jahre später', font: 'Instrument Sans', size: 0.05 }, in: ['tfade', 1], out: ['tfade', 0.6] }),
  T('glitcht', 'Glitch-Titel', 'Kino', { t: { s: 'SIGNAL VERLOREN', font: 'Rubik Glitch', size: 0.13 }, fx: [['glitch', { amt: 0.55 }], ['rgb', { amt: 0.5 }]], in: ['thack', 0.8], out }),
]
export const TEXTDEFMAP = Object.fromEntries(TEXTS.map(t => [t.id, t]))
const an = (a?: [string, number]): Anim | undefined => (a ? { id: a[0], dur: a[1] } : undefined)

export function partClip(x: Part, track: string, start: number, dur: number): Clip {
  const kind = x.t ? 'text' : 'shape', at = Math.min(x.at ?? 0, dur * 0.4)
  const c = newClip(kind, track, start + at, dur - at, {
    p: { ...x.p }, fx: (x.fx ?? []).map(([t, p]): Fx => mkFx(t, p)), blend: x.blend ?? 'normal',
    tin: an(x.in), tout: an(x.out), tloop: x.loop ? { id: x.loop, dur: 1 } : undefined,
    ain: an(x.ain), aout: an(x.aout), aloop: x.aloop ? { id: x.aloop, dur: 1 } : undefined,
  })
  if (x.t) c.text = { ...DEF_TEXT, ...x.t }
  else c.shape = { ...DEF_SHAPE, ...x.sh }
  // Short clips must not spend their whole life animating.
  for (const k of ['tin', 'tout', 'ain', 'aout'] as const) if (c[k]) c[k]!.dur = Math.min(c[k]!.dur, c.dur * 0.45)
  return c
}
/** Build the layers of a text template; `lines` replaces the texts in order. */
export function textClips(id: string, start: number, dur = 3, lines: string[] = []): Clip[] {
  const d = TEXTDEFMAP[id] ?? TEXTDEFMAP.plain
  let i = 0
  return d.parts.map(x => {
    const c = partClip(x, '', start, dur)
    if (c.text && lines[i] !== undefined) c.text.s = lines[i]
    if (c.text) i++
    c.name = c.text ? '' : d.n
    return c
  })
}
