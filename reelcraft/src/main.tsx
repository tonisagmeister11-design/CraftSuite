import { render } from 'preact'
import './style.css'
import { loadFonts } from './fonts'
import { App } from './ui/app'

render(<App />, document.getElementById('app')!)
void loadFonts()
if ('serviceWorker' in navigator && import.meta.env.PROD && import.meta.env.MODE !== 'single' && location.protocol === 'https:') addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}) })
