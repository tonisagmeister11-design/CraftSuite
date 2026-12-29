import { render } from 'preact'
import './style.css'
import { loadFonts } from './fonts'
import { App } from './ui/app'

render(<App />, document.getElementById('app')!)
void loadFonts()
if ('serviceWorker' in navigator && import.meta.env.PROD && import.meta.env.MODE !== 'single' && location.protocol === 'https:') addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}) })
if (import.meta.env.DEV) void Promise.all([import('./core/store'), import('./core/player'), import('./core/media'), import('./core/audio'), import('./core/session'), import('./core/actions'), import('./core/commands'), import('./core/ai'), import('./core/exporter'), import('./core/model'), import('./ui/timeline')]).then(m => { (window as any).rc = Object.assign({}, ...m); (window as any).rcAudio = m[3] })
