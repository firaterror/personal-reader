// Share cards: a 1080×1920 image (Instagram Story size) drawn on a canvas, so a
// book can be shared to Instagram, WhatsApp and so on. Everything happens on
// the phone, so there's nothing to upload and no server.
import { coverColors } from './palette'

export type Design = 'cover' | 'quote' | 'progress'

export interface CardData {
  title: string
  author: string
  /** The book id, used for the colours of a generated cover. */
  id: string
  cover: ImageBitmap | HTMLImageElement | null
  quote: string
  /** Where the reader is; null when they haven't started. */
  progress: { chapter: number; chapters: number; percent: number } | null
  /** Address printed on the card, e.g. "paperback.example.com". */
  url: string
  icon: HTMLImageElement | null
}

const W = 1080
const H = 1920
const SERIF = '"Literata Variable", Literata, Georgia, serif'
const SANS = '"Inter Variable", Inter, system-ui, sans-serif'

type Ctx = CanvasRenderingContext2D
type Hsl = [number, number, number]

export async function loadFonts() {
  await Promise.all([
    document.fonts.load(`700 80px ${SERIF}`),
    document.fonts.load(`600 50px ${SERIF}`),
    document.fonts.load(`italic 400 80px ${SERIF}`),
    document.fonts.load(`400 40px ${SANS}`),
    document.fonts.load(`600 40px ${SANS}`),
  ]).catch(() => {})
}

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export function renderCard(design: Design, d: CardData): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  ctx.textBaseline = 'alphabetic'
  if (design === 'cover') drawCoverCard(ctx, d)
  else if (design === 'quote') drawQuoteCard(ctx, d)
  else drawProgressCard(ctx, d)
  return canvas
}

// ------------------------------------------------------------------ designs

/** A: big cover on a background tinted with the cover's own colour. */
function drawCoverCard(ctx: Ctx, d: CardData) {
  const [h, s] = tint(d)
  const g = ctx.createLinearGradient(0, 0, W * 0.35, H)
  g.addColorStop(0, hsl(h, s, 0.5))
  g.addColorStop(0.55, hsl(h, s * 0.75, 0.29))
  g.addColorStop(1, hsl(h, s * 0.6, 0.09))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  label(ctx, 'NOW READING', W / 2, 190, 0.75)

  // Lay out from the bottom up, so a long title shrinks the cover instead of
  // running into the footer.
  const footTop = 1660
  const title = fit(ctx, d.title, (z) => `700 ${z}px ${SERIF}`, 860, 3, 84, 56)
  const author = d.author ? 46 + 18 : 0
  const textH = title.lines.length * title.lh + author
  const aspect = coverAspect(d)
  const space = footTop - 110 - textH - 80 - 250
  const ch = Math.min(620 * aspect, space)
  const cw = ch / aspect
  drawBookCover(ctx, d, (W - cw) / 2, 250, cw, ch, 14, [0, 40, 90, 0.5])

  let y = 250 + ch + 80
  ctx.fillStyle = '#fff'
  ctx.font = title.font
  for (const line of title.lines) ctx.fillText(line, W / 2, (y += title.lh))
  if (d.author) {
    ctx.globalAlpha = 0.85
    ctx.font = `400 46px ${SANS}`
    ctx.fillText(d.author, W / 2, y + 18 + 46, 860)
    ctx.globalAlpha = 1
  }

  brand(ctx, d, 'center', 1730, '#fff')
}

