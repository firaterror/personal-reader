<script lang="ts">
  // The opening of a book: title, author, cover and the appearance controls.
  import type { BookMeta } from '../lib/types'
  import Appearance from './Appearance.svelte'
  import Cover from './Cover.svelte'
  import Icon from './Icon.svelte'

  let {
    meta,
    coverUrl,
    paged,
    onlisten,
    ontoc,
  }: { meta: BookMeta; coverUrl: string | null; paged: boolean; onlisten: () => void; ontoc: () => void } = $props()
</script>

<header class="front">
  <a class="shelf-link" href="#/"><Icon name="chevronLeft" size={18} /> Bookshelf</a>
  <h1>{meta.title}</h1>
  {#if meta.author}<p class="author">{meta.author}</p>{/if}
  <div class="actions">
    <button class="listen" onclick={onlisten}><Icon name="play" size={14} /> Listen</button>
    <button class="chapters" onclick={ontoc}>{meta.chapterCount} {meta.chapterCount === 1 ? 'chapter' : 'chapters'}</button>
  </div>
  <div class="cover">
    <Cover {meta} url={coverUrl} />
  </div>
  {#if !paged}
    <div class="settings"><Appearance /></div>
  {/if}
</header>

<style>
  .front {
    text-align: center;
    padding: calc(env(safe-area-inset-top) + 20px) 0 48px;
    font-family: var(--sans);
    break-after: column;
  }
  .shelf-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    float: left;
    color: var(--muted);
    text-decoration: none;
    font-size: 0.95rem;
    padding: 8px 14px 8px 8px;
    border: 1.5px solid var(--line);
    border-radius: 999px;
  }
  h1 {
    clear: both;
    margin: 0;
    padding-top: 72px;
    font: 500 clamp(2.4rem, 11vw, 3.6rem) / 1.05 var(--serif);
    letter-spacing: -0.03em;
    text-wrap: balance;
  }
  .author {
    margin: 14px 0 0;
    color: var(--muted);
    font: 1.25rem var(--serif);
  }
  .actions {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 14px;
    margin: 32px 0 44px;
  }
  .listen {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 12px 26px;
    border-radius: 999px;
    border: 1.5px solid var(--accent);
    background: none;
    color: var(--accent);
    font-size: 1.05rem;
  }
  .chapters {
    border: 0;
    background: none;
    font-size: 1.05rem;
    padding: 12px;
  }
  .cover {
    width: min(62%, 280px);
    margin: 0 auto;
  }
  .settings {
    margin-top: 48px;
    text-align: left;
  }
</style>
