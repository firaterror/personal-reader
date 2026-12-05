<script lang="ts">
  // A full-screen panel with a big serif title and a Close button.
  import type { Snippet } from 'svelte'
  import Icon from './Icon.svelte'

  let {
    title,
    onclose,
    onback,
    children,
  }: { title: string; onclose: () => void; onback?: () => void; children: Snippet } = $props()

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') onclose()
  }
</script>

<svelte:window {onkeydown} />

<div class="sheet" role="dialog" aria-modal="true" aria-label={title}>
  <header>
    {#if onback}
      <button class="back" onclick={onback} aria-label="Back"><Icon name="chevronLeft" /></button>
    {/if}
    <h2>{title}</h2>
    <button class="close" onclick={onclose}><Icon name="close" size={20} /> Close</button>
  </header>
  <div class="body">
    {@render children()}
  </div>
</div>

<style>
  .sheet {
    position: fixed;
    inset: 0;
    z-index: 50;
    background: var(--bg);
    display: flex;
    flex-direction: column;
    animation: rise 0.22s ease-out;
  }
  @keyframes rise {
    from { transform: translateY(16px); opacity: 0; }
  }
  header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: calc(env(safe-area-inset-top) + 18px) 20px 18px;
    border-bottom: 1px solid var(--line);
  }
  h2 {
    flex: 1;
    margin: 0;
    font: 500 1.75rem/1.2 var(--serif);
    letter-spacing: -0.02em;
  }
  .close {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 14px;
    border-radius: 12px;
    background: none;
    border: 0;
    font-size: 1rem;
  }
  .close:hover, .close:focus-visible { background: var(--surface); }
  .back {
    border: 0;
    background: none;
    padding: 8px 4px;
    margin-left: -8px;
  }
  .body {
    flex: 1;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 12px 20px calc(env(safe-area-inset-bottom) + 32px);
  }
</style>
