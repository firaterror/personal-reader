// EPUB import. An EPUB is a zip of XHTML files plus:
//   META-INF/container.xml -> points at the package (.opf) file
//   package.opf            -> metadata, the list of files (manifest),
//                             the reading order (spine)
//   nav.xhtml / toc.ncx    -> the table of contents
// We turn the spine into chapters, using the table of contents for titles.
import { unzipSync, strFromU8 } from 'fflate'
import type { BookContent, BookMeta, Chapter, ImportResult, Section } from '../types'
import { baseName, clean, directionFor, finalizeChapter, sanitize } from './common'

interface TocEntry { title: string; path: string; frag: string; depth: number }
interface ManifestItem { path: string; type: string; props: string }

const XLINK = 'http://www.w3.org/1999/xlink'
const byTag = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS('*', name))
const childrenByTag = (el: Element, name: string) => Array.from(el.children).filter((c) => c.localName === name)

/** Resolve `href` relative to the file at `base`, both zip paths. */
function resolve(base: string, href: string): { path: string; frag: string } {
  const url = new URL(href, 'https://epub.invalid/' + base.split('/').map(encodeURIComponent).join('/'))
  const dec = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
  return { path: dec(url.pathname.slice(1)), frag: dec(url.hash.slice(1)) }
}

function parseXml(text: string, type: DOMParserSupportedType = 'application/xml'): Document {
  const doc = new DOMParser().parseFromString(text, type)
  if (doc.getElementsByTagName('parsererror').length) return new DOMParser().parseFromString(text, 'text/html')
  return doc
}

const IMAGE_TYPES: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif',
}

