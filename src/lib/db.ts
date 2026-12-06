// Everything lives in the browser's IndexedDB, on the phone itself.
// No server is involved: the app is static files, the library is local.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { BookContent, BookMeta, Highlight, ImportResult, Progress } from './types'

interface ReaderDB extends DBSchema {
  books: { key: string; value: BookMeta }
  content: { key: string; value: BookContent }
  /** Key: `${bookId}/${path}` */
  assets: { key: string; value: Blob }
  /** The original file, kept so the library can be backed up and restored. */
  files: { key: string; value: { name: string; blob: Blob } }
  progress: { key: string; value: Progress }
  highlights: { key: string; value: Highlight; indexes: { bookId: string } }
}

let dbPromise: Promise<IDBPDatabase<ReaderDB>> | null = null

export function db() {
  return (dbPromise ??= openDB<ReaderDB>('paperback', 1, {
    upgrade(d) {
      d.createObjectStore('books', { keyPath: 'id' })
      d.createObjectStore('content', { keyPath: 'id' })
      d.createObjectStore('assets')
      d.createObjectStore('files')
      d.createObjectStore('progress', { keyPath: 'bookId' })
      d.createObjectStore('highlights', { keyPath: 'id' }).createIndex('bookId', 'bookId')
    },
  }))
}

const assetRange = (bookId: string) => IDBKeyRange.bound(`${bookId}/`, `${bookId}/￿`)

export async function listBooks(): Promise<BookMeta[]> {
  const books = await (await db()).getAll('books')
  return books.sort((a, b) => Math.max(b.lastOpened, b.addedAt) - Math.max(a.lastOpened, a.addedAt))
}

export const getBook = async (id: string) => (await db()).get('books', id)
export const getContent = async (id: string) => (await db()).get('content', id)
export const getFile = async (id: string) => (await db()).get('files', id)

export async function getAsset(bookId: string, path: string) {
  return (await db()).get('assets', `${bookId}/${path}`)
}

/** All of a book's images, as a path -> Blob map. */
export async function getAssets(bookId: string): Promise<Map<string, Blob>> {
  const d = await db()
  const range = assetRange(bookId)
  const [keys, blobs] = await Promise.all([d.getAllKeys('assets', range), d.getAll('assets', range)])
  return new Map(keys.map((k, i) => [k.slice(bookId.length + 1), blobs[i]]))
}

export async function saveBook(result: ImportResult, file: { name: string; blob: Blob }) {
  const d = await db()
  const tx = d.transaction(['books', 'content', 'assets', 'files'], 'readwrite')
  const id = result.meta.id
  await Promise.all([
    tx.objectStore('books').put(result.meta),
    tx.objectStore('content').put(result.content),
    tx.objectStore('files').put(file, id),
    ...[...result.assets].map(([path, blob]) => tx.objectStore('assets').put(blob, `${id}/${path}`)),
    tx.done,
  ])
}

export async function putBook(meta: BookMeta) {
  await (await db()).put('books', meta)
}

export async function touchBook(id: string) {
  const d = await db()
  const book = await d.get('books', id)
  if (book) await d.put('books', { ...book, lastOpened: Date.now() })
}

export async function deleteBook(id: string) {
  const d = await db()
  const tx = d.transaction(['books', 'content', 'assets', 'files', 'progress', 'highlights'], 'readwrite')
  const hl = tx.objectStore('highlights')
  const hlKeys = await hl.index('bookId').getAllKeys(id)
  await Promise.all([
    tx.objectStore('books').delete(id),
    tx.objectStore('content').delete(id),
    tx.objectStore('assets').delete(assetRange(id)),
    tx.objectStore('files').delete(id),
    tx.objectStore('progress').delete(id),
    ...hlKeys.map((k) => hl.delete(k)),
    tx.done,
  ])
}

export const getProgress = async (id: string) => (await db()).get('progress', id)
export const allProgress = async () => (await db()).getAll('progress')
export const putProgress = async (p: Progress) => (await db()).put('progress', p)

export const getHighlights = async (bookId: string) =>
  (await (await db()).getAllFromIndex('highlights', 'bookId', bookId)).sort((a, b) => a.createdAt - b.createdAt)
export const allHighlights = async () => (await db()).getAll('highlights')
export const putHighlight = async (h: Highlight) => (await db()).put('highlights', h)
export const deleteHighlight = async (id: string) => (await db()).delete('highlights', id)

/** Ask the browser not to evict our data when the phone is low on space. */
export async function requestPersistence(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
