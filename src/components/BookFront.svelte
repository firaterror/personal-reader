<script lang="ts">
  // The opening of a book: title, author, cover and the appearance controls.
  import type { BookMeta } from '../lib/types'
  import Appearance from './Appearance.svelte'
  import Cover from './Cover.svelte'

  let {
    meta,
    coverUrl,
    paged,
    ontoc,
  }: { meta: BookMeta; coverUrl: string | null; paged: boolean; ontoc: () => void } = $props()
</script>

<header class="front" class:paged>
  <h1>{meta.title}</h1>
  {#if meta.author}<p class="author">{meta.author}</p>{/if}
  <button class="chapters" onclick={ontoc}>{meta.chapterCount} {meta.chapterCount === 1 ? 'chapter' : 'chapters'}</button>
  <div class="cover">
    <Cover {meta} url={coverUrl} />
  </div>
  {#if !paged}
    <div class="settings"><Appearance /></div>
  {/if}
</header>

<style>
  /* Title, chapters and cover are sized to fit one screen together, so in Tap
     mode the cover isn't pushed onto a second page. */
  .front {
    text-align: center;
    padding: calc(env(safe-area-inset-top) + clamp(24px, 7vh, 64px)) 0 40px;
    font-family: var(--sans);
    break-after: column;
  }
  h1 {
    margin: 0 auto;
    max-width: 85%;
    font: 500 clamp(2.4rem, 11vw, 3.6rem) / 1.05 var(--serif);
    letter-spacing: -0.03em;
    text-wrap: balance;
  }
  .author {
    margin: 14px 0 0;
    color: var(--muted);
    font: 1.25rem var(--serif);
  }
  .chapters {
    margin: clamp(10px, 2.5vh, 24px) 0 clamp(16px, 4vh, 36px);
    border: 0;
    background: none;
    color: var(--muted);
    font-size: 1rem;
    padding: 8px 12px;
  }
  .cover {
    /* 2:3 cover; its height is whatever the screen has left (about 300px goes to the rest). */
    width: max(140px, min(62%, 280px, calc((100dvh - 300px - env(safe-area-inset-top)) * 2 / 3)));
    margin: 0 auto;
  }
  /* Tap mode: everything must fit on the first page, whose height Reader sets as --page-h. */
  .paged { padding: 8px 0 0; }
  .paged .cover { width: max(120px, min(62%, 280px, calc((var(--page-h) - 230px) * 2 / 3))); }
  .settings {
    margin-top: 48px;
    text-align: left;
  }
</style>
