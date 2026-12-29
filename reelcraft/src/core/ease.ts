// Easing: named curves plus free cubic-bezier curves for the graph editor.
export type Bez = [number, number, number, number]
export type Ease = string | Bez

const c1 = 1.70158, c3 = c1 + 1
const bounce = (x: number) => {
  const n = 7.5625, d = 2.75
  if (x < 1 / d) return n * x * x
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375
  return n * (x -= 2.625 / d) * x + 0.984375
}

export const EASES: Record<string, { n: string; f: (x: number) => number; b?: Bez }> = {
  linear: { n: 'Linear', f: x => x, b: [0.33, 0.33, 0.67, 0.67] },
  smooth: { n: 'Weich', f: x => bez([0.42, 0, 0.58, 1], x), b: [0.42, 0, 0.58, 1] },
  in: { n: 'Beschleunigen', f: x => x * x * x, b: [0.55, 0, 1, 0.45] },
  out: { n: 'Abbremsen', f: x => 1 - (1 - x) ** 3, b: [0, 0.55, 0.45, 1] },
  snap: { n: 'Snap', f: x => bez([0.85, 0, 0.15, 1], x), b: [0.85, 0, 0.15, 1] },
  expo: { n: 'Rakete', f: x => (x >= 1 ? 1 : 1 - 2 ** (-10 * x)), b: [0.16, 1, 0.3, 1] },
  back: { n: 'Überschwingen', f: x => 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2, b: [0.34, 1.56, 0.64, 1] },
  elastic: { n: 'Gummi', f: x => (x <= 0 ? 0 : x >= 1 ? 1 : 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1) },
  bounce: { n: 'Aufprall', f: bounce },
  hold: { n: 'Halten', f: x => (x >= 1 ? 1 : 0) },
}

export function bez([x1, y1, x2, y2]: Bez, x: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  // Bisection on a monotone x(t): always converges, also for extreme handles.
  let lo = 0, hi = 1, t = x
  for (let i = 0; i < 24; i++) {
    const m = 1 - t
    const v = 3 * m * m * t * x1 + 3 * m * t * t * x2 + t * t * t
    if (Math.abs(v - x) < 1e-5) break
    if (v < x) lo = t
    else hi = t
    t = (lo + hi) / 2
  }
  const m = 1 - t
  return 3 * m * m * t * y1 + 3 * m * t * t * y2 + t * t * t
}

export function ease(e: Ease | undefined, x: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  if (!e) return x
  if (Array.isArray(e)) return bez(e, x)
  return (EASES[e] ?? EASES.linear).f(x)
}

export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
/** Deterministic pseudo random number in 0..1. */
export const rnd = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}
