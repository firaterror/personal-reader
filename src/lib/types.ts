// The shapes of everything we store. A book is converted once, at import time,
// into plain chapters of clean HTML where every readable block (paragraph,
// heading, list item…) carries a `data-b` id. Those ids are what reading
// position, highlights, search results and read-aloud all point at.

export interface Section {
  title: string
  /** Element id inside the chapter HTML to jump to. */
  anchor: string
}

export interface Chapter {
  title: string
  html: string
  words: number
  /** True when the chapter HTML already starts with its own heading. */
  heading: boolean
  /** Sub-entries from the book's table of contents. */
  sections: Section[]
}

export interface BookMeta {
  id: string
  title: string
  author: string
  description: string
  language: string
  dir: 'ltr' | 'rtl'
  /** Asset path of the cover image, if the book has one. */
  cover: string | null
  chapterCount: number
  words: number
  format: 'epub' | 'txt' | 'md' | 'html'
  fileName: string
  addedAt: number
  lastOpened: number
  /** Set on the book that ships with the app: the URL it was loaded from. */
  featured?: string
}

export interface BookContent {
  id: string
  chapters: Chapter[]
  /** Internal links: "path/file.xhtml#id" -> [chapter index, element id]. */
  links: Record<string, [number, string]>
}

export interface Progress {
  bookId: string
  chapter: number
  block: string | null
  /** Whole-book progress, 0..1. */
  percent: number
  updatedAt: number
}

export interface Highlight {
  id: string
  bookId: string
  chapter: number
  startBlock: string
  endBlock: string
  /** Character offsets inside the start and end blocks' text. */
  start: number
  end: number
  text: string
  createdAt: number
}

export interface ImportResult {
  meta: BookMeta
  content: BookContent
  /** Images and other files the chapters reference, keyed by path. */
  assets: Map<string, Blob>
}
