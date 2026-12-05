<script lang="ts">
  // Hash routing keeps the app a set of static files that works from any host:
  //   #/                    bookshelf
  //   #/read/<id>[/<n>]     reading book <id>, chapter <n>
  import Reader from './components/Reader.svelte'
  import Shelf from './components/Shelf.svelte'

  let hash = $state(location.hash)

  $effect(() => {
    const onChange = () => (hash = location.hash)
    addEventListener('hashchange', onChange)
    return () => removeEventListener('hashchange', onChange)
  })

  const route = $derived.by(() => {
    const m = hash.match(/^#\/read\/([^/]+)(?:\/(\d+))?/)
    return m ? { name: 'read' as const, id: m[1], chapter: m[2] ? Number(m[2]) : null } : { name: 'shelf' as const }
  })
</script>

{#if route.name === 'read'}
  {#key route.id}
    <Reader bookId={route.id} initialChapter={route.chapter} />
  {/key}
{:else}
  <Shelf />
{/if}
