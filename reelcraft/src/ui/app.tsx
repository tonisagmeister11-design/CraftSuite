import { useEffect } from 'preact/hooks'
import { store, useStore } from '../core/store'
import { Editor } from './editor'
import { Home } from './home'
import { Icon } from './icons'

export function App() {
  useStore()
  useEffect(() => {
    // Phones and small windows get the touch layout, also in landscape.
    const q = matchMedia('(max-width: 819px), (max-height: 480px)'), f = () => { if (store.ui.mobile !== q.matches) store.set({ mobile: q.matches, sheet: '' }) }
    f(); q.addEventListener('change', f)
    const stop = (e: Event) => e.preventDefault()
    addEventListener('dragover', stop); addEventListener('drop', stop); addEventListener('gesturestart', stop)
    return () => { q.removeEventListener('change', f); removeEventListener('dragover', stop); removeEventListener('drop', stop); removeEventListener('gesturestart', stop) }
  }, [])
  const { toast, busy } = store.ui
  return <>{store.open ? <Editor key={store.project.id} /> : <Home />}
    {busy && <div class="busy" role="status"><i /><span>{busy}</span></div>}
    {toast && <div class={'toast ' + toast.kind} key={toast.id} role="status">{toast.kind === 'ok' && <Icon n="check" s={18} />}<span>{toast.text}</span></div>}</>
}
