<script lang="ts">
  // "Reader controls": search, saved passages, listening and reading settings.
  import { settings } from '../lib/settings.svelte'
  import { speaker, ttsSupported } from '../lib/tts.svelte'
  import type { BookMeta, Chapter, Highlight } from '../lib/types'
  import Cover from './Cover.svelte'
  import Icon from './Icon.svelte'
  import Sheet from './Sheet.svelte'

  let {
    meta,
    coverUrl,
    chapters,
    highlights,
    onjump,
    onremove,
    onclose,
  }: {
    meta: BookMeta
    coverUrl: string | null
    chapters: Chapter[]
    highlights: Highlight[]
    onjump: (chapter: number, block: string) => void
    onremove: (id: string) => void
    onclose: () => void
  } = $props()

  type View = 'main' | 'search' | 'saved' | 'listen'
  let view = $state<View>('main')
  const titles: Record<View, string> = {
    main: 'Reader controls',
    search: 'Search this book',
    saved: 'Saved passages',
    listen: 'Listening settings',
  }

  // ---- search -------------------------------------------------------------
  let query = $state('')
  let index: { chapter: number; block: string; text: string; lower: string }[] | null = null
  function buildIndex() {
    const parser = new DOMParser()
    index = []
    chapters.forEach((ch, i) => {
      const doc = parser.parseFromString(ch.html, 'text/html')
      for (const el of Array.from(doc.querySelectorAll<HTMLElement>('[data-b]'))) {
        const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
        if (text) index!.push({ chapter: i, block: el.dataset.b!, text, lower: text.toLocaleLowerCase() })
      }
    })
  }
  const results = $derived.by(() => {
    const q = query.trim().toLocaleLowerCase()
    if (q.length < 2) return []
    if (!index) buildIndex()
    const out: { chapter: number; block: string; before: string; match: string; after: string }[] = []
    for (const item of index!) {
      const at = item.lower.indexOf(q)
      if (at < 0) continue
      const start = Math.max(0, at - 60)
      out.push({
        chapter: item.chapter,
        block: item.block,
        before: (start > 0 ? '…' : '') + item.text.slice(start, at),
        match: item.text.slice(at, at + q.length),
        after: item.text.slice(at + q.length, at + q.length + 90) + '…',
      })
      if (out.length >= 150) break
    }
    return out
  })

  // ---- listening ----------------------------------------------------------
  const lang = $derived(meta.language.split('-')[0].toLowerCase())
  let allVoices = $state(false)
  const voices = $derived(
    speaker.voices
      .filter((v) => allVoices || v.lang.toLowerCase().startsWith(lang))
      .sort((a, b) => a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name)),
  )
  function preview() {
    if (!ttsSupported) return
    speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(chapters[0]?.title ? `This is how ${meta.title} will sound.` : 'This is how your books will sound.')
    const v = speaker.voices.find((x) => x.voiceURI === settings.voice)
    if (v) { u.voice = v; u.lang = v.lang } else u.lang = meta.language
    u.rate = settings.rate
    speechSynthesis.speak(u)
  }

  const fmtDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
</script>

