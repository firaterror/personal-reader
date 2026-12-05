// Highlights are stored as (block id, character offset) pairs, so they survive
// any change in font size or layout. Here we turn a live text selection into
// that form, and paint stored highlights back onto the chapter as <mark>s.

export interface SelectionPoint {
  block: string
  offset: number
}

/** Number of characters between the start of `block` and the point (node, offset). */
function textOffset(block: Element, node: Node, offset: number): number {
  const r = document.createRange()
  r.setStart(block, 0)
  r.setEnd(node, offset)
  return r.toString().length
}

const blockOf = (node: Node) => (node.nodeType === 1 ? (node as Element) : node.parentElement)?.closest<HTMLElement>('[data-b]')

/** Convert a DOM range inside the chapter into block/offset form. */
export function describeRange(range: Range): { start: SelectionPoint; end: SelectionPoint; text: string } | null {
  const sb = blockOf(range.startContainer)
  const eb = blockOf(range.endContainer)
  if (!sb || !eb) return null
  const text = range.toString().replace(/\s+/g, ' ').trim()
  if (!text) return null
  return {
    start: { block: sb.dataset.b!, offset: textOffset(sb, range.startContainer, range.startOffset) },
    end: { block: eb.dataset.b!, offset: textOffset(eb, range.endContainer, range.endOffset) },
    text,
  }
}

/** Wrap characters [from, to) of `el`'s text in <mark class="hl">. */
function wrap(el: Element, from: number, to: number, id: string) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  const targets: [Text, number, number][] = []
  let pos = 0
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const len = node.data.length
    const s = Math.max(from, pos)
    const e = Math.min(to, pos + len)
    if (s < e) targets.push([node, s - pos, e - pos])
    pos += len
    if (pos >= to) break
  }
  for (const [node, s, e] of targets) {
    let target = node
    if (s > 0) target = target.splitText(s)
    if (e - s < target.data.length) target.splitText(e - s)
    const mark = document.createElement('mark')
    mark.className = 'hl'
    mark.dataset.h = id
    target.parentNode!.insertBefore(mark, target)
    mark.appendChild(target)
  }
}

export function paintHighlight(
  blocks: HTMLElement[],
  h: { id: string; startBlock: string; endBlock: string; start: number; end: number },
) {
  const si = blocks.findIndex((b) => b.dataset.b === h.startBlock)
  const ei = blocks.findIndex((b) => b.dataset.b === h.endBlock)
  if (si < 0 || ei < si) return
  for (let i = si; i <= ei; i++) {
    const from = i === si ? h.start : 0
    const to = i === ei ? h.end : Number.MAX_SAFE_INTEGER
    wrap(blocks[i], from, to, h.id)
  }
}

export function unpaintHighlight(root: Element, id: string) {
  for (const mark of Array.from(root.querySelectorAll(`mark.hl[data-h="${CSS.escape(id)}"]`))) {
    const parent = mark.parentNode!
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark)
    mark.remove()
    parent.normalize()
  }
}
