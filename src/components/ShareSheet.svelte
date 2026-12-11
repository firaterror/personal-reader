<script lang="ts">
  // "Share": a preview of the share card, three boxes to switch between the
  // designs, and buttons to share or save the image.
  import { onDestroy, onMount } from 'svelte'
  import { download } from '../lib/backup'
  import * as store from '../lib/db'
  import { type CardData, type Design, loadFonts, loadImage, pickSentence, renderCard, swatches } from '../lib/sharecard'
  import type { BookMeta } from '../lib/types'
  import Icon from './Icon.svelte'
  import Sheet from './Sheet.svelte'

  let {
    meta,
    progress,
    quote = '',
    design: initial = 'cover',
    onclose,
  }: {
    meta: BookMeta
    progress: { chapter: number; percent: number } | null
    /** Text to quote, when sharing a passage. */
    quote?: string
    design?: Design
    onclose: () => void
  } = $props()

  const designs: { id: Design; name: string }[] = [
    { id: 'cover', name: 'Now reading' },
    { id: 'quote', name: 'Quote' },
    { id: 'progress', name: 'Progress' },
  ]

  // svelte-ignore state_referenced_locally
  let design = $state<Design>(initial)
  let data = $state.raw<CardData | null>(null)
  let colors = $state.raw<Record<Design, string> | null>(null)
  let files = $state.raw<Partial<Record<Design, { file: File; url: string }>>>({})
  let canShare = $state(false)
  let error = $state('')

  const current = $derived(files[design])
  const slug = $derived(meta.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'book')

  onMount(async () => {
    try {
      const [cover, icon, text] = await Promise.all([loadCover(), loadImage('./icons/icon-192.png'), findQuote(), loadFonts()])
      data = {
        title: meta.title,
        author: meta.author,
        id: meta.id,
        cover,
        icon,
        quote: text,
        progress: progress ? { ...progress, chapters: meta.chapterCount } : null,
        url: (location.host + location.pathname).replace(/\/(index\.html)?$/, ''),
      }
      colors = swatches(data)
      await render(design)
      const probe = new File([new Blob(['x'], { type: 'image/png' })], 'x.png', { type: 'image/png' })
      canShare = !!navigator.canShare?.({ files: [probe] })
    } catch (e) {
      console.error(e)
      error = 'Couldn’t make the image. Try again.'
    }
  })

  onDestroy(() => {
    for (const f of Object.values(files)) if (f) URL.revokeObjectURL(f.url)
  })

  async function loadCover() {
    if (!meta.cover) return null
    const blob = await store.getAsset(meta.id, meta.cover)
    if (!blob) return null
    try {
      return await createImageBitmap(blob)
    } catch {
      return loadImage(URL.createObjectURL(blob))
    }
  }

  /** The passage for the quote design: the one being shared, else the latest highlight, else a line from the book. */
  async function findQuote() {
    if (quote.trim()) return tidy(quote)
    const saved = await store.getHighlights(meta.id)
    if (saved.length) return tidy(saved[saved.length - 1].text)
    const content = await store.getContent(meta.id)
    if (content) {
      // Where the reader is, or else the longest chapter (usually the story, not the front matter).
      const longest = content.chapters.reduce((best, ch, i) => (ch.words > content.chapters[best].words ? i : best), 0)
      const order = progress && progress.chapter > 0 ? [progress.chapter, longest] : [longest]
      for (const i of order) {
        const s = content.chapters[i] && pickSentence(content.chapters[i].html)
        if (s) return s
      }
    }
    return meta.description.split(/(?<=[.!?])\s/)[0] || meta.title
  }

  /** One line of text; a passage that stops mid-sentence gets an ellipsis. */
  function tidy(text: string) {
    const t = text.replace(/\s+/g, ' ').trim()
    return /[.!?…"'”’)\]]$/.test(t) ? t : t.replace(/[,;:\-–—]+$/, '') + '…'
  }

  async function render(d: Design) {
    if (!data || files[d]) return
    const canvas = renderCard(d, data)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('toBlob failed')
    const file = new File([blob], `${slug}-${d}.png`, { type: 'image/png' })
    files = { ...files, [d]: { file, url: URL.createObjectURL(blob) } }
  }

  function pick(d: Design) {
    design = d
    render(d).catch((e) => {
      console.error(e)
      error = 'Couldn’t make the image. Try again.'
    })
  }

  async function share() {
    if (!current) return
    try {
      // Only the image: some apps (Instagram among them) drop the image when text comes with it.
      await navigator.share({ files: [current.file] })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') save()
    }
  }

  function save() {
    if (current) download(current.file, current.file.name)
  }
</script>

<Sheet title="Share" {onclose}>
  <div class="wrap">
    <div class="preview">
      {#if current}
        <img src={current.url} alt="{designs.find((x) => x.id === design)?.name} card for {meta.title}" />
      {:else}
        <div class="placeholder">{error || 'Making the image…'}</div>
      {/if}
    </div>

    <div class="boxes" role="radiogroup" aria-label="Card design">
      {#each designs as d (d.id)}
        <button
          role="radio"
          aria-checked={design === d.id}
          aria-label={d.name}
          title={d.name}
          class:on={design === d.id}
          style:background={colors?.[d.id] ?? 'var(--surface)'}
          onclick={() => pick(d.id)}
        ></button>
      {/each}
    </div>

    <div class="buttons">
      {#if canShare}
        <button class="primary" onclick={share} disabled={!current}><Icon name="share" size={20} /> Share</button>
      {/if}
      <button class:primary={!canShare} onclick={save} disabled={!current}><Icon name="download" size={20} /> Save image</button>
    </div>
  </div>
</Sheet>

<style>
  .wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 18px;
    padding-top: 8px;
  }
  .preview {
    /* Fit the whole 9:16 card on screen with room for the boxes and buttons. */
    height: min(calc(100dvh - 300px - env(safe-area-inset-top) - env(safe-area-inset-bottom)), 760px);
    min-height: 300px;
    aspect-ratio: 9 / 16;
    border-radius: 16px;
    overflow: hidden;
    background: var(--surface);
    box-shadow: 0 1px 0 var(--line), 0 18px 40px -20px rgb(0 0 0 / 0.5);
  }
  .preview img { display: block; width: 100%; height: 100%; }
  .placeholder {
    height: 100%;
    display: grid;
    place-items: center;
    padding: 20px;
    text-align: center;
    color: var(--muted);
  }
  .boxes { display: flex; gap: 12px; }
  .boxes button {
    width: 34px;
    height: 34px;
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: 8px;
  }
  .boxes button.on {
    outline: 2px solid var(--fg);
    outline-offset: 3px;
  }
  .buttons { display: flex; gap: 10px; width: 100%; max-width: 420px; }
  .buttons button {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 14px;
    border: 1px solid var(--line-strong);
    border-radius: 14px;
    background: none;
    color: inherit;
    font-size: 1rem;
  }
  .buttons .primary { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
  .buttons button:disabled { opacity: 0.5; }
</style>
