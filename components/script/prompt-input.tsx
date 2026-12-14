"use client"

import type { RefObject } from "react"
import { ArrowUpIcon } from "@phosphor-icons/react"

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group"
import { Slider } from "@/components/ui/slider"
import { Spinner } from "@/components/ui/spinner"
import { DEFAULT_DURATION, durationLabel, DURATIONS, MAX_PROMPT_LENGTH, wordsFor } from "@/lib/script/rules"

type Props = {
  prompt: string
  onPrompt: (prompt: string) => void
  duration: number
  onDuration: (seconds: number) => void
  /** There is a request and nothing in its way: send it. */
  onSend: () => void
  /** A script is being written, so another cannot be asked for yet. What is typed meanwhile is kept. */
  busy: boolean
  /** Nothing can be written here at all. */
  unavailable: boolean
  placeholder: string
  /** The id of the line under the box that says how it works. */
  describedBy: string
  textareaRef: RefObject<HTMLTextAreaElement | null>
}

/** The length as the slider says it: the time, and the words it comes to. */
const lengthText = (seconds: number) => `${durationLabel(seconds)}, about ${wordsFor(seconds).toLocaleString("en")} words`

/* Where a script is asked for: one box to say what it is about, and along
   its foot how long it should take to say and the button that sends it.
   The length is a slider over a few fixed stops, each shown with the number
   of words it comes to, since that is what the model is held to.

   Enter sends and Shift+Enter starts a new line. Enter while a word is
   still being composed (Tibetan, Hindi and Chinese are typed that way)
   belongs to the keyboard, not to the form. */
export function PromptInput({
  prompt,
  onPrompt,
  duration,
  onDuration,
  onSend,
  busy,
  unavailable,
  placeholder,
  describedBy,
  textareaRef,
}: Props) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (busy || unavailable) return
        // Nothing to send yet: back to the box, not a refusal.
        if (!prompt.trim()) return textareaRef.current?.focus()
        onSend()
      }}
    >
      <InputGroup>
        <InputGroupTextarea
          ref={textareaRef}
          id="script-prompt"
          name="prompt"
          aria-label="What the script is about"
          aria-describedby={describedBy}
          value={prompt}
          onChange={(event) => onPrompt(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }}
          placeholder={placeholder}
          rows={2}
          maxLength={MAX_PROMPT_LENGTH}
          enterKeyHint="send"
          disabled={unavailable}
          className="max-h-48 min-h-16 p-3"
        />
        <InputGroupAddon
          align="block-end"
          // A click on the foot of the box is a click on the box, unless it was on one of the foot's own controls.
          onClick={(event) => {
            if (!(event.target as HTMLElement).closest("button, [data-slot=slider]")) textareaRef.current?.focus()
          }}
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <span id="script-length-label">Length</span>
            <div className="w-28 sm:w-40">
              <Slider
                aria-labelledby="script-length-label"
                min={0}
                max={DURATIONS.length - 1}
                step={1}
                // One thumb: the slider draws a thumb for each value it is given, and two when given a bare number.
                value={[Math.max(0, DURATIONS.indexOf(duration as (typeof DURATIONS)[number]))]}
                onValueChange={(stops) => onDuration(DURATIONS[typeof stops === "number" ? stops : stops[0]] ?? DEFAULT_DURATION)}
                getAriaValueText={(_text, stop) => lengthText(DURATIONS[stop] ?? DEFAULT_DURATION)}
                disabled={unavailable}
                className="py-2"
              />
            </div>
            <span className="text-foreground tabular-nums">
              {durationLabel(duration)}
              <span className="font-normal text-muted-foreground"> · about {wordsFor(duration).toLocaleString("en")} words</span>
            </span>
          </div>
          {/* With nothing typed, or while a script is being written, the button cannot send. It keeps its place in the tab
              order and is not disabled outright: the box around it dims when anything inside it is, and the box is still usable. */}
          <InputGroupButton
            type="submit"
            variant="default"
            size="icon-sm"
            aria-label={busy ? "A script is being written" : "Write the script"}
            disabled={busy || unavailable || !prompt.trim()}
            focusableWhenDisabled={!unavailable}
            className="ml-auto data-disabled:opacity-50"
          >
            {busy ? <Spinner aria-hidden role={undefined} aria-label={undefined} /> : <ArrowUpIcon />}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}
