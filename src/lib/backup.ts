// Library backup: one .zip holding the original book files plus reading
// progress and highlights. Phone browsers can clear site data, so this is
// how you keep your archive safe, or move it to another phone.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import * as store from './db'
import { importBook } from './importer'

interface Manifest {
  app: 'paperback'
  version: 1
  exportedAt: string
  books: { id: string; file: string; addedAt: number; lastOpened: number }[]
  progress: Awaited<ReturnType<typeof store.allProgress>>
  highlights: Awaited<ReturnType<typeof store.allHighlights>>
}

export async function exportLibrary(): Promise<{ blob: Blob; count: number }> {
  const books = await store.listBooks()
  const entries: Record<string, Uint8Array> = {}
  const manifest: Manifest = {
    app: 'paperback', version: 1, exportedAt: new Date().toISOString(), books: [],
    progress: await store.allProgress(), highlights: await store.allHighlights(),
  }
  for (const b of books) {
    const f = await store.getFile(b.id)
    if (!f) continue
    const file = `books/${b.id}-${f.name.replace(/[\\/:*?"<>|]/g, '_')}`
    entries[file] = new Uint8Array(await f.blob.arrayBuffer())
    manifest.books.push({ id: b.id, file, addedAt: b.addedAt, lastOpened: b.lastOpened })
  }
  entries['library.json'] = strToU8(JSON.stringify(manifest, null, 1))
  // Level 0: EPUBs are already compressed, so don't waste time recompressing.
  const zip = zipSync(entries, { level: 0 })
  return { blob: new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), count: manifest.books.length }
}

export async function restoreLibrary(bytes: Uint8Array, onProgress?: (msg: string) => void): Promise<number> {
  const files = unzipSync(bytes)
  if (!files['library.json']) throw new Error('This isn’t a library backup (library.json is missing).')
  const manifest = JSON.parse(strFromU8(files['library.json'])) as Manifest
  const existing = new Set((await store.listBooks()).map((b) => b.id))
  let added = 0
  for (const entry of manifest.books) {
    const data = files[entry.file]
    if (!data || existing.has(entry.id)) continue
    const name = entry.file.replace(/^books\/[0-9a-f]+-/, '')
    onProgress?.(`Restoring “${name}”…`)
    const result = await importBook(name, data as Uint8Array<ArrayBuffer>)
    result.meta.addedAt = entry.addedAt
    result.meta.lastOpened = entry.lastOpened
    await store.saveBook(result, { name, blob: new Blob([data as Uint8Array<ArrayBuffer>]) })
    added++
  }
  for (const p of manifest.progress ?? []) {
    const current = await store.getProgress(p.bookId)
    if (!current || current.updatedAt < p.updatedAt) await store.putProgress(p)
  }
  for (const h of manifest.highlights ?? []) await store.putHighlight(h)
  return added
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
