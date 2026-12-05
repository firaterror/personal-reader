<script lang="ts">
  // Theme, warm-light filter, font and text layout controls.
  import { FONTS, THEMES, settings, type Font } from '../lib/settings.svelte'
  import Icon from './Icon.svelte'

  let layoutOpen = $state(false)
  const clampSize = (n: number) => Math.min(34, Math.max(13, n))
</script>

<div class="appearance">
  <div class="warm-row">
    {#if settings.warm}
      <label class="warm-level">
        <span>Warmth</span>
        <input type="range" min="10" max="90" step="5" bind:value={settings.warmLevel} aria-label="Warmth" />
      </label>
    {/if}
    <button
      class="warm"
      class:on={settings.warm}
      aria-pressed={settings.warm}
      aria-label="Warm night colors"
      title="Warm night colors"
      onclick={() => (settings.warm = !settings.warm)}
    >
      <Icon name="lamp" size={26} />
    </button>
  </div>

  <div class="swatches">
    {#each THEMES as t}
      <button
        class="swatch"
        class:selected={settings.theme === t.id}
        style="--a:{t.fg};--b:{t.bg}"
        aria-label="{t.label} theme"
        aria-pressed={settings.theme === t.id}
        onclick={() => (settings.theme = t.id)}
      ></button>
    {/each}
  </div>

  <div class="fonts">
    {#each Object.entries(FONTS) as [id, f]}
      <button
        class="pill"
        class:selected={settings.font === id}
        style="font-family:{f.family}"
        aria-pressed={settings.font === id}
        onclick={() => (settings.font = id as Font)}>{f.label}</button
      >
    {/each}
  </div>

  <div class="size-row">
    <div class="stepper">
      <button aria-label="Decrease reading size" onclick={() => (settings.size = clampSize(settings.size - 1))}>–</button>
      <span>{settings.size}&nbsp;px</span>
      <button aria-label="Increase reading size" onclick={() => (settings.size = clampSize(settings.size + 1))}>+</button>
    </div>
    <button class="layout-toggle" class:open={layoutOpen} aria-expanded={layoutOpen} onclick={() => (layoutOpen = !layoutOpen)}>
      Text layout <Icon name="chevronDown" size={16} />
    </button>
  </div>

  {#if layoutOpen}
    <div class="layout">
      <label>
        <span>Text size <em>{settings.size}px</em></span>
        <input type="range" min="13" max="34" step="1" bind:value={settings.size} />
      </label>
      <label>
        <span>Line spacing <em>{settings.lineHeight.toFixed(2).replace(/0$/, '')}</em></span>
        <input type="range" min="1.2" max="2.2" step="0.05" bind:value={settings.lineHeight} />
      </label>
      <label>
        <span>Line width <em>{settings.width}ch</em></span>
        <input type="range" min="36" max="90" step="2" bind:value={settings.width} />
      </label>
    </div>
  {/if}
</div>

<style>
  .appearance {
    display: grid;
    gap: 16px;
    max-width: 30rem;
    margin: 0 auto;
  }
  .warm-row {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 12px;
    min-height: 48px;
  }
  .warm {
    border: 0;
    background: none;
    color: var(--accent);
    padding: 8px;
    border-radius: 50%;
  }
  .warm.on { background: color-mix(in srgb, var(--accent) 16%, transparent); }
  .warm-level {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    color: var(--muted);
    font-size: 0.9rem;
  }
  .warm-level input { flex: 1; }
  .swatches {
    display: flex;
    justify-content: space-between;
    gap: 8px;
  }
  .swatch {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    border: 1.5px solid var(--line-strong);
    background: linear-gradient(135deg, var(--a) 0 50%, var(--b) 50% 100%);
    padding: 0;
    outline-offset: 4px;
  }
  .swatch.selected { outline: 3px solid var(--accent); }
  .fonts {
    display: grid;
    grid-template-columns: 1fr 1fr 1.3fr;
    gap: 8px;
  }
  .pill {
    padding: 12px 8px;
    border-radius: 999px;
    border: 1.5px solid var(--line);
    background: none;
    font-size: 1.1rem;
  }
  .pill.selected {
    background: var(--surface);
    border-color: var(--accent);
  }
  .size-row {
    display: flex;
    justify-content: center;
    gap: 12px;
  }
  .stepper {
    display: flex;
    align-items: center;
    border: 1.5px solid var(--line);
    border-radius: 999px;
  }
  .stepper button {
    border: 0;
    background: none;
    font-size: 1.4rem;
    width: 48px;
    height: 44px;
  }
  .stepper span { min-width: 4.5em; text-align: center; font-variant-numeric: tabular-nums; }
  .layout-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    border: 0;
    border-radius: 12px;
    background: var(--surface);
    padding: 0 16px;
  }
  .layout-toggle.open :global(svg) { transform: rotate(180deg); }
  .layout {
    display: grid;
    gap: 18px;
    padding: 18px;
    border: 1px solid var(--line);
    border-radius: 18px;
    background: var(--card);
  }
  .layout label { display: grid; gap: 8px; }
  .layout span { display: flex; justify-content: space-between; }
  .layout em { font-style: normal; color: var(--muted); font-size: 0.9rem; }
</style>
