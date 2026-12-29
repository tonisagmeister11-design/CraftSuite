const files = import.meta.glob([
  '/node_modules/@fontsource/{anton,archivo-black,bangers,bebas-neue,dela-gothic-one,major-mono-display,monoton,pacifico,permanent-marker,press-start-2p,righteous,rubik-glitch,shrikhand,special-elite,abril-fatface}/files/*-latin-400-normal.woff2',
  '/node_modules/@fontsource/{caveat,oswald,unifrakturcook}/files/*-latin-700-normal.woff2',
  '/node_modules/@fontsource/{montserrat,orbitron,playfair-display,syne}/files/*-latin-800-normal.woff2',
  '/node_modules/@fontsource-variable/{anybody,instrument-sans}/files/*-latin-standard-normal.woff2',
], { eager: true, query: '?url', import: 'default' }) as Record<string, string>

/** Fonts for titles: [CSS name, label, character]. */
export const FONTS: [string, string][] = [
  ['Anton', 'Plakat'], ['Bebas Neue', 'Schmal'], ['Montserrat', 'Modern'], ['Archivo Black', 'Fett'], ['Oswald', 'Kompakt'], ['Syne', 'Design'],
  ['Dela Gothic One', 'Massiv'], ['Anybody', 'Breit'], ['Instrument Sans', 'Klar'], ['Bangers', 'Comic'], ['Permanent Marker', 'Marker'], ['Caveat', 'Handschrift'],
  ['Pacifico', 'Surf'], ['Shrikhand', 'Schwung'], ['Righteous', 'Retro'], ['Monoton', 'Neonröhre'], ['Orbitron', 'Sci-Fi'], ['Rubik Glitch', 'Glitch'],
  ['Press Start 2P', '8-Bit'], ['Major Mono Display', 'Mono'], ['Special Elite', 'Schreibmaschine'], ['Playfair Display', 'Elegant'], ['Abril Fatface', 'Magazin'], ['UnifrakturCook', 'Fraktur'],
]
const slug = (n: string) => n.toLowerCase().replace(/ /g, '-')
const WEIGHT: Record<string, string> = { caveat: '700', oswald: '700', unifrakturcook: '700', montserrat: '800', orbitron: '800', 'playfair-display': '800', syne: '800', anybody: '100 900', 'instrument-sans': '400 700' }

export async function loadFonts() {
  const jobs = FONTS.map(async ([name]) => {
    const s = slug(name)
    const hit = Object.entries(files).find(([p]) => p.includes(`/${s}/files/`))
    if (!hit) return
    try {
      const f = new FontFace(name, `url(${hit[1]})`, { weight: WEIGHT[s] ?? '400', ...(s === 'anybody' ? { stretch: '50% 150%' } : s === 'instrument-sans' ? { stretch: '75% 100%' } : {}) })
      document.fonts.add(await f.load())
    } catch (e) { console.warn('font', name, e) }
  })
  await Promise.all(jobs)
}
