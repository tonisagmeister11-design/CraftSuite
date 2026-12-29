// The Groq assistant. The key belongs to the user, stays in this browser and goes only to api.groq.com.
import { addCues, groupWords } from './actions'
import { Mixer, SR } from './audio'
import { catalog, describe, runCommands, type Cmd, type Outcome } from './commands'
import { duration, isTimed, mediaOf } from './model'
import { store, Emitter } from './store'

const API = 'https://api.groq.com/openai/v1'
const KEY = 'reelcraft.groq', MODEL = 'reelcraft.groq.model'
export const DEFAULT_MODEL = 'openai/gpt-oss-120b'
const ls = { get: (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }, set: (k: string, v: string) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k) } catch { /* private mode */ } } }

export interface Msg { who: 'me' | 'ai'; text: string; done?: Outcome[]; err?: boolean; undo?: number }
export const ai = {
  key: ls.get(KEY), model: ls.get(MODEL) || DEFAULT_MODEL, models: [] as string[], log: [] as Msg[], busy: '', change: new Emitter(), abort: null as AbortController | null,
}
const say = (m: Msg) => { ai.log.push(m); ai.change.emit() }
const busy = (s: string) => { ai.busy = s; ai.change.emit() }
export class AiError extends Error { constructor(m: string, public status = 0, public code = '') { super(m) } }

