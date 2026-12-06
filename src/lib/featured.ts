// The featured book: one file in the project's featured/ folder ships with the
// app and is put on every visitor's shelf the first time they open it.
// After that it lives in IndexedDB like any other book (progress, highlights).
import * as store from './db'
import { importBook } from './importer'

const found = import.meta.glob(['/featured/*.{epub,txt,md,markdown,html,htm}', '!/featured/README.md'], {
  query: '?url', import: 'default', eager: true,
}) as Record<string, string>
const [source, url] = Object.entries(found)[0] ?? []

/** True when the app ships with a featured book. */
export const hasFeatured = !!url

/**
 * Makes sure the featured book is on this device. Returns true when the shelf
 * changed. The built file name carries a content hash, so replacing the file
 * in featured/ gives a new URL and the new book is picked up automatically.
 */
export async function ensureFeatured(): Promise<boolean> {
  if (!url) return false
  const books = await store.listBooks()
  if (books.some((b) => b.featured === url)) return false

  const res = await fetch(url)
  if (!res.ok) return false
  const bytes = new Uint8Array(await res.arrayBuffer())
  const name = source!.split('/').pop()!
  // Some hosts answer a missing file with the app's HTML page instead of a 404.
  if (/\.epub$/i.test(name) && !(bytes[0] === 0x50 && bytes[1] === 0x4b)) return false

  const result = await importBook(name, bytes)
  // An older featured book stays on the shelf as an ordinary book.
  for (const b of books) if (b.featured) await store.putBook({ ...b, featured: undefined })
  const existing = books.find((b) => b.id === result.meta.id)
  if (existing) await store.putBook({ ...existing, featured: url })
  else await store.saveBook({ ...result, meta: { ...result.meta, featured: url, addedAt: 0 } }, {
    name, blob: new Blob([bytes], { type: res.headers.get('content-type') ?? '' }),
  })
  return true
}