export function parseEpub(bytes: Uint8Array, fileName: string, id: string): ImportResult {
  const zip = unzipSync(bytes)
  const lower = new Map(Object.keys(zip).map((k) => [k.toLowerCase(), k]))
  const file = (path: string) => zip[path] ?? zip[lower.get(path.toLowerCase()) ?? '']
  const text = (path: string) => {
    const data = file(path)
    return data ? strFromU8(data) : null
  }

  // 1. container.xml -> package file
  const container = text('META-INF/container.xml')
  if (!container) throw new Error('This doesn’t look like an EPUB (no META-INF/container.xml).')
  const opfPath = byTag(parseXml(container), 'rootfile')[0]?.getAttribute('full-path')
  const opfText = opfPath && text(opfPath)
  if (!opfPath || !opfText) throw new Error('The EPUB’s package file is missing.')
  const opf = parseXml(opfText)

  // 2. metadata
  const meta = (name: string) => clean(byTag(opf, name)[0]?.textContent ?? '')
  const title = meta('title') || baseName(fileName)
  const author = byTag(opf, 'creator').map((c) => clean(c.textContent ?? '')).filter(Boolean).join(', ')
  const description = clean(new DOMParser().parseFromString(meta('description'), 'text/html').body.textContent ?? '')
  const language = meta('language') || 'en'

  // 3. manifest + spine
  const manifest = new Map<string, ManifestItem>()
  for (const item of byTag(opf, 'item')) {
    const href = item.getAttribute('href')
    if (!href) continue
    manifest.set(item.getAttribute('id') ?? href, {
      path: resolve(opfPath, href).path,
      type: item.getAttribute('media-type') ?? '',
      props: item.getAttribute('properties') ?? '',
    })
  }
  const typeOf = (path: string) => {
    for (const m of manifest.values()) if (m.path === path && m.type) return m.type
    return IMAGE_TYPES[path.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream'
  }
  const spineEl = byTag(opf, 'spine')[0]
  const spine = byTag(opf, 'itemref')
    .map((r) => manifest.get(r.getAttribute('idref') ?? ''))
    .filter((m): m is ManifestItem => !!m && /html|xml/.test(m.type || 'html'))
  if (!spine.length) throw new Error('The EPUB has no readable content.')
  const dir = spineEl?.getAttribute('page-progression-direction') === 'rtl' ? 'rtl' : directionFor(language)

  // 4. cover image
  const coverId = byTag(opf, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content')
  const coverItem =
    [...manifest.values()].find((m) => m.props.split(/\s+/).includes('cover-image')) ??
    (coverId ? manifest.get(coverId) : undefined) ??
    [...manifest.entries()].find(([k, m]) => /cover/i.test(k) && m.type.startsWith('image/'))?.[1]
  const assets = new Map<string, Blob>()
  const addAsset = (path: string): boolean => {
    if (assets.has(path)) return true
    const data = file(path)
    if (!data) return false
    assets.set(path, new Blob([data as Uint8Array<ArrayBuffer>], { type: typeOf(path) }))
    return true
  }
  let cover = coverItem?.type.startsWith('image/') && addAsset(coverItem.path) ? coverItem.path : null

  // 5. table of contents (EPUB 3 nav document, else EPUB 2 NCX)
  const toc = readToc(opf, manifest, text, spineEl)
  const tocByFile = new Map<string, TocEntry[]>()
  for (const e of toc) {
    if (!tocByFile.has(e.path)) tocByFile.set(e.path, [])
    tocByFile.get(e.path)!.push(e)
  }

  // 6. walk the spine, building chapters
  const links: BookContent['links'] = {}
  const drafts: { title: string; parts: string[]; sections: Section[] }[] = []
  const navItem = [...manifest.values()].find((m) => m.props.split(/\s+/).includes('nav'))
  spine.forEach((item, fi) => {
    const source = text(item.path)
    if (source == null) return
    const entries = tocByFile.get(item.path) ?? []
    const doc = parseXml(source, 'application/xhtml+xml')
    const body = doc.querySelector('body') ?? byTag(doc, 'body')[0]
    if (!body) return

    // Copy into an HTML document so serializing gives HTML, not XML (<a/> etc.).
    const out = document.implementation.createHTMLDocument('')
    const root = out.createElement('div')
    for (const node of Array.from(body.childNodes)) root.appendChild(out.importNode(node, true))

    const hasText = !!root.textContent!.trim()
    const images = root.querySelectorAll('img, image').length
    // A cover page before the first real chapter (untitled, or listed in the
    // contents as "Cover"): skip it, the reader shows the cover itself.
    const coverEntry = entries.every((e) => /^\s*cover/i.test(e.title))
    if (coverEntry && !drafts.length && !hasText && images <= 1 && cover) return
    // The book's own printed table of contents: skip it, the reader has its own.
    if (item === navItem && !entries.length) return

    // Images: SVG-wrapped covers become plain <img>; src is swapped for a data-asset key.
    for (const svg of Array.from(root.querySelectorAll('svg'))) {
      const image = byTag(svg, 'image')[0]
      const href = image?.getAttribute('href') ?? image?.getAttributeNS(XLINK, 'href')
      if (!href) continue
      const img = out.createElement('img')
      img.setAttribute('src', href)
      img.setAttribute('alt', '')
      svg.replaceWith(img)
    }
    for (const img of Array.from(root.querySelectorAll('img'))) {
      const src = img.getAttribute('src')
      img.removeAttribute('src')
      img.removeAttribute('srcset')
      if (!src || /^[a-z]+:/i.test(src)) { if (!src?.startsWith('data:')) img.remove(); else img.setAttribute('src', src); continue }
      const { path } = resolve(item.path, src)
      if (addAsset(path)) {
        img.setAttribute('data-asset', path)
        if (!cover && fi < 2) cover = path
      } else img.remove()
    }

    // Ids: prefix with the file index so they stay unique once files are merged.
    const prefix = `f${fi}`
    const origIds = new Map<string, string>() // new id -> id in the EPUB
    const newIdFor = (orig: string) => `${prefix}-${orig.replace(/[^\w-]/g, '_')}`
    for (const el of Array.from(root.querySelectorAll('[id], a[name]'))) {
      const orig = el.getAttribute('id') ?? el.getAttribute('name')!
      el.setAttribute('id', newIdFor(orig))
      el.removeAttribute('name')
      origIds.set(newIdFor(orig), orig)
    }

    // Links: external ones open in a new tab, internal ones are resolved on click.
    for (const a of Array.from(root.querySelectorAll('a[href]'))) {
      const href = a.getAttribute('href')!
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
        a.setAttribute('target', '_blank')
        a.setAttribute('rel', 'noopener noreferrer')
      } else {
        const { path, frag } = resolve(item.path, href)
        a.setAttribute('data-link', frag ? `${path}#${frag}` : path)
        a.setAttribute('href', '#')
      }
    }

    // Some books (Project Gutenberg, Calibre conversions) put many chapters in
    // one file. Split the file at its shallowest table-of-contents entries;
    // deeper entries stay as sections inside those chapters.
    const minDepth = Math.min(...entries.map((e) => e.depth))
    const splits: { entry: TocEntry; at: Element }[] = []
    for (const e of entries) {
      if (e.depth !== minDepth || !e.frag) continue
      const anchor = root.querySelector(`#${CSS.escape(newIdFor(e.frag))}`)
      if (anchor) splits.push({ entry: e, at: splitPoint(anchor, root) })
    }
    // What titles the part of the file before the first split (or the whole file).
    const lead = splits.length ? entries.find((e) => e.depth === minDepth && !e.frag) : entries[0]

    const segments: { entry?: TocEntry; html: string; ids: string[] }[] = []
    const take = (from: Element | null, to: Element | null, entry?: TocEntry) => {
      const r = out.createRange()
      if (from) r.setStartBefore(from)
      else r.setStart(root, 0)
      if (to) r.setEndBefore(to)
      else r.setEnd(root, root.childNodes.length)
      const box = out.createElement('div')
      box.appendChild(r.cloneContents())
      if (!entry && !box.textContent!.trim() && !box.querySelector('img')) return
      segments.push({ entry, html: box.innerHTML, ids: Array.from(box.querySelectorAll('[id]'), (el) => el.id) })
    }
    take(null, splits[0]?.at ?? null, lead)
    splits.forEach((s, k) => take(s.at, splits[k + 1]?.at ?? null, s.entry))

    segments.forEach((seg, k) => {
      if (seg.entry || !drafts.length) drafts.push({ title: seg.entry?.title ?? '', parts: [], sections: [] })
      const ch = drafts.length - 1
      if (k === 0) links[item.path] = [ch, prefix]
      for (const id of seg.ids) {
        const orig = origIds.get(id)
        if (orig) links[`${item.path}#${orig}`] = [ch, id]
      }
      drafts[ch].parts.push(`<div${k === 0 ? ` id="${prefix}"` : ''}>${sanitize(seg.html)}</div>`)
    })

    // Every other table-of-contents entry in this file becomes a section of the chapter it lands in.
    for (const e of entries) {
      if (e === lead || splits.some((s) => s.entry === e) || !e.title) continue
      const target = e.frag ? links[`${e.path}#${e.frag}`] : links[e.path]
      if (target) drafts[target[0]].sections.push({ title: e.title, anchor: target[1] })
    }
  })

  const chapters: Chapter[] = drafts.map((d, i) => {
    const done = finalizeChapter(d.parts.join('\n'), d.title || (i === 0 ? 'Opening pages' : `Section ${i + 1}`))
    return { ...done, title: d.title || done.title, sections: d.sections }
  })
  if (!chapters.length) throw new Error('The EPUB has no readable content.')
  // A bare title page ("EasyPeasy") repeats what the book's opening screen shows: drop it.
  if (chapters.length > 1 && chapters[0].words <= 12 && !chapters[0].html.includes('<img') && !chapters[0].sections.length) {
    chapters.shift()
    for (const [key, [ch, anchor]] of Object.entries(links)) links[key] = ch === 0 ? [0, ''] : [ch - 1, anchor]
  }

  const words = chapters.reduce((s, c) => s + c.words, 0)
  const bookMeta: BookMeta = {
    id, title, author, description, language, dir, cover,
    chapterCount: chapters.length, words, format: 'epub', fileName, addedAt: Date.now(), lastOpened: 0,
  }
  return { meta: bookMeta, content: { id, chapters, links }, assets }
}

/**
 * Where to cut for a chapter that starts at `anchor`: climb to the outermost
 * element it opens (an <a id> inside an <h2> inside a <div class="chapter">…),
 * so the previous chapter doesn't end with an empty heading.
 */
function splitPoint(anchor: Element, root: Element): Element {
  let el = anchor
  while (el.parentElement && el.parentElement !== root && opensParent(el)) el = el.parentElement
  return el
}

function opensParent(el: Element): boolean {
  for (let n = el.previousSibling; n; n = n.previousSibling) {
    if (n.nodeType === 3 && n.textContent!.trim()) return false
    if (n.nodeType === 1 && ((n as Element).textContent!.trim() || (n as Element).querySelector('img'))) return false
  }
  return true
}

function readToc(
  opf: Document,
  manifest: Map<string, ManifestItem>,
  text: (p: string) => string | null,
  spineEl: Element | undefined,
): TocEntry[] {
  const out: TocEntry[] = []
  const nav = [...manifest.values()].find((m) => m.props.split(/\s+/).includes('nav'))
  const navText = nav && text(nav.path)
  if (nav && navText) {
    const doc = parseXml(navText, 'application/xhtml+xml')
    const navs = byTag(doc, 'nav')
    const tocNav =
      navs.find((n) => /\btoc\b/.test(n.getAttribute('epub:type') ?? n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') ?? '')) ??
      navs[0]
    const walk = (ol: Element, depth: number) => {
      for (const li of childrenByTag(ol, 'li')) {
        const a = childrenByTag(li, 'a')[0] ?? childrenByTag(li, 'span')[0]
        const href = a?.getAttribute('href')
        if (a && href) out.push({ title: clean(a.textContent ?? ''), depth, ...resolve(nav.path, href) })
        const sub = childrenByTag(li, 'ol')[0]
        if (sub) walk(sub, depth + 1)
      }
    }
    const ol = tocNav && byTag(tocNav, 'ol')[0]
    if (ol) walk(ol, 0)
    if (out.length) return out
  }
  // EPUB 2: toc.ncx
  const ncxId = spineEl?.getAttribute('toc')
  const ncx = (ncxId && manifest.get(ncxId)) || [...manifest.values()].find((m) => m.type === 'application/x-dtbncx+xml')
  const ncxText = ncx && text(ncx.path)
  if (ncx && ncxText) {
    const walk = (parent: Element, depth: number) => {
      for (const point of childrenByTag(parent, 'navPoint')) {
        const label = byTag(point, 'text')[0]?.textContent ?? ''
        const src = childrenByTag(point, 'content')[0]?.getAttribute('src')
        if (src) out.push({ title: clean(label), depth, ...resolve(ncx.path, src) })
        walk(point, depth + 1)
      }
    }
    const navMap = byTag(parseXml(ncxText), 'navMap')[0]
    if (navMap) walk(navMap, 0)
  }
  return out
}
