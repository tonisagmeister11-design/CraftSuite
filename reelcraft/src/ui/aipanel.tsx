import { useEffect, useRef, useState } from 'preact/hooks'
import { ai, ask, connect, disconnect, setModel } from '../core/ai'
import { store, useEmitter, useStore } from '../core/store'
import { Icon } from './icons'

const IDEAS = ['Mach den ausgewählten Clip im Phonk-Stil', 'Schneide alles im Takt der Musik', 'Setz zwischen alle Clips einen Reißschwenk', 'Schreib oben groß „Sommer 26“ und lass es reinploppen', 'Langsam ranzoomen und wärmere Farben', 'Untertitel aus der Sprache erstellen']
export function AiPanel() {
  useEmitter(ai.change); useStore()
  const [key, setKey] = useState(''), [err, setErr] = useState(''), [wait, setWait] = useState(false), [txt, set] = useState(''), [opt, setOpt] = useState(false)
  const log = useRef<HTMLDivElement>(null)
  useEffect(() => { const e = log.current; if (e) e.scrollTop = e.scrollHeight }, [ai.log.length, ai.busy])
  useEffect(() => { if (ai.key && !ai.models.length) connect(ai.key).catch(() => {}) }, [])
  if (!ai.key) return <div class="pan ai-c">
    <h3>Sag, was du willst. Die KI schneidet.</h3>
    <p>Sie kann alles bedienen, was auch du bedienen kannst: Schnitte, Effekte, Texte, Musik, Tempo, Animation. Dafür verbindest du deinen eigenen Groq-Key.</p>
    <ol><li>Auf <a href="https://console.groq.com/keys" target="_blank" rel="noopener noreferrer">console.groq.com/keys</a> anmelden</li><li>„Create API Key“ wählen und den Key kopieren</li><li>Hier einfügen</li></ol>
    <form onSubmit={async e => { e.preventDefault(); if (!key.trim()) return; setWait(true); setErr(''); try { await connect(key); setKey('') } catch (x) { setErr((x as Error).message) } setWait(false) }}>
      <label for="gk">Groq-API-Key</label>
      <input id="gk" type="password" autocomplete="off" spellcheck={false} placeholder="gsk_…" value={key} onInput={e => setKey(e.currentTarget.value)} onKeyDown={e => e.stopPropagation()} />
      {err && <p class="err" role="alert">{err}</p>}
      <button class="btn pri" disabled={wait || !key.trim()}>{wait ? 'Wird geprüft …' : 'Verbinden'}</button>
    </form>
    <p class="hint">Der Key wird nur in diesem Browser gespeichert und nur an Groq geschickt. Nutze ihn nicht auf fremden Geräten.</p>
  </div>
  const go = (t: string) => { set(''); void ask(t) }
  return <div class="ai">
    <div class="ai-top"><span>{ai.model.split('/').pop()}</span><button class="ib" onClick={() => setOpt(!opt)} aria-label="KI-Einstellungen" aria-expanded={opt}><Icon n="settings" s={18} /></button></div>
    {opt && <div class="ai-opt"><label>Modell<select value={ai.model} onChange={e => setModel(e.currentTarget.value)}>{(ai.models.includes(ai.model) ? ai.models : [ai.model, ...ai.models]).map(m => <option key={m}>{m}</option>)}</select></label><p class="hint">Pro Auftrag gehen dein Satz und eine Liste der Clips (Namen, Zeiten, Einstellungen) an Groq, keine Bilder. Nur „Sprache erkennen“ schickt den Ton.</p><button class="btn" onClick={() => { if (confirm('Groq-Key aus diesem Browser löschen?')) disconnect() }}>Key entfernen</button></div>}
    <div class="ai-log" ref={log} aria-live="polite">
      {!ai.log.length && <div class="ai-ideas"><p>Zum Beispiel:</p>{IDEAS.map(i => <button key={i} onClick={() => go(i)}>{i}</button>)}</div>}
      {ai.log.map((m, i) => <div key={i} class={'msg ' + m.who + (m.err ? ' bad' : '')}><p>{m.text}</p>
        {m.done && m.done.length > 0 && <small>{m.done.filter(d => d.ok).length} {m.done.filter(d => d.ok).length === 1 ? 'Schritt' : 'Schritte'} erledigt{m.done.some(d => !d.ok) && <> · nicht geklappt: {[...new Set(m.done.filter(d => !d.ok).map(d => d.info))].slice(0, 3).join('; ')}</>}</small>}
        {m.undo !== undefined && m.undo === store.undoDepth && <button class="lnk" onClick={() => { store.undo(); m.undo = undefined; ai.change.emit() }}><Icon n="undo" s={14} /> Zurücknehmen</button>}</div>)}
      {ai.busy && <div class="msg ai wait"><p>{ai.busy}<i /><i /><i /></p></div>}
    </div>
    <form class="ai-in" onSubmit={e => { e.preventDefault(); if (ai.busy) ai.abort?.abort(); else go(txt) }}>
      <textarea rows={1} value={txt} placeholder={store.sel ? 'Was soll mit diesem Clip passieren?' : 'Was soll ich ändern?'} onInput={e => { set(e.currentTarget.value); e.currentTarget.style.height = 'auto'; e.currentTarget.style.height = Math.min(120, e.currentTarget.scrollHeight) + 'px' }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!ai.busy) go(txt) } }} aria-label="Auftrag an die KI" />
      <button class="send" disabled={!ai.busy && !txt.trim()} aria-label={ai.busy ? 'Abbrechen' : 'Senden'}><Icon n={ai.busy ? 'stop' : 'send'} s={18} /></button>
    </form>
  </div>
}
