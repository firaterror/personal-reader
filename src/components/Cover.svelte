<script lang="ts">
  // A book cover: the real image if there is one, otherwise a generated one.
  import type { BookMeta } from '../lib/types'

  let { meta, url }: { meta: Pick<BookMeta, 'title' | 'author' | 'id'>; url: string | null } = $props()

  const palettes = [
    ['#7a4520', '#f6e9d8'], ['#2f4a3a', '#e7efe4'], ['#3a3f63', '#e8e9f4'], ['#6b2737', '#f6e4e7'],
    ['#4a3b2a', '#efe6d6'], ['#24525e', '#e1eff2'], ['#5b4a7a', '#ece6f5'], ['#2b2b2b', '#efede8'],
  ]
  const colors = $derived(palettes[parseInt(meta.id.slice(0, 4), 16) % palettes.length])
</script>

{#if url}
  <img class="cover" src={url} alt="Cover of {meta.title}" />
{:else}
  <div class="cover generated" style="--ink:{colors[0]};--paper:{colors[1]}">
    <span class="rule"></span>
    <span class="title">{meta.title}</span>
    {#if meta.author}<span class="by">{meta.author}</span>{/if}
    <span class="rule"></span>
  </div>
{/if}

<style>
  .cover {
    display: block;
    width: 100%;
    aspect-ratio: 2 / 3;
    object-fit: cover;
    border-radius: 14px;
    background: var(--card);
    box-shadow: 0 1px 0 var(--line), 0 12px 32px -18px rgb(0 0 0 / 0.45);
  }
  .generated {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: 12%;
    padding: 14% 12%;
    background: var(--paper);
    color: var(--ink);
    text-align: center;
    overflow: hidden;
    container-type: inline-size;
  }
  .title {
    font: 600 13cqi / 1.1 var(--serif);
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 5;
    line-clamp: 5;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .by { font: 7.5cqi var(--sans); opacity: 0.8; }
  .rule { width: 60%; height: 3px; background: currentColor; border-radius: 2px; }
</style>
