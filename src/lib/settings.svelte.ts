// Reading preferences, saved in localStorage and applied as CSS variables on <html>.
// index.html applies the theme before the app loads, so there is no flash of the
// wrong colours on start.

export type Theme = 'paper' | 'light' | 'sepia' | 'dark' | 'black'
export type Font = 'serif' | 'sans' | 'dyslexic'

export interface Settings {
  theme: Theme
  font: Font
  size: number
  lineHeight: number
  /** Maximum line length, in characters. */
  width: number
  warm: boolean
  warmLevel: number
  mode: 'scroll' | 'tap'
}

export const THEMES: { id: Theme; label: string; bg: string; fg: string }[] = [
  { id: 'paper', label: 'Paper', bg: '#f6f3eb', fg: '#2e2622' },
  { id: 'light', label: 'Light', bg: '#ffffff', fg: '#2b2522' },
  { id: 'sepia', label: 'Sepia', bg: '#eee4cd', fg: '#3b2c1e' },
  { id: 'dark', label: 'Dark', bg: '#251a17', fg: '#ecd9c6' },
  { id: 'black', label: 'Black', bg: '#000000', fg: '#e6ded6' },
]

export const FONTS: Record<Font, { label: string; family: string }> = {
  serif: { label: 'Serif', family: '"Literata Variable", Literata, Georgia, serif' },
  sans: { label: 'Sans', family: '"Inter Variable", Inter, system-ui, sans-serif' },
  dyslexic: { label: 'Dyslexia', family: 'OpenDyslexic, "Comic Sans MS", system-ui, sans-serif' },
}

const KEY = 'paperback.settings'
const DEFAULTS: Settings = {
  theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'paper',
  font: 'serif',
  size: 19,
  lineHeight: 1.5,
  width: 60,
  warm: false,
  warmLevel: 40,
  mode: 'scroll',
}

function load(): Settings {
  try {
    // Options that no longer exist: page numbers (always on now), read-aloud speed and voice.
    const { pageNumbers: _p, rate: _r, voice: _v, ...saved } = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return { ...DEFAULTS, ...saved }
  } catch {
    return { ...DEFAULTS }
  }
}

export const settings = $state<Settings>(load())

export function applySettings(s: Settings) {
  const root = document.documentElement
  root.dataset.theme = s.theme
  root.style.setProperty('--reader-family', FONTS[s.font].family)
  root.style.setProperty('--reader-size', `${s.size}px`)
  root.style.setProperty('--reader-line', String(s.lineHeight))
  root.style.setProperty('--reader-width', `${s.width}ch`)
  root.style.setProperty('--warm-strength', String(s.warmLevel / 100))
  root.classList.toggle('warm-screen', s.warm && s.warmLevel > 0)
  root.style.colorScheme = s.theme === 'dark' || s.theme === 'black' ? 'dark' : 'light'
  const bg = THEMES.find((t) => t.id === s.theme)!.bg
  root.style.background = bg
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
}

$effect.root(() => {
  $effect(() => {
    const snapshot = $state.snapshot(settings)
    localStorage.setItem(KEY, JSON.stringify(snapshot))
    applySettings(snapshot)
  })
})