/** B: a passage set large in the book's font, with a small book card. */
function drawQuoteCard(ctx: Ctx, d: CardData) {
  const ink = '#2e2622'
  ctx.fillStyle = '#f6f3eb'
  ctx.fillRect(0, 0, W, H)

  const [h, s] = tint(d)
  ctx.fillStyle = hsl(h, Math.max(s, 0.45), 0.5)
  ctx.textAlign = 'left'
  ctx.font = `400 260px ${SERIF}`
  ctx.fillText('“', 108, 350)

  // Book card near the bottom.
  const cardH = 335
  const cardTop = 1658 - cardH
  ctx.save()
  shadow(ctx, [0, 10, 40, 0.1], 'rgba(60,40,20,0.1)')
  ctx.fillStyle = '#fff'
  roundRect(ctx, 120, cardTop, 840, cardH, 28)
  ctx.fill()
  ctx.restore()
  drawBookCover(ctx, d, 160, cardTop + 40, 170, 255, 8, [0, 8, 24, 0.2], true)
  const tx = 160 + 170 + 44
  const tw = 120 + 840 - 40 - tx
  const title = fit(ctx, d.title, (z) => `600 ${z}px ${SERIF}`, tw, 2, 50, 38)
  const blockH = title.lines.length * title.lh + (d.author ? 48 : 0)
  let y = cardTop + (cardH - blockH) / 2 - title.lh * 0.2
  ctx.fillStyle = ink
  ctx.font = title.font
  for (const line of title.lines) ctx.fillText(line, tx, (y += title.lh))
  if (d.author) {
    ctx.fillStyle = '#75685e'
    ctx.font = `400 38px ${SANS}`
    ctx.fillText(d.author, tx, y + 48, tw)
  }

  // The quote fills the space between the quote mark and the card.
  const top = 290
  const bottom = cardTop - 90
  const text = d.quote.length > 600 ? d.quote.slice(0, 600).replace(/\s+\S*$/, '') + '…' : d.quote
  let size = 92
  let lines: string[] = []
  for (; size >= 44; size -= 4) {
    ctx.font = `italic 400 ${size}px ${SERIF}`
    lines = wrap(ctx, text, 840)
    if (lines.length * size * 1.28 <= bottom - top) break
  }
  size = Math.max(size, 44)
  const lh = size * 1.28
  const max = Math.floor((bottom - top) / lh)
  if (lines.length > max) lines = ellipsize(ctx, lines, max, 840)
  ctx.fillStyle = ink
  y = top - lh + size
  for (const line of lines) ctx.fillText(line, 120, (y += lh))

  brand(ctx, d, 'split', 1764, '#7a4520', ink)
}

/** C: blurred cover background, a tilted cover and a reading progress bar. */
function drawProgressCard(ctx: Ctx, d: CardData) {
  blurredBackground(ctx, d)

  ctx.fillStyle = '#fff'
  ctx.textAlign = 'left'
  label(ctx, 'CURRENTLY READING', 110, 190, 0.8)

  // Bottom up: footer, progress, author, title; the cover takes what's left.
  const footY = 1764
  const metaY = footY - 150
  const barY = metaY - 36 - 22 - 12
  const authorY = barY - 70
  const title = fit(ctx, d.title, (z) => `700 ${z}px ${SERIF}`, 860, 2, 96, 60)
  const titleBottom = d.author ? authorY - 48 - 20 : barY - 70
  const titleTop = titleBottom - title.lines.length * title.lh

  const aspect = coverAspect(d)
  const ch = Math.min(560 * aspect, titleTop - 70 - 270)
  const cw = ch / aspect
  ctx.save()
  ctx.translate(110 + cw / 2, 270 + ch / 2)
  ctx.rotate((-3 * Math.PI) / 180)
  drawBookCover(ctx, d, -cw / 2, -ch / 2, cw, ch, 12, [0, 40, 100, 0.6])
  ctx.restore()

  ctx.fillStyle = '#fff'
  ctx.font = title.font
  let y = titleTop
  for (const line of title.lines) ctx.fillText(line, 110, (y += title.lh))
  if (d.author) {
    ctx.globalAlpha = 0.85
    ctx.font = `400 48px ${SANS}`
    ctx.fillText(d.author, 110, authorY, 860)
    ctx.globalAlpha = 1
  }

  const pct = d.progress ? Math.round(d.progress.percent * 100) : 0
  ctx.fillStyle = 'rgba(255,255,255,0.25)'
  roundRect(ctx, 110, barY, 860, 12, 6)
  ctx.fill()
  if (pct > 0) {
    ctx.fillStyle = '#fff'
    roundRect(ctx, 110, barY, Math.max(12, (860 * pct) / 100), 12, 6)
    ctx.fill()
  }
  ctx.fillStyle = '#fff'
  ctx.globalAlpha = 0.85
  ctx.font = `500 36px ${SANS}`
  ctx.fillText(d.progress ? `Chapter ${d.progress.chapter + 1} of ${d.progress.chapters}` : 'Just started', 110, metaY)
  ctx.textAlign = 'right'
  ctx.fillText(`${pct}%`, 970, metaY)
  ctx.globalAlpha = 1

  brand(ctx, d, 'split', footY, '#fff')
}

// ------------------------------------------------------------------ pieces

/** App icon, name and address. */
function brand(ctx: Ctx, d: CardData, layout: 'center' | 'split', y: number, color: string, urlColor = color) {
  ctx.font = `600 40px ${SANS}`
  const name = 'Paperback'
  const nameW = ctx.measureText(name).width
  const rowW = 72 + 22 + nameW
  const x = layout === 'center' ? (W - rowW) / 2 : 120
  if (d.icon) {
    ctx.save()
    roundRect(ctx, x, y - 36, 72, 72, 16)
    ctx.clip()
    ctx.drawImage(d.icon, x, y - 36, 72, 72)
    ctx.restore()
  }
  ctx.fillStyle = color
  ctx.textAlign = 'left'
  ctx.fillText(name, x + 94, y + 14)

  ctx.font = `500 32px ${SANS}`
  ctx.fillStyle = urlColor
  ctx.globalAlpha = 0.7
  if (layout === 'center') {
    ctx.textAlign = 'center'
    ctx.fillText(d.url, W / 2, y + 100, 860)
  } else {
    ctx.textAlign = 'right'
    ctx.fillText(d.url, W - 120, y + 12, W - 240 - rowW - 40)
  }
  ctx.globalAlpha = 1
}

