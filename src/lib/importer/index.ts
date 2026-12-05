// Entry point for adding a book: picks the right parser for the file type.
import { marked } from 'marked'
import type { BookMeta, ImportResult } from '../types'
import { baseName, directionFor, finalizeChapter, hashBytes, sanitize, splitIntoChapters } from './common'
import { parseEpub } from './epub'

export const ACCEPT = '.epub,.zip,.txt,.md,.markdown,.html,.htm,.xhtml,application/epub+zip,text/plain,text/markdown,text/html'

export async function importBook(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<ImportResult> {
  const id = await hashBytes(bytes)
  const ext = name.split('.').pop()!.toLowerCase()
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b // "PK"
  if (ext === 'epub' || isZip) return parseEpub(bytes, name, id)
  if (ext === 'pdf') throw new Error('PDFs aren’t supported yet: their pages can’t reflow to fit a phone. Try an EPUB of the same book.')

  const text = decodeText(bytes)
  let html: string
  let title = baseName(name)
  let format: BookMeta['format']
  if (ext === 'md' || ext === 'markdown') {
    html = await marked.parse(text)
    format = 'md'
  } else if (ext === 'html' || ext === 'htm' || ext === 'xhtml' || /^\s*<(!doctype|html)/i.test(text)) {
    const doc = new DOMParser().parseFromString(text, 'text/html')
    title = doc.title.trim() || title
    html = doc.body.innerHTML
    format = 'html'
  } else {
    html = textToHtml(text)
    format = 'txt'
  }
  return buildSimpleBook(id, name, title, sanitize(html), format)
}

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Plain text: blank lines separate paragraphs; short "Chapter …" lines become headings. */
function textToHtml(text: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const normalized = text.replace(/\r\n?/g, '\n')
  const hasBlankLines = /\n\s*\n/.test(normalized)
  const paras = (hasBlankLines ? normalized.split(/\n\s*\n/) : normalized.split('\n'))
    .map((p) => p.trim())
    .filter(Boolean)
  const heading = /^(chapter|part|book|prologue|epilogue|introduction|preface|act)\b[^\n]{0,60}$|^[IVXLC]+\.?$/i
  return paras
    .map((p) => (heading.test(p) ? `<h2>${esc(p)}</h2>` : `<p>${esc(p).replace(/\n/g, '<br>')}</p>`))
    .join('\n')
}

function buildSimpleBook(id: string, fileName: string, title: string, html: string, format: BookMeta['format']): ImportResult {
  const parts = splitIntoChapters(html, title)
  const chapters = parts.map((p) => ({ ...finalizeChapter(p.html, p.title), title: p.title, sections: [] }))
  const language = navigator.language?.split('-')[0] || 'en'
  const meta: BookMeta = {
    id, title, author: '', description: '', language, dir: directionFor(language), cover: null,
    chapterCount: chapters.length, words: chapters.reduce((s, c) => s + c.words, 0),
    format, fileName, addedAt: Date.now(), lastOpened: 0,
  }
  return { meta, content: { id, chapters, links: {} }, assets: new Map() }
}
