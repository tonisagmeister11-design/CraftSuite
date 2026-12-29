import type { Project } from './model'

let dbp: Promise<IDBDatabase> | null = null
const open = () =>
  (dbp ??= new Promise((ok, no) => {
    const r = indexedDB.open('reelcraft', 1)
    r.onupgradeneeded = () => {
      const d = r.result
      for (const s of ['projects', 'media', 'analysis', 'kv']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s)
    }
    r.onsuccess = () => {
      r.result.onversionchange = () => r.result.close()
      ok(r.result)
    }
    r.onerror = () => no(r.error)
    r.onblocked = () => no(new Error('Speicher blockiert'))
  }))
type S = 'projects' | 'media' | 'analysis' | 'kv'
async function run<T>(s: S, mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open()
  return new Promise((ok, no) => {
    const tx = d.transaction(s, mode)
    const r = f(tx.objectStore(s))
    tx.oncomplete = () => ok(r.result)
    tx.onerror = tx.onabort = () => no(tx.error ?? r.error)
  })
}
export const db = {
  get: <T>(s: S, k: string) => run<T | undefined>(s, 'readonly', o => o.get(k)),
  put: (s: S, k: string, v: unknown) => run(s, 'readwrite', o => o.put(v, k)),
  del: (s: S, k: string) => run(s, 'readwrite', o => o.delete(k)),
  all: <T>(s: S) => run<T[]>(s, 'readonly', o => o.getAll()),
}
export interface SavedProject { project: Project; thumb: string }
export const listProjects = async () => (await db.all<SavedProject>('projects')).sort((a, b) => b.project.updated - a.project.updated)
export async function deleteProject(id: string) {
  const all = await db.all<SavedProject>('projects')
  const mine = all.find(x => x.project.id === id)
  await db.del('projects', id)
  if (!mine) return
  const used = new Set(all.filter(x => x.project.id !== id).flatMap(x => x.project.media.map(m => m.id)))
  for (const m of mine.project.media) if (!used.has(m.id)) {
    await db.del('media', m.id)
    await db.del('analysis', m.id)
  }
}
