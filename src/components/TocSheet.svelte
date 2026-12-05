<script lang="ts">
  // "Inside this book": the chapter list, with the current chapter's sections.
  import type { Chapter } from '../lib/types'
  import Sheet from './Sheet.svelte'

  let {
    chapters,
    current,
    onpick,
    onclose,
  }: {
    chapters: Chapter[]
    current: number
    onpick: (chapter: number, anchor?: string) => void
    onclose: () => void
  } = $props()

  const pad = (n: number) => String(n).padStart(2, '0')

  function scrollToCurrent(node: HTMLElement) {
    node.scrollIntoView({ block: 'center' })
  }
</script>

<Sheet title="Inside this book" {onclose}>
  <ol class="toc">
    {#each chapters as ch, i}
      <li>
        {#if i === current}
          <button class="chapter current" use:scrollToCurrent onclick={() => onpick(i)}>
            <span class="num">{pad(i + 1)}</span>
            <span class="title">{ch.title}</span>
            <span class="dot" aria-label="You are here">·</span>
          </button>
          {#if ch.sections.length}
            <ul>
              {#each ch.sections as s}
                <li><button class="section" onclick={() => onpick(i, s.anchor)}>{s.title}</button></li>
              {/each}
            </ul>
          {/if}
        {:else}
          <button class="chapter" onclick={() => onpick(i)}>
            <span class="num">{pad(i + 1)}</span>
            <span class="title">{ch.title}</span>
          </button>
        {/if}
      </li>
    {/each}
  </ol>
</Sheet>

<style>
  .toc, ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .toc > li { border-bottom: 1px solid var(--line); }
  button {
    width: 100%;
    display: flex;
    align-items: baseline;
    gap: 18px;
    text-align: left;
    background: none;
    border: 0;
    border-radius: 6px;
  }
  .chapter { padding: 22px 0; font-size: 1.15rem; }
  .num {
    flex: none;
    width: 1.6em;
    color: var(--muted);
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
  }
  .current .title { color: var(--accent); font-weight: 600; }
  .dot { color: var(--accent); font-weight: 900; }
  ul { padding-bottom: 12px; }
  .section {
    padding: 14px 0 14px calc(1.6em + 24px);
    color: var(--muted);
    font-size: 1.05rem;
  }
  .section:hover, .section:focus-visible { background: var(--surface); }
</style>