function label(ctx: Ctx, text: string, x: number, y: number, alpha: number) {
  ctx.font = `600 30px ${SANS}`
  ctx.globalAlpha = alpha
  spaced(ctx, text, x, y, 8)
  ctx.globalAlpha = 1
}

/** fillText with letter spacing, drawn letter by letter where the browser lacks ctx.letterSpacing. */
function spaced(ctx: Ctx, text: string, x: number, y: number, gap: number) {
  if (typeof (ctx as { letterSpacing?: string }).letterSpacing === 'string') {
    ctx.letterSpacing = `${gap}px`
    // The spacing also follows the last letter; shift centred text to compensate.
    ctx.fillText(text, ctx.textAlign === 'center' ? x + gap / 2 : x, y)
    ctx.letterSpacing = '0px'
    return
  }
  const widths = [...text].map((c) => ctx.measureText(c).width)
  const total = widths.reduce((a, b) => a + b, 0) + gap * (text.length - 1)
  const align = ctx.textAlign
  let cx = align === 'center' ? x - total / 2 : x
  ctx.textAlign = 'left'
  ;[...text].forEach((c, i) => {
    ctx.fillText(c, cx, y)
    cx += widths[i] + gap
  })
  ctx.textAlign = align
}

/** The cover image, or a generated cover like the one on the shelf. */
function drawBookCover(
  ctx: Ctx, d: CardData, x: number, y: number, w: number, h: number, r: number,
  [dx, dy, blur, alpha]: number[], crop = false,
) {
  ctx.save()
  shadow(ctx, [dx, dy, blur, alpha])
  roundRect(ctx, x, y, w, h, r)
  ctx.fillStyle = d.cover ? '#000' : coverColors(d.id)[1]
  ctx.fill()
  ctx.restore()

  ctx.save()
  roundRect(ctx, x, y, w, h, r)
  ctx.clip()
  if (d.cover) {
    // Fill the box, trimming the image's edges if its shape differs.
    const iw = d.cover.width
    const ih = d.cover.height
    const scale = Math.max(w / iw, h / ih)
    const sw = w / scale
    const sh = h / scale
    ctx.drawImage(d.cover, (iw - sw) / 2, crop ? (ih - sh) / 2 : 0, sw, sh, x, y, w, h)
  } else {
    const [ink, paper] = coverColors(d.id)
    ctx.fillStyle = paper
    ctx.fillRect(x, y, w, h)
    ctx.fillStyle = ink
    ctx.textAlign = 'center'
    const z = w / 9
    const t = fit(ctx, d.title, (s) => `600 ${s}px ${SERIF}`, w * 0.8, 4, z, z * 0.6)
    const blockH = t.lines.length * t.lh
    let ty = y + (h - blockH) / 2 - t.lh * 0.25
    ctx.fillRect(x + w / 2 - w * 0.15, ty - z * 0.6, w * 0.3, Math.max(2, w / 160))
    ctx.font = t.font
    for (const line of t.lines) ctx.fillText(line, x + w / 2, (ty += t.lh))
    if (d.author) {
      ctx.font = `400 ${z * 0.5}px ${SANS}`
      ctx.fillText(d.author, x + w / 2, ty + z * 0.9, w * 0.8)
    }
    ctx.fillRect(x + w / 2 - w * 0.15, ty + z * 1.5, w * 0.3, Math.max(2, w / 160))
  }
  ctx.restore()
}

/** A soft, dark version of the cover filling the card. */
function blurredBackground(ctx: Ctx, d: CardData) {
  if (d.cover && typeof ctx.filter === 'string') {
    ctx.save()
    ctx.filter = 'blur(90px) saturate(1.2)'
    // Oversized, so the blur's faded edges fall outside the card.
    const scale = Math.max((W + 400) / d.cover.width, (H + 400) / d.cover.height)
    const w = d.cover.width * scale
    const h = d.cover.height * scale
    ctx.drawImage(d.cover, (W - w) / 2, (H - h) / 2, w, h)
    ctx.restore()
    shade(ctx)
    return
  }
  // No cover image, or no ctx.filter (older Safari): a plain gradient in the cover's colour.
  const [h, sat] = tint(d)
  const g = ctx.createLinearGradient(0, 0, W * 0.3, H)
  g.addColorStop(0, hsl(h, sat * 0.7, 0.42))
  g.addColorStop(1, hsl(h, sat * 0.5, 0.12))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  shade(ctx)
}

