<script lang="ts">
  // "Your bookshelf": the featured book first, then every book on this device
  // by most recent activity, then a book-sized tile for adding another.
  import { onDestroy, onMount } from 'svelte'
  import { download, exportLibrary, restoreLibrary } from '../lib/backup'
  import * as store from '../lib/db'
  import { ensureFeatured } from '../lib/featured'
  import { ACCEPT, importBook } from '../lib/importer'
  import type { BookMeta, Progress } from '../lib/types'
  import Cover from './Cover.svelte'
  import Icon from './Icon.svelte'
  import ShareSheet from './ShareSheet.svelte'

  let books = $state.raw<BookMeta[]>([])
  let progress = $state.raw<Record<string, Progress>>({})
  let covers = $state.raw<Record<string, string>>({})
  let loaded = $state(false)
  let busy = $state('')
  let message = $state<{ text: string; error?: boolean } | null>(null)
  let menu = $state(false)
  let bookMenu = $state<BookMeta | null>(null)
  let sharing = $state<BookMeta | null>(null)
  let persisted = $state<boolean | null>(null)
  let fileInput: HTMLInputElement
  let backupInput: HTMLInputElement

  async function refresh() {
    const [list, prog] = await Promise.all([store.listBooks(), store.allProgress()])
    const urls: Record<string, string> = {}
    for (const b of list) {
      const old = covers[b.id]
      if (old) urls[b.id] = old
      else if (b.cover) {
        const blob = await store.getAsset(b.id, b.cover)
        if (blob) urls[b.id] = URL.createObjectURL(blob)
      }
    }
    for (const [id, url] of Object.entries(covers)) if (!urls[id]) URL.revokeObjectURL(url)
    books = [...list.filter((b) => b.featured), ...list.filter((b) => !b.featured)]
    covers = urls
    progress = Object.fromEntries(prog.map((p) => [p.bookId, p]))
    loaded = true
  }

  onMount(async () => {
    document.title = 'Paperback'
    await refresh()
    persisted = (await navigator.storage?.persisted?.()) ?? null
    try {
      if (!books.some((b) => b.featured)) busy = 'Setting up your shelf…'
      if (await ensureFeatured()) await refresh()
    } catch (e) {
      console.error('Featured book failed to load', e)
    }
    busy = ''
  })
  onDestroy(() => Object.values(covers).forEach((u) => URL.revokeObjectURL(u)))

  function flash(text: string, error = false) {
    message = { text, error }
    setTimeout(() => message?.text === text && (message = null), error ? 8000 : 4000)
  }

  async function addFiles(files: FileList | null) {
    if (!files?.length) return
    // A library backup chosen through "Add a book": restore it instead.
    if (files.length === 1 && /\.zip$/i.test(files[0].name)) {
      const file = files[0] // grab it before clearing the input empties the list
      fileInput.value = ''
      return restore(file)
    }
    const existing = new Set(books.map((b) => b.id))
    let added = 0
    const failures: string[] = []
    for (const file of Array.from(files)) {
      busy = `Adding “${file.name}”…`
      try {
        const bytes = new Uint8Array(await file.arrayBuffer())
        const result = await importBook(file.name, bytes)
        if (existing.has(result.meta.id)) {
          failures.push(`“${result.meta.title}” is already on your shelf.`)
          continue
        }
        await store.saveBook(result, { name: file.name, blob: file })
        existing.add(result.meta.id)
        added++
      } catch (e) {
        console.error(e)
        failures.push(`${file.name}: ${(e as Error).message}`)
      }
    }
    busy = ''
    fileInput.value = ''
    if (added) persisted = await store.requestPersistence()
    await refresh()
    if (failures.length) flash(failures.join(' '), true)
    else if (added) flash(added === 1 ? 'Book added.' : `${added} books added.`)
  }

  async function backup() {
    menu = false
    busy = 'Packing your library…'
    try {
      const { blob, count } = await exportLibrary()
      download(blob, `paperback-library-${new Date().toISOString().slice(0, 10)}.zip`)
      flash(`Backup of ${count} book${count === 1 ? '' : 's'} saved to your downloads.`)
    } catch (e) {
      flash((e as Error).message, true)
    }
    busy = ''
  }

  async function restore(file: File | undefined) {
    if (!file) return
    menu = false
    busy = 'Restoring…'
    try {
      const n = await restoreLibrary(new Uint8Array(await file.arrayBuffer()), (m) => (busy = m))
      await refresh()
      flash(n ? `Restored ${n} book${n === 1 ? '' : 's'}.` : 'Everything in that backup is already here. Progress and highlights were merged.')
    } catch (e) {
      flash((e as Error).message, true)
    }
    busy = ''
    backupInput.value = ''
  }

  async function remove(book: BookMeta) {
    bookMenu = null
    if (!confirm(`Remove “${book.title}” from this device? Your highlights in it will be deleted too.`)) return
    await store.deleteBook(book.id)
    await refresh()
  }

  async function downloadOriginal(book: BookMeta) {
    bookMenu = null
    const f = await store.getFile(book.id)
    if (f) download(f.blob, f.name)
  }

  function status(b: BookMeta) {
    const p = progress[b.id]
    if (!p) return 'New'
    if (p.percent >= 0.985) return 'Finished'
    return `Reading · ${Math.max(1, Math.round(p.percent * 100))}%`
  }

  async function storageText() {
    const est = await navigator.storage?.estimate?.()
    if (!est?.usage) return ''
    return `${(est.usage / 1024 / 1024).toFixed(1)} MB used on this device`
  }