async function call(path: string, init: RequestInit = {}, key = ai.key): Promise<any> {
  let r: Response
  try { r = await fetch(API + path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${key}` } }) } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new AiError(navigator.onLine === false ? 'Du bist gerade offline.' : 'Groq ist nicht erreichbar. Prüfe deine Verbindung.')
  }
  if (r.ok) return r.json()
  const j = await r.json().catch(() => null), code = String(j?.error?.code ?? ''), msg = String(j?.error?.message ?? '')
  if (r.status === 401) throw new AiError('Groq nimmt diesen Key nicht an. Prüfe ihn oder erstelle einen neuen.', 401)
  if (r.status === 429) {
    const s = Math.ceil(+(r.headers.get('retry-after') ?? 0) || +(msg.match(/try again in ([\d.]+)s/)?.[1] ?? 0))
    throw new AiError(s > 0 && s < 180 ? `Dein Groq-Limit ist kurz erreicht. In ${s} Sekunden geht es weiter.` : 'Dein Groq-Limit für heute ist aufgebraucht. Später geht es weiter.', 429)
  }
  if (r.status === 413) throw new AiError('Die Anfrage ist zu groß für dein Groq-Limit.', 413)
  if (r.status === 404 || /model/.test(code)) throw new AiError(`Das Modell „${ai.model}“ ist für deinen Key nicht verfügbar. Wähle ein anderes.`, r.status, 'model')
  if (r.status >= 500) throw new AiError('Groq hat gerade ein Problem. Versuche es gleich noch einmal.', r.status)
  throw new AiError(msg.slice(0, 200) || `Groq meldet Fehler ${r.status}.`, r.status, code)
}
const chatModel = (id: string) => !/whisper|guard|tts|orpheus|safeguard|embed/i.test(id)
/** Check a key and remember it. */
export async function connect(key: string) {
  key = key.trim()
  const j = await call('/models', {}, key)
  ai.models = (j.data as { id: string; active?: boolean }[]).filter(m => m.active !== false && chatModel(m.id)).map(m => m.id).sort()
  if (ai.models.length && !ai.models.includes(ai.model)) setModel(ai.models.includes(DEFAULT_MODEL) ? DEFAULT_MODEL : ai.models.find(m => /gpt-oss|qwen|llama/.test(m)) ?? ai.models[0])
  ai.key = key
  ls.set(KEY, key)
  ai.change.emit()
}
export function disconnect() { ai.key = ''; ls.set(KEY, ''); ai.models = []; ai.log = []; ai.change.emit() }
export function setModel(m: string) { ai.model = m; ls.set(MODEL, m); ai.change.emit() }

const RULES = `Du bist der Schnitt-Assistent im Video-Editor ReelCraft und bedienst ihn vollständig über Befehle.
Antworte NUR mit JSON: {"say":"kurze Antwort auf Deutsch, per du, höchstens 2 Sätze","do":[{"op":"..."}]}
Gemeint ist ohne Angabe der ausgewählte Clip, sonst der unter dem Abspielkopf. "der erste Clip" = erster auf der Hauptspur. Zeiten in Sekunden der Timeline. Ist etwas offen gelassen, entscheide geschmackvoll selbst. Tu nur, was verlangt ist. Bei reinen Fragen ist "do" leer. Du siehst Clip-Daten, aber kein Bild und keinen Ton; behaupte nichts über den Bildinhalt.
clip: Nummer | [Nummern] | "sel" | "main" (alle der Hauptspur) | "all" | "text" | "video" | "image" | "audio"
Befehle (?=optional):
split clip? at|[at] · delete clip · trim clip from? to? dur? · move clip to|before|after layer? · order clips:[…] · duplicate clip · freeze clip at
speed clip v?|curve? (Name oder [[0..1,tempo],…]) keepPitch? · reverse clip on? · select clip
fx clip id p?:{regler:wert} (clip "all" = Effekt über allem, at? dur?) · unfx clip id|"all" · style clip id · look clip id amt?
set clip p:{x,y (Anteil des Bildes, 0=Mitte), scale(1=normal), sx, sy, rot, rx, ry(3D Grad), op, cl cr ct cb(Beschnitt), round(0-.5), vol, pan; Farbe -1..1: exp con sat vib temp tint hi sh fade hue sharp vig grain; "effekt.regler"}
key clip prop keys:[[sekundeImClip,wert,ease?],…] (Keyframes, leer = löschen) · camera clip id · anim clip in? out? loop? dur? ("none" entfernt) · motionblur clip v
trans clip|"all" id dur? (Übergang vor dem Clip) · mask clip id x? y? w? h? soft? inv? · blend clip id · fit clip v:"cover"|"contain" · flip clip dir:"x"|"y"
text s at? dur? style? size?(.05 klein .12 normal .25 riesig) color? font? x? y?(.35 = unten) in? out? loop? stroke? strokeW? shadow? bg? hl? hlMode? upper? · edittext clip (gleiche Felder)
shape id at? dur? fill? w? h? x? y? · gen id at? dur? p?{c1,c2:"#hex"} main?(auf Hauptspur)
music id vol? · sfx id at|[at] vol? · volume clip v(0-4) · mute clip on? · fade clip in? out? audio?:true · voice clip id · detach clip
format v:"9:16" · project name? fps? bg? · beatcut clip? every? · snapbeats · fitmusic · marker at · seek at
captions (Untertitel aus der Sprache) style? words?
Effekt-Regler heißen meist amt (0..1), spd, size, rad(blur), col.`

const parse = (s: string): { say?: string; do?: Cmd[] } => {
  try { return JSON.parse(s) } catch { /* text around it */ }
  const a = s.indexOf('{'), b = s.lastIndexOf('}')
  if (a >= 0 && b > a) try { return JSON.parse(s.slice(a, b + 1)) } catch { /* not JSON */ }
  return { say: s.slice(0, 400) }
}
async function chat(messages: { role: string; content: string }[], signal: AbortSignal) {
  const body: Record<string, unknown> = { model: ai.model, messages, temperature: 0.3, max_completion_tokens: 1800, response_format: { type: 'json_object' } }
  if (/gpt-oss/.test(ai.model)) { body.reasoning_effort = 'low'; body.include_reasoning = false }
  const go = () => call('/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  let j
  try { j = await go() } catch (e) {
    if (!(e instanceof AiError) || e.status !== 400) throw e
    // The model missed the JSON format, or does not know one of the options.
    delete body.response_format
    delete body.reasoning_effort
    delete body.include_reasoning
    j = await go()
  }
  return String(j.choices?.[0]?.message?.content ?? '')
}

/** Carry out one request. All changes together are one undo step. */
export async function ask(text: string) {
  if (!ai.key || ai.busy || !text.trim()) return
  say({ who: 'me', text })
  ai.abort = new AbortController()
  busy('Denkt nach')
  const past = ai.log.slice(-7, -1).filter(m => !m.err).map(m => ({ role: m.who === 'me' ? 'user' : 'assistant', content: m.who === 'me' ? m.text : JSON.stringify({ say: m.text, do: [] }) }))
  const msgs = [{ role: 'system', content: RULES + '\n' + catalog() }, ...past, { role: 'user', content: `PROJEKT\n${describe()}\n\nAUFTRAG\n${text}` }]
  const all: Outcome[] = []
  let answer = ''
  const undoBefore = store.undoDepth
  try {
    for (let round = 0; round < 2; round++) {
      const raw = await chat(msgs, ai.abort.signal)
      const j = parse(raw)
      if (j.say) answer = String(j.say)
      const list = (Array.isArray(j.do) ? j.do : []).filter(c => c && typeof c === 'object').slice(0, 60)
      if (!list.length) break
      busy('Schneidet')
      const cap = list.filter(c => c.op === 'captions')
      const res = runCommands(list.filter(c => c.op !== 'captions'))
      for (const c of cap) try { res.push({ ok: true, op: 'captions', info: `${await autoCaptions(typeof c.style === 'string' ? c.style : undefined, Number(c.words) || 4)} Zeilen` }) } catch (e) { res.push({ ok: false, op: 'captions', info: (e as Error).message }) }
      const bad = res.filter(x => !x.ok)
      if (!bad.length || round) { all.push(...res); break }
      all.push(...res.filter(x => x.ok))
      msgs.push({ role: 'assistant', content: raw }, { role: 'user', content: `Nicht geklappt:\n${bad.map(b => `${b.op}: ${b.info}`).join('\n')}\nDer Rest ist erledigt. PROJEKT JETZT\n${describe()}\nSchicke nur die korrigierten Befehle.` })
      busy('Bessert nach')
      try {
        const raw2 = await chat(msgs, ai.abort.signal), j2 = parse(raw2)
        const list2 = (Array.isArray(j2.do) ? j2.do : []).filter(c => c && typeof c === 'object' && c.op !== 'captions')
        if (j2.say) answer = String(j2.say)
        all.push(...(list2.length ? runCommands(list2) : bad))
      } catch (e) { if ((e as Error).name === 'AbortError') throw e; all.push(...bad) }
      break
    }
    store.squash(undoBefore)
    say({ who: 'ai', text: answer || (all.some(x => x.ok) ? 'Erledigt.' : 'Damit konnte ich nichts anfangen. Sag es noch einmal anders.'), done: all, undo: store.undoDepth > undoBefore ? store.undoDepth : undefined })
  } catch (e) {
    store.squash(undoBefore)
    if ((e as Error).name === 'AbortError') say({ who: 'ai', text: 'Abgebrochen.', err: true })
    else say({ who: 'ai', text: (e as Error).message, err: true })
  } finally {
    ai.abort = null
    busy('')
  }
}

// ---------- speech to subtitles ----------
function wav16(x: Float32Array): Blob {
  const b = new DataView(new ArrayBuffer(44 + x.length * 2)), s = (o: number, t: string) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)))
  s(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); s(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true)
  b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); s(36, 'data'); b.setUint32(40, x.length * 2, true)
  for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 32767, true)
  return new Blob([b.buffer], { type: 'audio/wav' })
}
/** Recognise speech in the project and place it as subtitles. Built-in music is left out. */
export async function autoCaptions(style = 'subkara', words = 4): Promise<number> {
  if (!ai.key) throw new AiError('Verbinde zuerst deinen Groq-Key.')
  const p = structuredClone(store.project)
  p.clips = p.clips.filter(c => isTimed(c) && !c.mute && mediaOf(p, c)?.hasAudio && !mediaOf(p, c)?.synth)
  // Video sound first: with a voice in the videos, extra songs only disturb.
  if (p.clips.some(c => c.kind === 'video' && (c.p.vol ?? 1) > 0.02)) p.clips = p.clips.filter(c => c.kind === 'video' || !mediaOf(p, c)?.beats || (mediaOf(p, c)?.dur ?? 0) < 60)
  if (!p.clips.length) throw new AiError('Im Projekt ist keine Sprache: Es gibt kein Video und keine Aufnahme mit Ton.')
  const was = ai.busy
  busy('Hört zu')
  try {
    const mixer = new Mixer(), dur = duration(p), PART = 480, ws: { word: string; start: number; end: number }[] = []
    for (let t = 0; t < dur; t += PART) {
      const len = Math.min(PART, dur - t), x = new Float32Array(Math.floor(len * 16000))
      for (let o = 0; o < x.length; o += 16000) {
        const n = Math.min(16000, x.length - o), [l, r] = await mixer.mix(p, Math.round(t * SR) + o * 3, n * 3)
        for (let i = 0; i < n; i++) x[o + i] = (l[i * 3] + l[i * 3 + 1] + l[i * 3 + 2] + r[i * 3] + r[i * 3 + 1] + r[i * 3 + 2]) / 6
      }
      const f = new FormData()
      f.append('file', wav16(x), 'ton.wav')
      f.append('model', 'whisper-large-v3-turbo')
      f.append('response_format', 'verbose_json')
      f.append('timestamp_granularities[]', 'word')
      f.append('temperature', '0')
      busy('Schreibt mit')
      const j = await call('/audio/transcriptions', { method: 'POST', body: f, signal: ai.abort?.signal })
      for (const w of j.words ?? []) if (Number.isFinite(w.start) && Number.isFinite(w.end)) ws.push({ word: String(w.word), start: w.start + t, end: Math.max(w.end, w.start + 0.05) + t })
    }
    const cues = groupWords(ws, Math.max(1, Math.min(10, words)))
    if (!cues.length) throw new AiError('Ich habe keine Sprache erkannt.')
    addCues(cues, style)
    return cues.length
  } finally { busy(was) }
}
