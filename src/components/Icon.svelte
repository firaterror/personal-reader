<script lang="ts">
  // Small stroke icons, drawn on a 24×24 grid.
  const paths = {
    close: 'M6 6l12 12M18 6L6 18',
    chevronRight: 'M9 5l7 7-7 7',
    chevronLeft: 'M15 5l-7 7 7 7',
    chevronDown: 'M5 9l7 7 7-7',
    menu: 'M4 7h16M4 12h16M4 17h10',
    lamp: 'M8 3h8l3 8H5zM12 11v8M8 21h8',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
    plus: 'M12 5v14M5 12h14',
    more: 'M5 12h.01M12 12h.01M19 12h.01',
    trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
    download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
    upload: 'M12 20V9M7 14l5-5 5 5M5 4h14',
    highlight: 'M14 4l6 6-9 9H5v-6zM12 6l6 6',
    book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 21V5M8 7h7',
    share: 'M12 15V4M8 8l4-4 4 4M6 12v8h12v-8',
    list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  } as const

  let { name, size = 22, stroke = 1.8 }: { name: keyof typeof paths; size?: number; stroke?: number } = $props()
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={name === 'more' ? 3.2 : stroke}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  <path d={paths[name]} />
</svg>