</script>

<main class="shelf">
  <header>
    <h1>Bookshelf</h1>
    <button class="more" aria-label="Library options" onclick={() => (menu = true)}><Icon name="more" size={26} /></button>
  </header>
  <input bind:this={fileInput} type="file" accept={ACCEPT} multiple hidden onchange={(e) => addFiles(e.currentTarget.files)} />
  <input bind:this={backupInput} type="file" accept=".zip,application/zip" hidden onchange={(e) => restore(e.currentTarget.files?.[0])} />

  {#if busy}<p class="status">{busy}</p>{/if}


  <ul class="grid">
    {#each books as b (b.id)}
      <li>
        <a class="book" href="#/read/{b.id}">
          <Cover meta={b} url={covers[b.id] ?? null} />
          <strong>{b.title}</strong>
          {#if b.author}<span class="author">{b.author}</span>{/if}
        </a>
        <div class="meta">
          <span class="status-line" class:done={status(b) === 'Finished'}>{status(b)}</span>
          <button aria-label="Options for {b.title}" onclick={() => (bookMenu = b)}><Icon name="more" size={20} /></button>
        </div>
        {#if progress[b.id]}
          <div class="track"><div class="fill" style="width:{progress[b.id].percent * 100}%"></div></div>
        {/if}
      </li>
    {/each}
    {#if loaded}
      <li>
        <button class="add-tile" onclick={() => fileInput.click()} disabled={!!busy} aria-label="Add a book">
          <span class="slot"><Icon name="plus" size={44} /></span>
          <strong>{busy ? 'Working…' : 'Add a book'}</strong>
          <span class="author">EPUB, text, Markdown</span>
        </button>
      </li>
    {/if}
  </ul>

  {#if loaded && !books.length && !busy}
    <p class="hint">
      Free, legal EPUBs: <a href="https://standardebooks.org/ebooks" target="_blank" rel="noopener">Standard Ebooks</a>
      and <a href="https://www.gutenberg.org/" target="_blank" rel="noopener">Project Gutenberg</a>.
      Download one on your phone, then tap <strong>Add a book</strong>.
    </p>
  {/if}

  <footer class="credit"><a href="https://firat.run" target="_blank" rel="noopener">firat.run</a></footer>
</main>

{#if message}
  <div class="toast" class:error={message.error} role="status">{message.text}</div>
{/if}

{#if menu || bookMenu}
  <div class="scrim" onclick={() => ((menu = false), (bookMenu = null))} aria-hidden="true"></div>
  <div class="actions" role="dialog">
    <div class="grip"></div>
    {#if bookMenu}
      {@const b = bookMenu}
      <p class="actions-title">{b.title}</p>
      <a class="action" href="#/read/{b.id}"><Icon name="book" /> Open</a>
      <button class="action" onclick={() => ((sharing = b), (bookMenu = null))}><Icon name="share" /> Share</button>
      <button class="action" onclick={() => downloadOriginal(b)}><Icon name="download" /> Save the original file</button>
      {#if !b.featured}
        <button class="action danger" onclick={() => remove(b)}><Icon name="trash" /> Remove from this device</button>
      {/if}
    {:else}
      <p class="actions-title">Library</p>
      <button class="action" onclick={backup} disabled={!books.length}><Icon name="download" /> Back up library (.zip)</button>
      <button class="action" onclick={() => backupInput.click()}><Icon name="upload" /> Restore from a backup</button>
      <p class="note">
        Your books are stored only on this device, inside the browser.
        {#if persisted}They’re protected from automatic clean-up.{:else}Back up now and then. Clearing site data would remove them.{/if}
        {#await storageText() then t}{#if t}<br />{t}.{/if}{/await}
      </p>
    {/if}
  </div>
{/if}

{#if sharing}
  <ShareSheet meta={sharing} progress={progress[sharing.id] ?? null} onclose={() => (sharing = null)} />
{/if}

<style>
  .shelf {
    box-sizing: border-box;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    max-width: 960px;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + 24px) 20px calc(env(safe-area-inset-bottom) + 20px);
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-bottom: 1px solid var(--line);
    margin: 0 -20px 28px;
    padding: 8px 12px 22px 20px;
  }
  h1 { margin: 0; font: 500 2rem/1.2 var(--serif); letter-spacing: -0.02em; }
  .more { border: 0; background: none; padding: 8px; color: var(--fg); }
  .status { color: var(--muted); margin: -12px 0 20px; }
  .more { margin-right: -4px; }
  .grid {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 32px 20px;
  }
  .book { display: grid; gap: 6px; color: inherit; text-decoration: none; }
  .book strong { margin-top: 10px; font: 600 1.15rem/1.25 var(--serif); }
  .author { color: var(--muted); font-size: 0.95rem; }
  .meta { display: flex; align-items: center; justify-content: space-between; margin-top: 2px; }
  .status-line { font-size: 0.85rem; letter-spacing: 0.06em; color: var(--muted); }
  .status-line.done { color: var(--accent); }
  .meta button { border: 0; background: none; color: var(--muted); padding: 6px; margin-right: -6px; }
  .track { height: 3px; margin-top: 6px; border-radius: 2px; background: var(--line); overflow: hidden; }
  .fill { height: 100%; background: var(--accent); }
  .add-tile {
    width: 100%;
    display: grid;
    gap: 6px;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
    font: inherit;
  }
  .slot {
    display: grid;
    place-items: center;
    aspect-ratio: 2 / 3;
    border: 2px dashed var(--line-strong);
    border-radius: 14px;
    color: var(--muted);
    background: color-mix(in srgb, var(--surface) 55%, transparent);
    box-shadow: inset 0 2px 14px -6px rgb(0 0 0 / 0.25), 0 12px 32px -20px rgb(0 0 0 / 0.45);
  }
  .add-tile strong { margin-top: 10px; font: 600 1.15rem/1.25 var(--serif); }
  .add-tile:hover .slot, .add-tile:focus-visible .slot { border-color: var(--accent); color: var(--accent); }
  .add-tile:disabled { opacity: 0.6; }
  .hint { max-width: 34rem; margin-top: 36px; color: var(--muted); line-height: 1.6; }
  .hint a { color: var(--accent); }
  /* A quiet signature at the very bottom of the shelf. */
  .credit { margin-top: auto; padding-top: 56px; text-align: left; }
  .credit a {
    font-size: 0.7rem;
    letter-spacing: 0.06em;
    color: var(--muted);
    opacity: 0.4;
    text-decoration: none;
  }
  .credit a:hover, .credit a:focus-visible { opacity: 1; }
  .toast {
    position: fixed;
    left: 50%;
    bottom: calc(env(safe-area-inset-bottom) + 20px);
    transform: translateX(-50%);
    z-index: 60;
    width: max-content;
    max-width: calc(100vw - 40px);
    padding: 14px 18px;
    border-radius: 14px;
    background: var(--fg);
    color: var(--bg);
    line-height: 1.4;
    box-shadow: 0 10px 30px -10px rgb(0 0 0 / 0.5);
  }
  .toast.error { background: #8a2a1e; color: #fff; }
  .scrim { position: fixed; inset: 0; z-index: 40; background: rgb(0 0 0 / 0.25); }
  .actions {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 41;
    padding: 8px 16px calc(env(safe-area-inset-bottom) + 20px);
    border-radius: 24px 24px 0 0;
    background: var(--bg);
    max-width: 560px;
    margin: 0 auto;
  }
  .grip { width: 40px; height: 4px; border-radius: 2px; background: var(--line); margin: 4px auto 8px; }
  .actions-title { font: 500 1.2rem var(--serif); margin: 8px 8px 12px; }
  .action {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 16px 8px;
    border: 0;
    border-radius: 12px;
    background: none;
    color: inherit;
    font-size: 1.05rem;
    text-decoration: none;
  }
  .action:hover, .action:focus-visible { background: var(--surface); }
  .action:disabled { opacity: 0.5; }
  .danger { color: #b3402f; }
  .note { color: var(--muted); font-size: 0.9rem; line-height: 1.5; margin: 12px 8px 0; }
</style>
