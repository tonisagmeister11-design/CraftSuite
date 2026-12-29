import { render } from 'preact'
import './style.css'
import { loadFonts } from './fonts'
import { App } from './ui/app'

render(<App />, document.getElementById('app')!)
const fonts = loadFonts()
if ('serviceWorker' in navigator && import.meta.env.PROD && import.meta.env.MODE !== 'single') addEventListener('load', async () => {
  try {
    await navigator.serviceWorker.register('./sw.js')
    const [reg] = await Promise.all([navigator.serviceWorker.ready, fonts])
    // The first visit loads everything before the worker exists: tell it what belongs to the app.
    reg.active?.postMessage([location.href.split(/[?#]/)[0], ...performance.getEntriesByType('resource').map(e => e.name)])
  } catch { /* the app works without it, just not offline */ }
})
if (import.meta.env.DEV) void Promise.all([import('./core/store'), import('./core/player'), import('./core/media'), import('./core/audio'), import('./core/session'), import('./core/actions'), import('./core/commands'), import('./core/ai'), import('./core/exporter'), import('./core/model'), import('./ui/timeline')]).then(m => { (window as any).rc = Object.assign({}, ...m); (window as any).rcAudio = m[3] })
