<script lang="ts">
  // "Your bookshelf": every book on this device, newest activity first.
  import { onDestroy, onMount } from 'svelte'
  import { download, exportLibrary, restoreLibrary } from '../lib/backup'
  import * as store from '../lib/db'
  import { ACCEPT, importBook } from '../lib/importer'
  import type { BookMeta, Progress } from '../lib/types'
  import Cover from './Cover.svelte'
  import Icon from './Icon.svelte'

  let books = $state.raw<BookMeta[]>([])
  let progress = $state.raw<Record<string, Progress>>({})
  let covers = $state.raw<Record<string, string>>({})
  let loaded = $state(false)
  let busy = $state('')
  let message = $state<{ text: string; error?: boolean } | null>(null)
  let menu = $state(false)
  let bookMenu = $state<BookMeta | null>(null)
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
    books = list
    covers = urls
    progress = Object.fromEntries(prog.map((p) => [p.bookId, p]))
    loaded = true
  }

  onMount(async () => {
    document.title = 'Paperback'
    await refresh()
    persisted = (await navigator.storage?.persisted?.()) ?? null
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
    <h1>Your bookshelf</h1>
  </header>

  <div class="toolbar">
    <button class="add" onclick={() => fileInput.click()} disabled={!!busy}><Icon name="plus" size={20} /> Add a book</button>
    <button class="more" aria-label="Library options" onclick={() => (menu = true)}><Icon name="more" size={26} /></button>
  </div>
  <input bind:this={fileInput} type="file" accept={ACCEPT} multiple hidden onchange={(e) => addFiles(e.currentTarget.files)} />
  <input bind:this={backupInput} type="file" accept=".zip,application/zip" hidden onchange={(e) => restore(e.currentTarget.files?.[0])} />

  {#if busy}<p class="status">{busy}</p>{/if}

  {#if loaded && !books.length}
    <section class="empty">
      <h2>Your shelf is empty</h2>
      <p>Add an <strong>EPUB</strong> file to start reading. EPUBs reflow to fit your screen, so they read best. Plain text, Markdown and HTML files work too.</p>
      <p>Good places for free, legal EPUBs:</p>
      <ul>
        <li><a href="https://standardebooks.org/ebooks" target="_blank" rel="noopener">Standard Ebooks</a>: beautifully formatted classics</li>
        <li><a href="https://www.gutenberg.org/" target="_blank" rel="noopener">Project Gutenberg</a>: 70,000+ public-domain books</li>
      </ul>
      <p>Download one on your phone, then tap <strong>Add a book</strong> and choose it.</p>
    </section>
  {/if}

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
  </ul>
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
      <button class="action" onclick={() => downloadOriginal(b)}><Icon name="download" /> Save the original file</button>
      <button class="action danger" onclick={() => remove(b)}><Icon name="trash" /> Remove from this device</button>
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

<style>
  .shelf {
    max-width: 960px;
    margin: 0 auto;
    padding: calc(env(safe-area-inset-top) + 24px) 20px calc(env(safe-area-inset-bottom) + 48px);
  }
  header { border-bottom: 1px solid var(--line); margin: 0 -20px; padding: 8px 20px 22px; }
  h1 { margin: 0; font: 500 2rem/1.2 var(--serif); letter-spacing: -0.02em; }
  .toolbar { display: flex; justify-content: space-between; align-items: center; margin: 24px 0 28px; }
  .add {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 14px 22px;
    border: 0;
    border-radius: 16px;
    background: var(--accent);
    color: var(--accent-fg);
    font-size: 1.1rem;
  }
  .add:disabled { opacity: 0.6; }
  .more { border: 0; background: none; padding: 8px; color: var(--fg); }
  .status { color: var(--muted); margin: -12px 0 20px; }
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
  .empty { max-width: 34rem; line-height: 1.6; }
  .empty h2 { font: 500 1.5rem var(--serif); margin: 0 0 8px; }
  .empty a { color: var(--accent); }
  .empty ul { padding-left: 1.2em; }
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
    animation: up 0.2s ease-out;
  }
  @keyframes up { from { transform: translateY(30%); opacity: 0; } }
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
