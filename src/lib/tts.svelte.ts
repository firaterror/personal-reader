// Read-aloud using the phone's built-in voices (Web Speech API).
// It reads block by block, highlighting the current paragraph, and moves on to
// the next chapter by itself. Pausing cancels speech and resumes from the start
// of the paragraph, because speechSynthesis.pause() is unreliable on Android.
import { settings } from './settings.svelte'

export interface SpeakHost {
  blocks(): HTMLElement[]
  /** Open the next chapter; resolves false at the end of the book. */
  nextChapter(): Promise<boolean>
  reveal(el: HTMLElement): void
  lang: string
}

export const ttsSupported = typeof speechSynthesis !== 'undefined'

class Speaker {
  active = $state(false)
  playing = $state(false)
  voices = $state.raw<SpeechSynthesisVoice[]>([])
  private host: SpeakHost | null = null
  private index = 0
  private token = 0
  private current: HTMLElement | null = null
  private wakeLock: WakeLockSentinel | null = null

  constructor() {
    if (!ttsSupported) return
    const load = () => (this.voices = speechSynthesis.getVoices())
    load()
    speechSynthesis.addEventListener?.('voiceschanged', load)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.playing) this.lockScreen()
    })
  }

  start(host: SpeakHost, index: number) {
    this.host = host
    this.active = true
    this.speakFrom(Math.max(0, index))
  }

  pause() {
    this.token++
    speechSynthesis.cancel()
    this.playing = false
    this.releaseScreen()
  }

  resume() {
    if (this.host) this.speakFrom(this.index)
  }

  toggle() {
    if (this.playing) this.pause()
    else this.resume()
  }

  next() { if (this.host) this.speakFrom(this.index + 1) }
  prev() { if (this.host) this.speakFrom(Math.max(0, this.index - 1)) }

  /** Restart the current paragraph, e.g. after changing voice or speed. */
  restart() { if (this.playing) this.speakFrom(this.index) }

  stop() {
    this.token++
    if (ttsSupported) speechSynthesis.cancel()
    this.playing = false
    this.active = false
    this.setCurrent(null)
    this.host = null
    this.releaseScreen()
  }

  /** The reader re-rendered the chapter: forget element references. */
  detach() {
    this.current = null
  }

  private speakFrom(i: number) {
    const host = this.host!
    const my = ++this.token
    speechSynthesis.cancel()
    this.playing = true
    this.lockScreen()
    const blocks = host.blocks()
    if (i >= blocks.length) {
      host.nextChapter().then((ok) => {
        if (my !== this.token) return
        if (ok) this.speakFrom(0)
        else this.stop()
      })
      return
    }
    const el = blocks[i]
    this.index = i
    this.setCurrent(el)
    const chunks = splitForSpeech(el.innerText || el.textContent || '')
    if (!chunks.length) {
      this.speakFrom(i + 1)
      return
    }
    let k = 0
    const voice = this.voices.find((v) => v.voiceURI === settings.voice)
    const speakNext = () => {
      if (my !== this.token) return
      if (k >= chunks.length) return this.speakFrom(i + 1)
      const u = new SpeechSynthesisUtterance(chunks[k++])
      u.lang = voice?.lang ?? host.lang
      if (voice) u.voice = voice
      u.rate = settings.rate
      u.onend = speakNext
      u.onerror = (e) => {
        if (e.error !== 'interrupted' && e.error !== 'canceled') speakNext()
      }
      speechSynthesis.speak(u)
    }
    // Chrome sometimes drops an utterance queued in the same tick as cancel().
    setTimeout(speakNext, 60)
  }

  private setCurrent(el: HTMLElement | null) {
    this.current?.classList.remove('speaking')
    this.current = el
    if (el) {
      el.classList.add('speaking')
      this.host?.reveal(el)
    }
  }

  private async lockScreen() {
    try {
      if (!this.wakeLock && 'wakeLock' in navigator) this.wakeLock = await navigator.wakeLock.request('screen')
      this.wakeLock?.addEventListener('release', () => (this.wakeLock = null))
    } catch { /* not allowed right now; fine */ }
  }

  private releaseScreen() {
    this.wakeLock?.release().catch(() => {})
    this.wakeLock = null
  }
}

/** Break text into sentence-sized pieces; long utterances stall in some browsers. */
export function splitForSpeech(text: string, max = 220): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const sentences = clean.match(/[^.!?…。！？]+[.!?…。！？]*["'”’)\]]*\s*/g) ?? [clean]
  const out: string[] = []
  let buf = ''
  for (const s of sentences) {
    if ((buf + s).length > max && buf) {
      out.push(buf.trim())
      buf = ''
    }
    if (s.length > max) {
      // A very long sentence: split at commas or spaces.
      for (const piece of s.match(new RegExp(`.{1,${max}}(\\s|$)`, 'g')) ?? [s]) out.push(piece.trim())
    } else buf += s
  }
  if (buf.trim()) out.push(buf.trim())
  return out.filter(Boolean)
}

export const speaker = new Speaker()
