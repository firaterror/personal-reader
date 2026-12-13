<script lang="ts">
  // The reading screen. One chapter is on screen at a time. Its HTML is placed
  // into `bodyEl` by hand (not by Svelte) because we decorate it afterwards:
  // image sources, highlights and the read-aloud marker.
  //
  // Two modes:
  //   scroll: the page scrolls normally; progress comes from the window scroll.
  //   tap:    the chapter is laid out in CSS columns, one column per screen, and
  //           we move between them by setting scrollLeft (tap or swipe).
  import { onDestroy, onMount, tick, untrack } from 'svelte'
  import * as store from '../lib/db'
  import { describeRange, paintHighlight, unpaintHighlight } from '../lib/highlights'
  import { settings } from '../lib/settings.svelte'
  import type { BookMeta, Chapter, Highlight } from '../lib/types'
  import Appearance from './Appearance.svelte'
  import BookFront from './BookFront.svelte'
  import ControlsSheet from './ControlsSheet.svelte'
  import ShareSheet from './ShareSheet.svelte'
  import type { Design } from '../lib/sharecard'
  import Icon from './Icon.svelte'
  import TocSheet from './TocSheet.svelte'

  let { bookId, initialChapter }: { bookId: string; initialChapter: number | null } = $props()

  interface Target {
    block?: string | null
    anchor?: string
    end?: boolean
    flash?: boolean
  }

  const WORDS_PER_MINUTE = 230

  let meta = $state<BookMeta | null>(null)
  let chapters = $state.raw<Chapter[]>([])
  let links: Record<string, [number, string]> = {}
  let highlights = $state.raw<Highlight[]>([])
  const assetUrls = new Map<string, string>()
  let coverUrl = $state<string | null>(null)
  let error = $state('')

  let chapter = $state(0)
  let chapterPct = $state(0)
  let page = $state(0)
  let pageCount = $state(1)
  let pageW = 0
  let currentBlock: string | null = null
  let blocks: HTMLElement[] = []
  let ready = false

  let articleEl = $state<HTMLElement>()
  let bodyEl = $state<HTMLElement>()
  let sheet = $state<null | 'toc' | 'controls' | 'appearance'>(null)
  let chromeHidden = $state(false)
  let sharing = $state<null | { design: Design; quote?: string }>(null)
  // For a new selection, the text and range are kept here when the toolbar
  // appears: on phones, tapping a toolbar button can clear the selection
  // before its click handler runs.
  let tool = $state.raw<null | { x: number; y: number; mode: 'new' | 'existing'; id?: string; range?: Range; text?: string }>(null)

  const paged = $derived(settings.mode === 'tap')
  const current = $derived(chapters[chapter])
  const minutesLeft = $derived(current ? Math.max(1, Math.ceil((current.words * (1 - chapterPct)) / WORDS_PER_MINUTE)) : 0)
  const wordsBefore = $derived(chapters.reduce<number[]>((acc, c, i) => (acc.push(i ? acc[i - 1] + chapters[i - 1].words : 0), acc), []))
  const totalWords = $derived(chapters.reduce((s, c) => s + c.words, 0) || 1)
  const bookPct = $derived(current ? (wordsBefore[chapter] + chapterPct * current.words) / totalWords : 0)

  // ---------------------------------------------------------------- loading
  onMount(async () => {
    const [m, c, assets, progress, hl] = await Promise.all([
      store.getBook(bookId), store.getContent(bookId), store.getAssets(bookId),
      store.getProgress(bookId), store.getHighlights(bookId),
    ])
    if (!m || !c) {
      error = 'This book isn’t on your shelf any more.'
      return
    }
    for (const [path, blob] of assets) assetUrls.set(path, URL.createObjectURL(blob))
    meta = m
    chapters = c.chapters
    links = c.links
    highlights = hl
    coverUrl = m.cover ? (assetUrls.get(m.cover) ?? null) : null
    document.title = m.title
    store.touchBook(bookId)

    const start = Math.min(Math.max(0, initialChapter ?? progress?.chapter ?? 0), c.chapters.length - 1)
    const block = progress && progress.chapter === start ? progress.block : null
    await tick()
    await openChapter(start, { block })
    ready = true
  })

  onDestroy(() => {
    saveNow()
    for (const url of assetUrls.values()) URL.revokeObjectURL(url)
    document.title = 'Paperback'
  })

  // ---------------------------------------------------------------- chapters
  async function openChapter(i: number, target: Target = {}) {
    chapter = i
    history.replaceState(null, '', `#/read/${bookId}/${i}`)
    tool = null
    await tick()
    if (!bodyEl || !articleEl) return
    bodyEl.innerHTML = chapters[i].html
    hydrate()
    await waitForImages()
    if (paged) layoutPages()
    else clearPageLayout()
    position(target)
    update()
  }

  /** Navigation chosen by the reader. */
  function goTo(i: number, target: Target = {}) {
    sheet = null
    return openChapter(i, target)
  }

  function hydrate() {
    for (const img of Array.from(bodyEl!.querySelectorAll<HTMLImageElement>('img[data-asset]'))) {
      const src = assetUrls.get(img.dataset.asset!)
      if (src) img.src = src
      img.decoding = 'async'
      img.addEventListener('load', onImageLoad, { once: true })
    }
    blocks = Array.from(bodyEl!.querySelectorAll<HTMLElement>('[data-b]'))
    for (const h of highlights) if (h.chapter === chapter) paintHighlight(blocks, h)
  }

  function waitForImages() {
    const imgs = Array.from(bodyEl!.querySelectorAll('img')).filter((i) => !i.complete)
    if (!imgs.length) return Promise.resolve()
    return Promise.race([
      Promise.allSettled(imgs.map((i) => i.decode())),
      new Promise((r) => setTimeout(r, 1200)),
    ])
  }

  function onImageLoad() {
    if (paged && ready) relayout()
  }

  function blockEl(id: string | null | undefined) {
    return id ? bodyEl!.querySelector<HTMLElement>(`[data-b="${CSS.escape(id)}"]`) : null
  }

  function position(target: Target) {
    const el = target.anchor ? document.getElementById(target.anchor) : blockEl(target.block)
    if (paged) {
      let p = 0
      if (el) p = pageOf(el)
      else if (target.end) p = pageCount - 1
      setPage(p)
    } else {
      let y = 0
      if (el) y = el.getBoundingClientRect().top + scrollY - 24
      else if (target.end) y = document.documentElement.scrollHeight
      window.scrollTo({ top: y, behavior: 'instant' })
    }
    if (el && target.flash) {
      el.classList.add('flash')
      setTimeout(() => el.classList.remove('flash'), 1800)
    }
  }

  // ---------------------------------------------------------------- tap mode
  function layoutPages() {
    const a = articleEl!
    const W = Math.floor(window.innerWidth)
    // Measure the preferred line width (in the reader font's `ch`) in pixels.
    const probe = document.createElement('div')
    probe.style.cssText = 'position:absolute;visibility:hidden;width:var(--reader-width)'
    bodyEl!.appendChild(probe)
    const maxW = probe.offsetWidth
    probe.remove()
    const m = Math.max(22, Math.round((W - maxW) / 2))
    a.style.width = `${W}px`
    a.style.paddingLeft = a.style.paddingRight = `${m}px`
    a.style.columnWidth = `${W - 2 * m}px`
    a.style.columnGap = `${2 * m}px`
    pageW = W
    pageCount = Math.max(1, Math.round(a.scrollWidth / W))
  }

  function clearPageLayout() {
    const a = articleEl!
    for (const p of ['width', 'padding-left', 'padding-right', 'column-width', 'column-gap']) a.style.removeProperty(p)
  }

  function pageOf(el: HTMLElement) {
    const x = el.getBoundingClientRect().left - articleEl!.getBoundingClientRect().left + articleEl!.scrollLeft
    return Math.min(pageCount - 1, Math.max(0, Math.floor((x + 2) / pageW)))
  }

  function setPage(p: number) {
    page = Math.min(Math.max(0, p), pageCount - 1)
    articleEl!.scrollTo({ left: page * pageW, behavior: 'instant' })
    update()
  }

  function nextPage() {
    if (page < pageCount - 1) setPage(page + 1)
    else if (chapter < chapters.length - 1) goTo(chapter + 1)
  }

  function prevPage() {
    if (page > 0) setPage(page - 1)
    else if (chapter > 0) goTo(chapter - 1, { end: true })
  }

  /** Re-flow after a settings change or rotation, keeping the same paragraph on screen. */
  async function relayout() {
    if (!ready || !articleEl || !bodyEl) return
    const keep = currentBlock
    await tick()
    if (paged) layoutPages()
    else clearPageLayout()
    position({ block: keep })
    update()
  }

  $effect(() => {
    // Any of these change the layout.
    void [settings.mode, settings.size, settings.lineHeight, settings.width, settings.font]
    untrack(() => requestAnimationFrame(() => relayout()))
  })

  // ---------------------------------------------------------------- progress
  /** First block that is at least partly on screen. Blocks are in reading order, so binary search. */
  function firstVisibleBlock(): HTMLElement | null {
    if (!blocks.length) return null
    const edge = paged ? articleEl!.getBoundingClientRect().left + 1 : 8
    const past = (el: HTMLElement) => {
      const r = el.getBoundingClientRect()
      return paged ? r.right <= edge : r.bottom <= edge
    }
    let lo = 0, hi = blocks.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (past(blocks[mid])) lo = mid + 1
      else hi = mid
    }
    return blocks[lo]
  }

  let lastY = 0
  let frame = 0
  function update() {
    if (!bodyEl || !articleEl) return
    if (paged) {
      page = Math.round(articleEl.scrollLeft / pageW)
      chapterPct = pageCount > 1 ? page / (pageCount - 1) : 1
    } else {
      const r = bodyEl.getBoundingClientRect()
      const scrollable = r.height - innerHeight * 0.75
      chapterPct = scrollable <= 0 ? (r.top < innerHeight ? 1 : 0) : Math.min(1, Math.max(0, -r.top / scrollable))
      // Controls get out of the way once you scroll into the text and stay away
      // (no popping back on small upward scrolls); a tap or the top of the page
      // brings them back.
      const y = scrollY
      if (y <= 80) chromeHidden = false
      else if (y > lastY) chromeHidden = true
      lastY = y
    }
    // At the very start of a chapter, remember "the start" rather than its first
    // paragraph, so re-layouts don't skip the opening page (title and cover).
    const atStart = paged ? page === 0 : scrollY < 4
    currentBlock = atStart ? null : (firstVisibleBlock()?.dataset.b ?? null)
    scheduleSave()
  }

  function onScroll() {
    if (!ready || paged) return
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(update)
  }

  let saveTimer = 0
  function scheduleSave() {
    if (!ready) return
    clearTimeout(saveTimer)
    saveTimer = window.setTimeout(saveNow, 500)
  }
  function saveNow() {
    clearTimeout(saveTimer)
    if (!meta || !ready) return
    store.putProgress({ bookId, chapter, block: currentBlock, percent: bookPct, updatedAt: Date.now() })
  }

  // ---------------------------------------------------------------- input
  let down: { x: number; y: number; t: number } | null = null
  let swiped = false

  function onPointerDown(e: PointerEvent) {
    down = { x: e.clientX, y: e.clientY, t: Date.now() }
  }

  function onPointerUp(e: PointerEvent) {
    if (!paged || !down) return
    const dx = e.clientX - down.x
    const dy = e.clientY - down.y
    down = null
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2 && !hasSelection()) {
      swiped = true
      if (dx < 0) nextPage()
      else prevPage()
    }
  }

  const hasSelection = () => {
    const s = getSelection()
    return !!s && !s.isCollapsed && s.toString().trim().length > 0
  }

  function onArticleClick(e: MouseEvent) {
    const t = e.target as HTMLElement
    const a = t.closest('a')
    if (a) {
      const link = a.dataset.link
      if (link) {
        e.preventDefault()
        followLink(link)
      }
      return
    }
    if (t.closest('button, input, select, label')) return
    const mark = t.closest<HTMLElement>('mark.hl')
    if (mark && !hasSelection()) {
      const r = mark.getBoundingClientRect()
      tool = { mode: 'existing', id: mark.dataset.h, ...toolPosition(r) }
      return
    }
    if (tool) {
      tool = null
      return
    }
    if (swiped) {
      swiped = false
      return
    }
    if (hasSelection()) return
    if (!paged) {
      chromeHidden = !chromeHidden
      return
    }
    const x = e.clientX / innerWidth
    if (x > 0.68) nextPage()
    else if (x < 0.32) prevPage()
    else chromeHidden = !chromeHidden
  }

  function followLink(key: string) {
    const target = links[key] ?? links[key.split('#')[0]]
    if (!target) return
    const [ch, anchor] = target
    if (ch === chapter) position({ anchor, flash: true })
    else goTo(ch, { anchor, flash: true })
  }

  function onKey(e: KeyboardEvent) {
    if (sheet || (e.target as HTMLElement).closest('input, select, textarea')) return
    if (paged && (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ')) {
      e.preventDefault()
      nextPage()
    } else if (paged && (e.key === 'ArrowLeft' || e.key === 'PageUp')) {
      e.preventDefault()
      prevPage()
    }
  }

  let resizeTimer = 0
  // Phones resize the window whenever the address bar slides in or out (e.g.
  // on a small scroll up). In Scroll mode only a width change re-wraps the
  // text, so height-only resizes are ignored: re-laying out then would jump
  // the page to re-align the current paragraph. Tap mode's pages depend on the
  // height too, so it still re-lays out.
  let lastWidth = innerWidth
  function onResize() {
    if (!paged && innerWidth === lastWidth) return
    lastWidth = innerWidth
    clearTimeout(resizeTimer)
    resizeTimer = window.setTimeout(relayout, 150)
  }

  // ---------------------------------------------------------------- highlights
  function toolPosition(r: DOMRect) {
    const x = Math.min(innerWidth - 110, Math.max(110, r.left + r.width / 2))
    const below = r.bottom + 44
    return { x, y: below > innerHeight - 160 ? Math.max(12, r.top - 64) : below }
  }

  let selTimer = 0
  function onSelectionChange() {
    clearTimeout(selTimer)
    selTimer = window.setTimeout(() => {
      const sel = getSelection()
      if (!sel || sel.isCollapsed || !sel.rangeCount || !bodyEl) {
        if (tool?.mode === 'new') tool = null
        return
      }
      const range = sel.getRangeAt(0)
      if (!bodyEl.contains(range.commonAncestorContainer) || !range.toString().trim()) return
      tool = { mode: 'new', range: range.cloneRange(), text: range.toString(), ...toolPosition(range.getBoundingClientRect()) }
    }, 250)
  }

  const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`

  async function saveHighlight() {
    const sel = getSelection()
    const range = tool?.range ?? (sel?.rangeCount ? sel.getRangeAt(0) : null)
    tool = null
    if (!range) return
    const d = describeRange(range)
    if (!d) return
    const h: Highlight = {
      id: newId(), bookId, chapter, startBlock: d.start.block, endBlock: d.end.block,
      start: d.start.offset, end: d.end.offset, text: d.text, createdAt: Date.now(),
    }
    sel?.removeAllRanges()
    paintHighlight(blocks, h)
    highlights = [...highlights, h]
    await store.putHighlight(h)
  }

  function shareQuote(text: string) {
    tool = null
    // Drop the selection, so the phone's own selection handles and menu don't sit over the share screen.
    getSelection()?.removeAllRanges()
    if (text.trim()) sharing = { design: 'quote', quote: text }
  }

  async function removeHighlight(id: string) {
    tool = null
    highlights = highlights.filter((h) => h.id !== id)
    if (bodyEl) unpaintHighlight(bodyEl, id)
    await store.deleteHighlight(id)
  }

</script>

<svelte:window onscroll={onScroll} onresize={onResize} onkeydown={onKey} />
<svelte:document onselectionchange={onSelectionChange} onvisibilitychange={() => document.visibilityState === 'hidden' && saveNow()} />

{#if error}
  <div class="error">
    <p>{error}</p>
    <a href="#/">Back to your bookshelf</a>
  </div>
{:else if meta && current}
  <div class="reader" class:paged>
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <article
      class="chapter"
      bind:this={articleEl}
      onclick={onArticleClick}
      onpointerdown={onPointerDown}
      onpointerup={onPointerUp}
      onscroll={() => paged && update()}
    >
      {#if chapter === 0}
        <BookFront {meta} {coverUrl} {paged} ontoc={() => (sheet = 'toc')} />
      {/if}
      <div class="chapter-head" class:with-title={!current.heading}>
        <span class="count">{chapter + 1} / {chapters.length}</span>
        {#if !current.heading}<h1>{current.title}</h1>{/if}
      </div>
      <div class="prose" bind:this={bodyEl} dir={meta.dir} lang={meta.language}></div>
      <nav class="chapter-end">
        {#if chapter < chapters.length - 1}
          <button class="next" onclick={() => goTo(chapter + 1)}>
            <span>Next chapter</span>
            <strong>{chapters[chapter + 1].title}</strong>
            <Icon name="chevronRight" />
          </button>
        {:else}
          <p class="the-end">The end.</p>
          <a class="next" href="#/"><span>You finished</span><strong>Back to your bookshelf</strong><Icon name="chevronRight" /></a>
        {/if}
      </nav>
    </article>

    <div class="pill" class:hidden={chromeHidden && !sheet}>
      <a class="back" href="#/" aria-label="Back to your bookshelf"><Icon name="chevronLeft" size={26} /></a>
      <button aria-label="Reader controls" onclick={() => (sheet = 'controls')}><Icon name="menu" size={24} /></button>
      <button aria-label="Appearance" class="aa" onclick={() => (sheet = 'appearance')}>Aa</button>
    </div>

    <footer class="bar" class:hidden={paged && chromeHidden}>
      <div class="info">
        <button class="where" onclick={() => (sheet = 'toc')}>
          <span class="t">{current.title}</span>
          <span class="s">
            {#if paged}
              Page {page + 1} of {pageCount} · {Math.round(bookPct * 100)}% of book
            {:else}
              {Math.round(chapterPct * 100)}% of chapter · ~{minutesLeft} min left
            {/if}
          </span>
        </button>
      </div>
      <div class="track"><div class="fill" style="width:{chapterPct * 100}%"></div></div>
    </footer>

    {#if tool}
      <!-- Keep the text selected while a button is pressed. -->
      <div class="tool" style="left:{tool.x}px;top:{tool.y}px" role="toolbar" tabindex="-1" onpointerdown={(e) => e.preventDefault()} onmousedown={(e) => e.preventDefault()}>
        {#if tool.mode === 'new'}
          <button onclick={saveHighlight}><Icon name="highlight" size={18} /> Highlight</button>
          <button onclick={() => shareQuote(tool!.text ?? getSelection()?.toString() ?? '')}><Icon name="share" size={18} /> Share</button>
        {:else}
          <button onclick={() => shareQuote(highlights.find((h) => h.id === tool!.id)?.text ?? '')}><Icon name="share" size={18} /> Share</button>
          <button onclick={() => removeHighlight(tool!.id!)}><Icon name="trash" size={18} /> Remove</button>
        {/if}
      </div>
    {/if}

    {#if sheet === 'toc'}
      <TocSheet {chapters} current={chapter} onclose={() => (sheet = null)} onpick={(i, anchor) => goTo(i, { anchor })} />
    {:else if sheet === 'controls'}
      <ControlsSheet
        {meta}
        {coverUrl}
        {chapters}
        {highlights}
        onclose={() => (sheet = null)}
        onjump={(i, block) => goTo(i, { block, flash: true })}
        onremove={removeHighlight}
        onshare={() => ((sheet = null), (sharing = { design: 'cover' }))}
      />
    {/if}

    {#if sharing}
      <ShareSheet
        {meta}
        progress={{ chapter, percent: bookPct }}
        quote={sharing.quote}
        design={sharing.design}
        onclose={() => (sharing = null)}
      />
    {/if}
    {#if sheet === 'appearance'}
      <div class="scrim" onclick={() => (sheet = null)} aria-hidden="true"></div>
      <div class="drawer" role="dialog" aria-label="Appearance">
        <button class="grip" aria-label="Close appearance" onclick={() => (sheet = null)}></button>
        <Appearance />
      </div>
    {/if}
  </div>
{/if}

<style>
  .error {
    padding: 30vh 24px;
    text-align: center;
    font-size: 1.1rem;
  }
  .error a { color: var(--accent); }

  /* ---- chapter ---- */
  .chapter {
    padding: 0 22px calc(env(safe-area-inset-bottom) + 120px);
    max-width: calc(var(--reader-width) + 0px);
    margin: 0 auto;
    font-size: var(--reader-size);
    font-family: var(--reader-family);
  }
  .chapter-head {
    padding-top: calc(env(safe-area-inset-top) + 72px);
    margin-bottom: 1.2em;
    font-family: var(--sans);
  }
  .count {
    font-size: 0.8rem;
    letter-spacing: 0.15em;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .chapter-head h1 {
    margin: 0.3em 0 0;
    font: 500 2.1em/1.15 var(--serif);
    letter-spacing: -0.02em;
  }
  .chapter-end {
    margin: 3em 0 1em;
    font-family: var(--sans);
    font-size: 1rem;
    break-inside: avoid;
  }
  .next {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 4px 12px;
    align-items: center;
    padding: 20px 22px;
    border: 1.5px solid var(--line);
    border-radius: 20px;
    background: var(--card);
    color: inherit;
    text-align: left;
    text-decoration: none;
  }
  .next span { color: var(--muted); font-size: 0.85rem; letter-spacing: 0.08em; text-transform: uppercase; }
  .next strong { grid-column: 1; font: 500 1.3rem/1.25 var(--serif); }
  .next :global(svg) { grid-row: 1 / 3; grid-column: 2; color: var(--accent); }
  .the-end { text-align: center; font: italic 1.4rem var(--serif); color: var(--muted); }

  /* ---- tap (paged) mode ---- */
  .paged .chapter {
    position: fixed;
    top: 0;
    left: 0;
    bottom: calc(env(safe-area-inset-bottom) + 76px);
    max-width: none;
    margin: 0;
    box-sizing: border-box;
    padding-top: calc(env(safe-area-inset-top) + 28px);
    padding-bottom: 12px;
    /* Height of one page's text area; the book's opening page sizes its cover from it. */
    --page-h: calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 116px);
    column-fill: auto;
    overflow: hidden;
    touch-action: pan-y pinch-zoom;
  }
  .paged .chapter-head { padding-top: 0; }
  .paged :global(.prose img) { max-height: calc(100dvh - 160px); object-fit: contain; }

  /* ---- floating pill (top right) ---- */
  .pill {
    position: fixed;
    top: calc(env(safe-area-inset-top) + 10px);
    right: 10px;
    z-index: 20;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 6px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--bg) 88%, transparent);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    border: 1px solid var(--line);
    box-shadow: 0 6px 20px -12px rgb(0 0 0 / 0.35);
  }
  .pill.hidden { visibility: hidden; }
  .pill button, .pill .back {
    width: 48px;
    height: 48px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--accent);
  }
  .pill .aa { color: var(--fg); font: 400 1.45rem var(--sans); }

  /* ---- bottom bar ---- */
  .bar {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 20;
    background: color-mix(in srgb, var(--bg) 94%, transparent);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    border-top: 1px solid var(--line);
    padding: 0 18px calc(env(safe-area-inset-bottom) + 10px);
  }
  .bar.hidden { visibility: hidden; }
  .info { display: flex; align-items: center; gap: 12px; }
  .where {
    flex: 1;
    min-width: 0;
    display: grid;
    gap: 2px;
    padding: 12px 0 8px;
    text-align: left;
    background: none;
    border: 0;
  }
  .where .t {
    font: 1.05rem var(--serif);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .where .s { font-size: 0.8rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .track { height: 3px; border-radius: 2px; background: var(--line); overflow: hidden; }
  .fill { height: 100%; background: var(--accent); border-radius: 2px; }

  /* ---- selection toolbar ---- */
  .tool {
    position: fixed;
    z-index: 30;
    transform: translateX(-50%);
    display: flex;
    gap: 4px;
    padding: 5px;
    border-radius: 14px;
    background: var(--fg);
    color: var(--bg);
    box-shadow: 0 10px 30px -10px rgb(0 0 0 / 0.5);
  }
  .tool button {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px 12px;
    border: 0;
    border-radius: 10px;
    background: none;
    color: inherit;
    font-size: 0.95rem;
    white-space: nowrap;
  }

  /* ---- appearance drawer ---- */
  .scrim { position: fixed; inset: 0; z-index: 40; background: rgb(0 0 0 / 0.25); }
  .drawer {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 41;
    max-height: 85dvh;
    overflow-y: auto;
    padding: 8px 20px calc(env(safe-area-inset-bottom) + 24px);
    border-radius: 24px 24px 0 0;
    background: var(--bg);
    box-shadow: 0 -10px 40px -20px rgb(0 0 0 / 0.5);
  }
  .grip {
    display: block;
    width: 72px;
    height: 24px;
    margin: 0 auto 4px;
    border: 0;
    background: linear-gradient(var(--line), var(--line)) center / 40px 4px no-repeat;
  }
</style>
