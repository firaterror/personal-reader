// Helpers shared by every importer: cleaning HTML, numbering blocks,
// counting words and splitting long documents into chapters.
import DOMPurify from 'dompurify'
import type { Chapter } from '../types'

/** Elements that form their own block of text. */
const BLOCK = new Set([
  'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'PRE', 'DT', 'DD', 'FIGCAPTION',
  'TD', 'TH', 'DIV', 'SECTION', 'ARTICLE', 'ASIDE', 'FIGURE', 'HEADER', 'FOOTER', 'TABLE', 'UL',
  'OL', 'DL', 'NAV', 'MAIN', 'TR', 'TBODY', 'THEAD', 'TFOOT', 'HR', 'CENTER', 'ADDRESS',
])
const BLOCK_SELECTOR = [...BLOCK].join(',')
const HEADING = /^H[1-4]$/

/** Strip scripts, styles and anything interactive; keep the text and its structure. */
export function sanitize(html: string): string {
  return DOMPurify.sanitize(html, {
    FORBID_TAGS: ['style', 'link', 'meta', 'title', 'head', 'form', 'input', 'button', 'textarea', 'select',
      'iframe', 'object', 'embed', 'video', 'audio', 'source', 'track', 'script', 'noscript', 'canvas'],
    FORBID_ATTR: ['style', 'class', 'align', 'bgcolor', 'color', 'face', 'size', 'border'],
    ALLOW_DATA_ATTR: true,
    ADD_ATTR: ['target'],
  })
}

export function countWords(text: string): number {
  const words = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0
  // Chinese, Japanese and Korean don't separate words with spaces; count characters instead.
  const cjk = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length ?? 0
  return words + Math.round(cjk / 2)
}

/**
 * Give every readable block a `data-b` id, wrap stray text in <p> so it can be
 * read aloud and bookmarked, and work out the chapter's title and length.
 */
export function finalizeChapter(html: string, fallbackTitle: string): Omit<Chapter, 'sections'> {
  const doc = document.implementation.createHTMLDocument('')
  const root = doc.createElement('div')
  root.innerHTML = html
  const blocks: Element[] = []
  collectBlocks(root, blocks, doc)
  let n = 0
  for (const el of blocks) {
    if (el.textContent!.trim() || el.querySelector('img')) el.setAttribute('data-b', `b${n++}`)
  }
  const first = root.querySelector('[data-b]')
  const heading = !!first && HEADING.test(first.tagName) && !!first.textContent!.trim()
  const title = heading ? clean(first!.textContent!) : fallbackTitle
  return { title, html: root.innerHTML, words: countWords(root.textContent ?? ''), heading }
}

/** Post-order walk. Returns true when `el` is, or contains, a block. */
function collectBlocks(el: Element, out: Element[], doc: Document, isRoot = true): boolean {
  let childHasBlock = false
  for (const child of Array.from(el.children)) {
    if (collectBlocks(child, out, doc, false)) childHasBlock = true
  }
  const isBlock = BLOCK.has(el.tagName)
  if (childHasBlock) wrapLooseText(el, doc, out)
  else if (isBlock && !isRoot) out.push(el)
  return isBlock || childHasBlock
}

/** Inside a container of blocks, wrap runs of bare text/inline elements in <p>. */
function wrapLooseText(el: Element, doc: Document, out: Element[]) {
  let run: Node[] = []
  const flush = (before: Node | null) => {
    if (run.some((n) => n.textContent!.trim() || (n as Element).tagName === 'IMG')) {
      const p = doc.createElement('p')
      el.insertBefore(p, before)
      for (const n of run) p.appendChild(n)
      // Keep `out` in document order: insert before the first block that follows the new <p>.
      const idx = out.findIndex((b) => p.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
      if (idx >= 0) out.splice(idx, 0, p)
      else out.push(p)
    }
    run = []
  }
  for (const node of Array.from(el.childNodes)) {
    const isBlockEl = node.nodeType === 1 && (BLOCK.has((node as Element).tagName) || (node as Element).querySelector(BLOCK_SELECTOR))
    if (isBlockEl) flush(node)
    else if (node.nodeType === 1 || node.nodeType === 3) run.push(node)
  }
  flush(null)
}

export const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Split one long HTML document into chapters at its main headings. */
export function splitIntoChapters(html: string, fallbackTitle: string): { title: string; html: string }[] {
  const doc = document.implementation.createHTMLDocument('')
  let root: Element = doc.createElement('div')
  root.innerHTML = html
  // Descend through single wrapper elements (<div><div>…</div></div>).
  while (root.children.length === 1 && root.childNodes.length <= 3 && !HEADING.test(root.children[0].tagName)) {
    root = root.children[0]
  }
  const level = ['H1', 'H2', 'H3'].find((h) => root.querySelectorAll(`:scope > ${h}`).length >= 2)
  const parts: { title: string; nodes: Node[] }[] = []
  let current: { title: string; nodes: Node[] } = { title: fallbackTitle, nodes: [] }
  let words = 0
  for (const node of Array.from(root.childNodes)) {
    const startsChapter = level
      ? (node as Element).tagName === level
      : words > 4000 && node.nodeType === 1 // no headings: cut into ~4000-word parts
    if (startsChapter && current.nodes.some((n) => n.textContent!.trim())) {
      parts.push(current)
      current = { title: `Part ${parts.length + 1}`, nodes: [] }
      words = 0
    }
    if (level && (node as Element).tagName === level) current.title = clean(node.textContent!) || current.title
    current.nodes.push(node)
    if (!level) words += countWords(node.textContent ?? '')
  }
  parts.push(current)
  if (!level && parts.length > 1 && parts[0].title === fallbackTitle) parts[0].title = 'Part 1'
  return parts.map((p) => {
    const box = doc.createElement('div')
    p.nodes.forEach((n) => box.appendChild(n))
    return { title: p.title, html: box.innerHTML }
  })
}

/** A stable id for a book: a hash of the file, so re-adding the same file is a no-op. */
export async function hashBytes(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    return [...digest.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')
  }
  // crypto.subtle only exists on https:// pages. Fall back to FNV-1a for plain http.
  let h1 = 0x811c9dc5, h2 = 0x01000193
  for (let i = 0; i < bytes.length; i++) {
    h1 = Math.imul(h1 ^ bytes[i], 16777619)
    h2 = Math.imul(h2 ^ bytes[i], 2246822519)
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')
}

export function directionFor(language: string): 'ltr' | 'rtl' {
  return /^(ar|fa|he|iw|ur|yi|ps|sd|ug|dv|ckb)\b/i.test(language) ? 'rtl' : 'ltr'
}

export function baseName(fileName: string) {
  return fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || 'Untitled'
}