<Sheet title={titles[view]} {onclose} onback={view === 'main' ? undefined : () => (view = 'main')}>
  {#if view === 'main'}
    <a class="book-card" href="#/">
      <div class="thumb"><Cover {meta} url={coverUrl} /></div>
      <div>
        <strong>{meta.title}</strong>
        <span>Back to your bookshelf</span>
      </div>
      <Icon name="chevronRight" />
    </a>

    <h3>This book</h3>
    <button class="row" onclick={() => (view = 'search')}>Search this book <Icon name="chevronRight" /></button>
    <button class="row" onclick={() => (view = 'saved')}>
      Saved passages {#if highlights.length}<span class="count">{highlights.length}</span>{/if}
      <Icon name="chevronRight" />
    </button>

    <h3>Listen</h3>
    <button class="row" onclick={() => (view = 'listen')}>Listening settings <Icon name="chevronRight" /></button>

    <hr />
    <h3>Reading</h3>
    <div class="mode">
      <span>Reading mode</span>
      <div class="seg">
        <button class:on={settings.mode === 'scroll'} onclick={() => (settings.mode = 'scroll')}>Scroll</button>
        <button class:on={settings.mode === 'tap'} onclick={() => (settings.mode = 'tap')}>Tap</button>
      </div>
    </div>
    <p class="hint">
      {settings.mode === 'scroll'
        ? 'Scroll down through each chapter, like a web page.'
        : 'Tap the right edge or swipe left to turn the page. Tap the middle to show or hide the controls.'}
    </p>
    <label class="check">
      Show page numbers in Tap mode
      <input type="checkbox" bind:checked={settings.pageNumbers} />
    </label>
  {:else if view === 'search'}
    <!-- svelte-ignore a11y_autofocus -->
    <input class="search" type="search" placeholder="Search for a word or phrase" bind:value={query} autofocus />
    {#if query.trim().length >= 2}
      <p class="hint">{results.length >= 150 ? '150+ results' : `${results.length} result${results.length === 1 ? '' : 's'}`}</p>
    {/if}
    <ul class="results">
      {#each results as r}
        <li>
          <button onclick={() => onjump(r.chapter, r.block)}>
            <span class="where">{chapters[r.chapter].title}</span>
            <span class="snippet">{r.before}<mark>{r.match}</mark>{r.after}</span>
          </button>
        </li>
      {/each}
    </ul>
  {:else if view === 'saved'}
    {#if !highlights.length}
      <p class="empty">Select some text while reading and tap <strong>Highlight</strong> to save a passage here.</p>
    {/if}
    <ul class="results">
      {#each highlights as h (h.id)}
        <li class="saved">
          <button onclick={() => onjump(h.chapter, h.startBlock)}>
            <span class="where">{chapters[h.chapter]?.title} · {fmtDate(h.createdAt)}</span>
            <span class="quote">{h.text}</span>
          </button>
          <button class="remove" aria-label="Remove passage" onclick={() => onremove(h.id)}><Icon name="trash" size={20} /></button>
        </li>
      {/each}
    </ul>
  {:else if view === 'listen'}
    {#if !ttsSupported}
      <p class="empty">This browser can’t read aloud.</p>
    {:else}
      <label class="field">
        <span>Speed <em>{settings.rate.toFixed(2).replace(/\.?0+$/, '')}×</em></span>
        <input type="range" min="0.5" max="2" step="0.05" bind:value={settings.rate} onchange={() => speaker.restart()} />
      </label>
      <label class="field">
        <span>Voice</span>
        <select bind:value={settings.voice} onchange={() => speaker.restart()}>
          <option value="">Default voice</option>
          {#each voices as v}
            <option value={v.voiceURI}>{v.name} ({v.lang})</option>
          {/each}
        </select>
      </label>
      <label class="check">
        Show voices for all languages
        <input type="checkbox" bind:checked={allVoices} />
      </label>
      <button class="preview" onclick={preview}><Icon name="play" size={14} /> Try this voice</button>
      <p class="hint">
        Voices come from your phone. On Android you can install better ones in Settings › Text-to-speech.
        The screen stays on while listening, since most phones stop speech when the screen locks.
      </p>
    {/if}
  {/if}
</Sheet>

<style>
  .book-card {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 16px;
    margin: 8px 0 20px;
    border: 1.5px solid var(--line);
    border-radius: 22px;
    background: var(--card);
    color: inherit;
    text-decoration: none;
  }
  .book-card > div:nth-child(2) { flex: 1; display: grid; gap: 4px; min-width: 0; }
  .book-card strong { font: 500 1.35rem/1.2 var(--serif); }
  .book-card span { color: var(--muted); }
  .thumb { width: 56px; flex: none; }
  .thumb :global(.cover) { border-radius: 6px; }
  h3 {
    margin: 24px 6px 6px;
    font-size: 0.85rem;
    font-weight: 500;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--muted);
  }
  hr { border: 0; border-top: 1px solid var(--line); margin: 24px 0 0; }
  .row {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 18px 8px;
    background: none;
    border: 0;
    font-size: 1.15rem;
    text-align: left;
  }
  .row :global(svg) { margin-left: auto; color: var(--muted); }
  .row:hover, .row:focus-visible { background: var(--surface); border-radius: 10px; }
  .count {
    font-size: 0.85rem;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--surface);
    color: var(--muted);
  }
  .mode { display: flex; align-items: center; justify-content: space-between; padding: 8px 6px; font-size: 1.15rem; }
  .seg { display: flex; gap: 8px; }
  .seg button {
    padding: 10px 20px;
    border-radius: 999px;
    border: 1.5px solid var(--line);
    background: none;
    font-size: 1.05rem;
  }
  .seg button.on { background: var(--accent); border-color: var(--accent); color: var(--accent-fg); }
  .hint { color: var(--muted); margin: 10px 6px; line-height: 1.5; }
  .check {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 6px;
    font-size: 1.05rem;
  }
  .check input { width: 22px; height: 22px; accent-color: var(--accent); }
  .search {
    width: 100%;
    box-sizing: border-box;
    padding: 14px 18px;
    border-radius: 14px;
    border: 1.5px solid var(--line);
    background: var(--card);
    color: inherit;
    font-size: 1.1rem;
    margin-top: 8px;
  }
  .results { list-style: none; margin: 0; padding: 0; }
  .results li { border-bottom: 1px solid var(--line); }
  .results button {
    display: grid;
    gap: 6px;
    width: 100%;
    padding: 16px 4px;
    text-align: left;
    background: none;
    border: 0;
  }
  .where { color: var(--muted); font-size: 0.85rem; }
  .snippet, .quote { font: 1.05rem/1.5 var(--serif); }
  .quote {
    border-left: 3px solid var(--mark-strong);
    padding-left: 12px;
    display: -webkit-box;
    -webkit-line-clamp: 5;
    line-clamp: 5;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  mark { background: var(--mark); color: inherit; border-radius: 3px; }
  .saved { display: flex; align-items: center; }
  .saved .remove { width: auto; padding: 12px; color: var(--muted); }
  .empty { color: var(--muted); line-height: 1.6; margin: 24px 6px; }
  .field { display: grid; gap: 10px; padding: 14px 6px; font-size: 1.05rem; }
  .field span { display: flex; justify-content: space-between; }
  .field em { font-style: normal; color: var(--muted); }
  select {
    padding: 12px;
    border-radius: 12px;
    border: 1.5px solid var(--line);
    background: var(--card);
    color: inherit;
    font-size: 1rem;
  }
  .preview {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin: 8px 6px;
    padding: 10px 20px;
    border-radius: 999px;
    border: 1.5px solid var(--accent);
    color: var(--accent);
    background: none;
  }
</style>
