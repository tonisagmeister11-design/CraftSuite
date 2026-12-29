import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { store } from '../core/store'
import { Icon } from './icons'

const fmt = (v: number, step: number) => { const d = step >= 1 ? 0 : step >= 0.1 ? 1 : 2; return v.toFixed(d).replace('.', ',').replace(/^-0(,0+)?$/, '0') }
/** Slider that also takes typed numbers; double click resets. One drag is one undo step. */
export function Slider(o: { label: string; v: number; min: number; max: number; step?: number; def?: number; unit?: number; suffix?: string; onChange: (v: number) => void; kf?: 0 | 1 | 2; onKf?: () => void; onLabel?: () => void; active?: boolean; show?: [(v: number) => string, (n: number) => number] }) {
  const u = o.unit ?? 1, step = o.step ?? (o.max - o.min) / 200, ref = useRef<HTMLDivElement>(null), [ed, setEd] = useState<string | null>(null)
  const k = Math.min(1, Math.max(0, (o.v - o.min) / (o.max - o.min))), zero = Math.min(1, Math.max(0, ((o.def ?? o.min) - o.min) / (o.max - o.min)))
  const put = (v: number) => o.onChange(Math.min(o.max, Math.max(o.min, Math.round(v / step) * step)))
  const down = (e: PointerEvent) => {
    if (e.button) return
    const el = ref.current!, r = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY
    let on = e.pointerType === 'mouse'
    const at = (x: number) => { let v = o.min + ((x - r.left) / r.width) * (o.max - o.min); if (o.def !== undefined && Math.abs(v - o.def) < (o.max - o.min) * 0.015) v = o.def; put(v) }
    if (on) { store.beginDrag(); at(e.clientX) }
    const move = (e: PointerEvent) => {
      if (!on) {
        // Touch: vertical movement scrolls the panel, horizontal movement drags.
        if (Math.abs(e.clientY - y0) > 8 && Math.abs(e.clientY - y0) > Math.abs(e.clientX - x0)) return end()
        if (Math.abs(e.clientX - x0) < 4) return
        on = true
        store.beginDrag()
      }
      at(e.clientX)
    }
    const end = (e?: Event) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', end)
      if (on) store.endDrag()
      void e
    }
    const up = (e: PointerEvent) => { if (!on) { store.beginDrag(); on = true; at(e.clientX) } end() }
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', end)
  }
  const key = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0
    if (!d) return
    e.preventDefault(); e.stopPropagation()
    put(o.v + d * step * (e.shiftKey ? 10 : 1))
  }
  return <div class={'sl' + (o.active ? ' on' : '')}>
    <div class="sl-h">
      {o.onLabel ? <button class="sl-l" onClick={o.onLabel}>{o.label}</button> : <span class="sl-l">{o.label}</span>}
      {ed === null ? <button class="sl-v" onClick={() => setEd(o.show ? o.show[0](o.v) : fmt(o.v * u, step * u))} aria-label={`${o.label} eintippen`}>{o.show ? o.show[0](o.v) : fmt(o.v * u, step * u)}{o.suffix}</button>
        : <input class="sl-i" value={ed} inputMode="decimal" ref={e => e?.focus()} onFocus={e => e.currentTarget.select()} onInput={e => setEd(e.currentTarget.value)} onBlur={() => { const n = parseFloat(ed.replace(',', '.')); if (Number.isFinite(n)) put(o.show ? o.show[1](n) : n / u); setEd(null) }} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setEd(null) }} />}
      {o.onKf && <button class={'kf k' + o.kf} onClick={o.onKf} title={o.kf === 2 ? 'Keyframe entfernen' : 'Keyframe setzen'} aria-label={o.kf === 2 ? 'Keyframe entfernen' : 'Keyframe setzen'}><Icon n="key" s={13} /></button>}
    </div>
    <div class="sl-t" ref={ref} onPointerDown={down} onDblClick={() => o.def !== undefined && put(o.def)} onKeyDown={key} tabIndex={0} role="slider" aria-label={o.label} aria-valuemin={o.min * u} aria-valuemax={o.max * u} aria-valuenow={Math.round(o.v * u * 100) / 100} aria-valuetext={(o.show ? o.show[0](o.v) : fmt(o.v * u, step * u)) + (o.suffix ?? '')}>
      <i style={{ left: `${Math.min(k, zero) * 100}%`, width: `${Math.abs(k - zero) * 100}%` }} /><b style={{ left: `${k * 100}%` }} />
    </div>
  </div>
}
export const Toggle = ({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) =>
  <button class={'tg' + (on ? ' on' : '')} role="switch" aria-checked={on} onClick={() => onChange(!on)}><span>{label}</span><i /></button>
export function Seg<T extends string>({ items, v, onChange }: { items: [T, string][]; v: T; onChange: (v: T) => void }) {
  return <div class="seg" role="tablist">{items.map(([k, n]) => <button key={k} role="tab" aria-selected={k === v} class={k === v ? 'on' : ''} onClick={() => onChange(k)}>{n}</button>)}</div>
}
export function Chips({ items, v, onChange }: { items: [string, string][]; v: string; onChange: (v: string) => void }) {
  return <div class="chips">{items.map(([k, n]) => <button key={k} class={k === v ? 'on' : ''} onClick={() => onChange(k)}>{n}</button>)}</div>
}
const SW = ['#ffffff', '#141213', '#ff4a1c', '#ffc83d', '#d8ff3d', '#35c46a', '#22d8ff', '#4c7dff', '#8b5cff', '#ff5fa2', '#d0021b', '#efe6d2']
export function Color({ label, v, onChange, clear }: { label: string; v: string; onChange: (v: string) => void; clear?: boolean }) {
  const [open, set] = useState(false), hex = /^#[0-9a-f]{6}/i.test(v) ? v.slice(0, 7) : '#000000'
  return <div class="col">
    <button class="col-h" onClick={() => set(!open)} aria-expanded={open}><span>{label}</span><i class={v && !/^#.{6}00$/.test(v) ? '' : 'none'} style={{ background: v || undefined }} /></button>
    {open && <div class="col-b">
      {clear && <button class="sw none" onClick={() => onChange('')} aria-label="Keine" />}
      {SW.map(c => <button key={c} class={'sw' + (c === v ? ' on' : '')} style={{ background: c }} onClick={() => onChange(c)} aria-label={c} />)}
      <label class="sw pick" aria-label="Eigene Farbe"><Icon n="plus" s={14} /><input type="color" value={hex} onInput={e => onChange(e.currentTarget.value)} /></label>
    </div>}
  </div>
}
export function Group({ title, children, open = true }: { title: string; children: ComponentChildren; open?: boolean }) {
  const [o, set] = useState(open)
  return <section class="grp"><button class="grp-h" onClick={() => set(!o)} aria-expanded={o}><span>{title}</span><i class={o ? 'o' : ''} /></button>{o && <div class="grp-b">{children}</div>}</section>
}
export function Modal({ title, children, onClose, wide }: { title: string; children: ComponentChildren; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    addEventListener('keydown', k, true)
    return () => { removeEventListener('keydown', k, true); was?.focus?.() }
  }, [])
  return <div class="veil" onPointerDown={e => e.target === e.currentTarget && onClose()}><div class={'modal' + (wide ? ' wide' : '')} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
    <header><h2>{title}</h2><button class="ib" onClick={onClose} aria-label="Schließen"><Icon n="x" /></button></header>{children}</div></div>
}
export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise(ok => {
    const i = document.createElement('input')
    i.type = 'file'; i.accept = accept; i.multiple = multiple; i.style.display = 'none'
    document.body.append(i)
    i.onchange = () => { ok([...(i.files ?? [])]); i.remove() }
    i.oncancel = () => { ok([]); i.remove() }
    i.click()
  })
}
export const time = (t: number, f = false) => { t = Math.max(0, t); const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}` + (f ? `,${Math.floor((t % 1) * 10)}` : '') }
