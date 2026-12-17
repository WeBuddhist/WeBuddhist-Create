import type { PageTurner } from "@/components/storybook/page-turner"

/* The voice that reads a storybook aloud: the story's own voice-over, a clip
   a page. With the voice on, a page is read once it lies open, however it
   was turned to. `playing` is the book reading itself: each page turned
   when it has been read, until the book has closed.

   The sound of a page is asked for the moment the page begins to turn, in
   the press that turned it: the browser needs the time, and some browsers
   let a page make a sound only if it was first loaded by a press. */

export type Telling = { voice: boolean; playing: boolean; failed: boolean }

export type Book = {
  last: number
  /** A link to the voice of a place. Null for the covers, and for a page nobody has read. */
  soundOf: (place: number) => string | null
  /** The words at a place, which say how long a page without a voice stays open. */
  wordsAt: (place: number) => string
}

/** The quiet after a page is read, before it is turned. */
const BREATH_MS = 700
/** How long a page without a voice stays open, while the book reads itself. */
export const quietMs = (words: string) => Math.max(3_000, words.split(/\s+/).filter(Boolean).length * 350)

export class Narrator {
  private telling: Telling = { voice: true, playing: false, failed: false }
  private listeners = new Set<() => void>()
  private book: Book = { last: 0, soundOf: () => null, wordsAt: () => "" }
  private audio: HTMLAudioElement | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  /** The place whose sound is in the player. */
  private loaded: number | null = null
  /** Whether that sound has been heard to its end. */
  private heard = false
  private resting = true

  constructor(private turner: PageTurner) {}

  read = () => this.telling
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  configure(book: Book) {
    this.book = book
  }

  /** Gives it the player to speak through, and has it follow the pages. */
  attach(audio: HTMLAudioElement) {
    this.audio = audio
    const ended = () => {
      this.heard = true
      if (this.telling.playing) this.wait(BREATH_MS)
    }
    const failed = () => {
      // The link may have run out: the next try takes the page's newest.
      this.loaded = null
      this.tell({ playing: false, failed: true })
    }
    // Stopped from outside, as with the keyboard's own pause key.
    const paused = () => {
      if (this.resting && this.telling.playing && audio.paused && !audio.ended && this.timer === null) this.tell({ playing: false })
    }
    audio.addEventListener("ended", ended)
    audio.addEventListener("error", failed)
    audio.addEventListener("pause", paused)
    const leave = this.turner.subscribe(this.follow)
    return () => {
      leave()
      audio.removeEventListener("ended", ended)
      audio.removeEventListener("error", failed)
      audio.removeEventListener("pause", paused)
      this.hush()
      this.audio = null
      this.loaded = null
    }
  }

  /** Has the book read itself, from where it lies open. */
  play() {
    this.tell({ voice: true, playing: true, failed: false })
    const { place } = this.turner.read()
    if (!this.resting) return
    // Closed at its end, the book is opened again at its first page.
    if (place >= this.book.last) return this.turner.goTo(1)
    // The cover has no words to read, and this page was perhaps just read: on to the next.
    if (place === 0 || (this.heard && this.loaded === place)) return this.turnOn()
    this.speak()
  }

  pause() {
    this.tell({ playing: false })
    this.hush()
  }

  /** The voice on or off. Off, the pages are turned in quiet. */
  setVoice(voice: boolean) {
    this.tell({ voice, playing: voice && this.telling.playing, failed: false })
    if (!voice) this.hush()
    else if (this.resting) this.speak()
  }

  private tell(change: Partial<Telling>) {
    this.telling = { ...this.telling, ...change }
    for (const listener of [...this.listeners]) listener()
  }

  private hush() {
    if (this.timer !== null) clearTimeout(this.timer)
    this.timer = null
    this.audio?.pause()
  }

  private follow = () => {
    const { place, wanted, low } = this.turner.read()
    if (low !== null || wanted !== place) {
      this.resting = false
      this.hush()
      if (this.telling.voice && wanted !== this.loaded) this.load(wanted)
    } else if (!this.resting || place !== this.loaded) {
      this.resting = true
      this.hush()
      this.speak()
    }
  }

  private load(place: number) {
    const { audio } = this
    if (!audio) return
    this.loaded = place
    this.heard = false
    if (this.telling.failed) this.tell({ failed: false })
    const sound = this.book.soundOf(place)
    if (sound) {
      audio.src = sound
      audio.load()
    } else audio.removeAttribute("src")
  }

  /** Reads the page that lies open, from where it was left. */
  private speak() {
    const { place } = this.turner.read()
    if (!this.audio || !this.telling.voice) return
    if (this.loaded !== place) this.load(place)
    if (!this.book.soundOf(place) || this.heard) {
      if (this.telling.playing) this.wait(this.heard ? BREATH_MS : quietMs(this.book.wordsAt(place)))
      return
    }
    this.audio.play().catch((failure: unknown) => {
      const name = failure instanceof DOMException ? failure.name : ""
      // Stopped before it began, by a page being turned.
      if (name === "AbortError") return
      // Not allowed is the browser waiting for a press; nothing is wrong with the sound.
      this.tell({ playing: false, failed: name !== "NotAllowedError" })
    })
  }

  private wait(ms: number) {
    if (this.timer !== null) clearTimeout(this.timer)
    // The closed book has nothing to wait for.
    if (this.turner.read().place >= this.book.last) return this.tell({ playing: false })
    this.timer = setTimeout(() => {
      this.timer = null
      this.turnOn()
    }, ms)
  }

  private turnOn() {
    const { place } = this.turner.read()
    if (place >= this.book.last) this.tell({ playing: false })
    else this.turner.goTo(place + 1, "slow")
  }
}
