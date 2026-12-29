import { useEffect, useRef, useState } from 'preact/hooks'
import { bitrate, canExport, Cancelled, exportProject, outSize, supportsHevc, type ExportOpts, type Progress, type Result } from '../core/exporter'
import { duration } from '../core/model'
import { player } from '../core/player'
import { download, packProject } from '../core/session'
import { store } from '../core/store'
import { Modal, Seg, time } from './controls'
import { Icon } from './icons'

const mb = (b: number) => b > 1e9 ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB' : Math.max(0.1, b / 1e6).toFixed(b > 2e7 ? 0 : 1).replace('.', ',') + ' MB'
const last: ExportOpts = { short: 1080, fps: 0, quality: 1, format: 'mp4' }
export function ExportDialog() {
  const p = store.project, [o, setO] = useState<ExportOpts>({ ...last, fps: last.fps || p.fps }), [hevc, setHevc] = useState(false)
  const [run, setRun] = useState<Progress | null>(null), [res, setRes] = useState<Result & { url: string } | null>(null), [err, setErr] = useState('')
  const cv = useRef<HTMLCanvasElement>(null), ab = useRef<AbortController | null>(null), t0 = useRef(0)
  const set = (x: Partial<ExportOpts>) => { const n = { ...o, ...x }; setO(n); Object.assign(last, n) }
  useEffect(() => { player.pause(); void supportsHevc().then(setHevc); return () => { ab.current?.abort(); player.paused = false; player.dirty = true } }, [])
  useEffect(() => () => { if (res) URL.revokeObjectURL(res.url) }, [res])
  const [w, h] = outSize(p, o.short), video = o.format !== 'wav' && o.format !== 'png'
  const size = o.format === 'wav' ? duration(p) * 192000 : ((bitrate(w, h, o.fps, o.quality, o.format === 'hevc' ? 'hevc' : 'avc') + 192000) / 8) * duration(p)
  const go = async () => {
    setErr(''); setRes(null)
    // Large files are written straight to disk where the browser allows it.
    let file: FileSystemWritableFileStream | undefined
    const picker = (window as any).showSaveFilePicker as undefined | ((o: object) => Promise<FileSystemFileHandle>)
    if (video && size > 5e8 && picker) try { const e = o.format === 'webm' ? 'webm' : 'mp4'; file = await (await picker({ suggestedName: `${p.name}.${e}`, types: [{ accept: { ['video/' + e]: ['.' + e] } }] })).createWritable() } catch (e) { if ((e as Error).name === 'AbortError') return }
    ab.current = new AbortController(); t0.current = performance.now()
    player.paused = true
    setRun({ done: 0, total: 1, stage: 'Vorbereiten', fps: 0 })
    let lock: any
    try { lock = await (navigator as any).wakeLock?.request('screen') } catch { /* optional */ }
    try {
      const c = document.createElement('canvas')
      const show = (q: Progress) => { setRun(q); const v = cv.current; if (v && c.width > 1 && video) { v.height = 260; v.width = Math.round((260 * c.width) / c.height); v.getContext('2d')!.drawImage(c, 0, 0, v.width, v.height) } }
      const r = await exportProject(p, { ...o, time: store.time }, c, show, ab.current.signal, file)
      if (!file && r.blob.size) download(r.blob, r.name)
      setRes({ ...r, url: r.blob.size ? URL.createObjectURL(r.blob) : '' })
    } catch (e) { await file?.abort?.().catch(() => {}); if (!(e instanceof Cancelled)) { console.error(e); setErr((e as Error).message || 'Export fehlgeschlagen') } }
    lock?.release?.()
    player.paused = false; player.dirty = true
    setRun(null)
  }
  const close = () => { if (run && !confirm('Export abbrechen?')) return; ab.current?.abort(); store.set({ dialog: '' }) }
  const pct = run ? Math.min(100, (run.done / run.total) * 100) : 0, left = run && run.fps > 0 ? (run.total - run.done) / run.fps : 0
  const share = res && (navigator as any).canShare?.({ files: [new File([res.blob], res.name, { type: res.blob.type })] })
  return <Modal title={res ? 'Fertig' : run ? 'Video wird gerendert' : 'Exportieren'} onClose={close}>
    {run ? <div class="ex-run"><canvas ref={cv} /><div class="bar"><i style={{ width: pct + '%' }} /></div><p><b>{Math.floor(pct)} %</b> {run.stage}{left > 1 ? `, noch etwa ${time(left)}` : ''}{run.fps > 0 ? `, ${run.fps.toFixed(0)} Bilder/s` : ''}</p><p class="hint">Lass die App offen, solange gerendert wird.</p><button class="btn wide" onClick={() => ab.current?.abort()}>Abbrechen</button></div>
      : res ? <div class="ex-run">{res.url && res.blob.type.startsWith('video') && <video src={res.url} controls playsInline />}{res.url && res.blob.type.startsWith('image') && <img src={res.url} alt="Exportiertes Bild" />}{res.url && res.blob.type.startsWith('audio') && <audio src={res.url} controls />}<p>{res.name}{res.blob.size ? `, ${mb(res.blob.size)}` : ''}. In {time((performance.now() - t0.current) / 1000)} gerendert.</p>
        <div class="row2">{share && <button class="btn pri" onClick={() => navigator.share({ files: [new File([res.blob], res.name, { type: res.blob.type })] }).catch(() => {})}>Teilen oder in Fotos sichern</button>}{res.url && <button class={'btn' + (share ? '' : ' pri')} onClick={() => download(res.blob, res.name)}>Nochmal laden</button>}</div><button class="lnk" onClick={() => setRes(null)}>Andere Einstellungen</button></div>
        : <div class="ex">
          {!canExport && <p class="err">Dein Browser kann keine Videos schreiben. Nimm Chrome, Edge oder Safari ab Version 16.4.</p>}
          <span class="lab">Dateityp</span><Seg items={[['mp4', 'MP4'], ...(hevc ? [['hevc', 'HEVC'] as [ExportOpts['format'], string]] : []), ['webm', 'WebM'], ['wav', 'Nur Ton'], ['png', 'Bild']]} v={o.format} onChange={v => set({ format: v })} />
          {o.format !== 'wav' && <><span class="lab">Auflösung</span><Seg items={[['720', '720p'], ['1080', '1080p'], ['1440', '1440p'], ['2160', '4K']]} v={String(o.short)} onChange={v => set({ short: +v })} /></>}
          {video && <><span class="lab">Bilder pro Sekunde</span><Seg items={[['24', '24'], ['25', '25'], ['30', '30'], ['50', '50'], ['60', '60']]} v={String(o.fps)} onChange={v => set({ fps: +v })} />
            <span class="lab">Qualität</span><Seg items={[['0', 'Klein'], ['1', 'Gut'], ['2', 'Beste']]} v={String(o.quality)} onChange={v => set({ quality: +v })} /></>}
          <p class="ex-sum">{o.format === 'png' ? `Das Bild bei ${time(store.time, true)}, ${w} × ${h}` : o.format === 'wav' ? `${time(duration(p))} Ton, ${mb(size)}` : `${w} × ${h}, ${time(duration(p))}, etwa ${mb(size)}`}</p>
          {err && <p class="err" role="alert">{err}</p>}
          <button class="btn pri xl" onClick={go}>{o.format === 'png' ? 'Bild speichern' : o.format === 'wav' ? 'Ton speichern' : 'Video rendern'}</button>
          <button class="lnk" onClick={async () => { store.set({ busy: 'Projekt wird gepackt' }); try { download(await packProject(p), `${p.name}.reelcraft`) } catch { store.toast('Projektdatei konnte nicht erstellt werden', 'err') } store.set({ busy: '' }) }}><Icon n="folder" s={16} /> Projektdatei sichern, um auf einem anderen Gerät weiterzumachen</button>
        </div>}
  </Modal>
}