function shade(ctx: Ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, 'rgba(0,0,0,0.35)')
  g.addColorStop(0.5, 'rgba(0,0,0,0.55)')
  g.addColorStop(1, 'rgba(0,0,0,0.85)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
}

/** Height ÷ width of the cover as drawn: its real shape, within sensible limits. */
function coverAspect(d: CardData) {
  if (!d.cover) return 1.5
  return Math.min(1.6, Math.max(1.25, d.cover.height / d.cover.width))
}

/** The cover's main colour, as hue and saturation. */
function tint(d: CardData): Hsl {
  if (!d.cover) return toHsl(coverColors(d.id)[0])
  const c = document.createElement('canvas')
  c.width = 24
  c.height = 36
  const cx = c.getContext('2d', { willReadFrequently: true })!
  cx.drawImage(d.cover, 0, 0, 24, 36)
  const px = cx.getImageData(0, 0, 24, 36).data
  let r = 0, g = 0, b = 0, total = 0
  for (let i = 0; i < px.length; i += 4) {
    const [, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2])
    // Favour colourful pixels; skip near-black and near-white.
    const w = l < 0.12 || l > 0.9 ? 0 : s * s
    r += px[i] * w
    g += px[i + 1] * w
    b += px[i + 2] * w
    total += w
  }
  if (total < 3) return [30, 0.1, 0.4] // a grey cover: warm grey card
  return rgbToHsl(r / total, g / total, b / total)
}

// ------------------------------------------------------------------ helpers

function fit(ctx: Ctx, text: string, font: (size: number) => string, maxW: number, maxLines: number, start: number, min: number) {
  let size = start
  let lines: string[] = []
  for (; size >= min; size -= 2) {
    ctx.font = font(size)
    lines = wrap(ctx, text, maxW)
    if (lines.length <= maxLines) break
  }
  size = Math.max(size, min)
  ctx.font = font(size)
  if (lines.length > maxLines) lines = ellipsize(ctx, lines, maxLines, maxW)
  return { lines, font: font(size), lh: size * 1.12 }
}

function wrap(ctx: Ctx, text: string, maxW: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ')
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (line && ctx.measureText(next).width > maxW) {
      lines.push(line)
      line = word
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

function ellipsize(ctx: Ctx, lines: string[], max: number, maxW: number) {
  const out = lines.slice(0, max)
  let last = out[max - 1]
  while (last && ctx.measureText(last + '…').width > maxW) last = last.replace(/\s*\S+$/, '')
  out[max - 1] = last.replace(/[\s,.;:]+$/, '') + '…'
  return out
}

function shadow(ctx: Ctx, [dx, dy, blur, alpha]: number[], color = `rgba(0,0,0,${alpha})`) {
  ctx.shadowOffsetX = dx
  ctx.shadowOffsetY = dy
  ctx.shadowBlur = blur
  ctx.shadowColor = color
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

const hsl = (h: number, s: number, l: number) => `hsl(${h} ${Math.min(1, s) * 100}% ${l * 100}%)`

function toHsl(hex: string): Hsl {
  const n = parseInt(hex.slice(1), 16)
  return rgbToHsl(n >> 16, (n >> 8) & 255, n & 255)
}

function rgbToHsl(r: number, g: number, b: number): Hsl {
  r /= 255
  g /= 255
  b /= 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}

/** A sentence worth quoting from the book's text, for when there's no highlight yet. */
export function pickSentence(html: string): string | null {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const el of Array.from(doc.querySelectorAll<HTMLElement>('p[data-b]'))) {
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
    for (const s of text.match(/[^.!?]+[.!?]+["'”’]?/g) ?? []) {
      const t = s.trim()
      if (t.length >= 30 && t.length <= 160 && /^[A-Z“"]/.test(t)) return t
    }
  }
  return null
}

/** Colours for the three design boxes on the share screen. */
export function swatches(d: CardData): Record<Design, string> {
  const [h, s] = tint(d)
  return {
    cover: `linear-gradient(160deg, ${hsl(h, s, 0.5)}, ${hsl(h, s * 0.6, 0.14)})`,
    quote: `linear-gradient(160deg, #f6f3eb 55%, ${hsl(h, Math.max(s, 0.45), 0.5)} 55%)`,
    progress: `linear-gradient(160deg, ${hsl(h, s * 0.55, 0.3)}, #121212)`,
  }
}
