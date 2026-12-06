# Paperback

A personal book reader for your phone. Add EPUBs (or plain text, Markdown, HTML),
read them in a calm paper-like layout, and keep your place, highlights and
settings, all stored on the phone itself. Works offline once installed.

## How it works

There is no server. The app is a set of static files, and everything personal
lives in your phone's browser:

```
 your .epub ──► importer (runs on the phone) ──► IndexedDB ──► reader
                 unzip, read the table of           books, images,
                 contents, clean the HTML,          progress, highlights
                 number every paragraph
```

* **Import** (`src/lib/importer/`): an EPUB is a zip of XHTML files. We read its
  package file for metadata and reading order, its table of contents for
  chapter titles, strip the book's own styles and scripts, and give every
  paragraph a `data-b` id. Reading position, highlights, search and
  read-aloud all point at those ids.
* **Storage** (`src/lib/db.ts`): IndexedDB keeps books, images, the original
  file (for backups), reading progress and highlights.
* **Reader** (`src/components/Reader.svelte`): shows one chapter at a time.
  *Scroll* mode scrolls the page; *Tap* mode lays the chapter out in CSS
  columns, one screen wide, and turns pages by tap or swipe.
* **Read-aloud** (`src/lib/tts.svelte.ts`): the phone's built-in voices,
  paragraph by paragraph, continuing into the next chapter.
* **Offline** (`sw/sw-template.js`): a service worker caches the app itself.
* **Backup** (shelf ⋯ menu): one `.zip` with your original files, progress and
  highlights. Restore it on any device.

## Commands

```sh
npm install        # once
npm run dev        # development server with live reload (http://localhost:5173)
npm run build      # production build into dist/
npm run preview    # serve dist/ (http://localhost:4173)
npm run check      # type-check
```

`dev` and `preview` also listen on your local network, so a phone on the same
Wi-Fi can open `http://<your-PC's-IP>:5173`. Offline mode and "install app"
need HTTPS, so they only work once the app is hosted (see below).

## Hosting

`npm run build` produces `dist/`: plain static files, and they work from any
static host. Your books are never uploaded: they stay on the phone. So the app
can be public even when the repository is private.

* **Vercel** (how this one is hosted): import the GitHub repo; it detects Vite
  (build `npm run build`, output `dist`) and redeploys on every push to `main`.
* **Cloudflare Pages / Netlify**: same settings, build `npm run build`, output `dist`.

### Featured book

Any one book file put in `featured/` ships with the app and appears first on
every visitor's shelf. That folder is git-ignored apart from its README, so a
book there is not uploaded or deployed unless you remove that rule. Only
commit a book you have the right to share (public domain or your own).

## Tech

[Svelte 5](https://svelte.dev) + TypeScript, built with [Vite](https://vite.dev).
Libraries: `fflate` (unzip), `dompurify` (HTML cleaning), `marked` (Markdown),
`idb` (IndexedDB). Fonts: Literata, Inter, OpenDyslexic (all open licence,
bundled via Fontsource).
