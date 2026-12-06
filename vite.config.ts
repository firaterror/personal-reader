import { svelte } from '@sveltejs/vite-plugin-svelte'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'

/**
 * Writes dist/sw.js: the service worker template plus the list of files to
 * cache for offline use. Fonts are left out of the list (there are many
 * language subsets) and are cached the first time they're used instead. The
 * featured book is left out too: it's copied into IndexedDB on first open.
 */
function serviceWorker(): Plugin {
  return {
    name: 'paperback-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const built = Object.keys(bundle).filter((f) => !/\.(woff2?|ttf|map|epub|txt|md|markdown|html?)$/.test(f) || f === 'index.html')
      const publicFiles = ['manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png']
      const precache = [...new Set(['./', 'index.html', ...built, ...publicFiles])]
      const source = readFileSync('sw/sw-template.js', 'utf8')
        .replace('__VERSION__', Date.now().toString(36))
        .replace('__PRECACHE__', JSON.stringify(precache))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  // Relative paths: the build works at any address (a domain root or /some/folder/).
  base: './',
  plugins: [svelte(), serviceWorker()],
  server: { host: true },
  preview: { host: true },
})
