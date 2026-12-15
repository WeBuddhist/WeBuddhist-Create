"use client"

import type { ReactNode, RefObject } from "react"
import { ArrowUpIcon } from "@phosphor-icons/react"

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupTextarea } from "@/components/ui/input-group"
import { Spinner } from "@/components/ui/spinner"
import { StepSlider } from "@/components/ui/step-slider"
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
  /** Which model writes, beside the send button (ModelMenu). */
  modelMenu?: ReactNode
}

/** The length as the slider says it: the time, and the words it comes to. */
const lengthText = (seconds: number) => `${durationLabel(seconds)}, about ${wordsFor(seconds).toLocaleString("en")} words`

/* Where a script is asked for: one box to say what it is about, and along
   its foot how long it should take to say, which model writes it, and the
   button that sends it. The length is a slider over a few fixed stops,
   each shown with the number of words it comes to, since that is what the
   model is held to; the slider needs no name beside it, since what it
   says is written right after it.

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
  modelMenu,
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
          aria-label="What the story is about"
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
            if (!(event.target as HTMLElement).closest("button, [data-slot=step-slider]")) textareaRef.current?.focus()
          }}
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            {/* Wide enough that the knob covers one stop's dot and no part of the next. */}
            <div className="w-36 sm:w-44">
              <StepSlider
                aria-label="Length"
                stops={DURATIONS.length}
                value={Math.max(0, DURATIONS.indexOf(duration as (typeof DURATIONS)[number]))}
                onValueChange={(stop) => onDuration(DURATIONS[stop] ?? DEFAULT_DURATION)}
                getAriaValueText={(stop) => lengthText(DURATIONS[stop] ?? DEFAULT_DURATION)}
                disabled={unavailable}
              />
            </div>
            <span className="text-foreground tabular-nums">
              {durationLabel(duration)}
              <span className="font-normal text-muted-foreground"> · about {wordsFor(duration).toLocaleString("en")} words</span>
            </span>
          </div>
          <div className="ml-auto flex items-center gap-1">
            {modelMenu}
            {/* With nothing typed, or while a script is being written, the button cannot send. It keeps its place in the tab
              order and is not disabled outright: the box around it dims when anything inside it is, and the box is still usable. */}
            <InputGroupButton
              type="submit"
              variant="default"
              size="icon-sm"
              aria-label={busy ? "A story is being written" : "Write the story"}
              disabled={busy || unavailable || !prompt.trim()}
              focusableWhenDisabled={!unavailable}
              className="data-disabled:opacity-50"
            >
              {busy ? <Spinner aria-hidden role={undefined} aria-label={undefined} /> : <ArrowUpIcon />}
            </InputGroupButton>
          </div>
        </InputGroupAddon>
      </InputGroup>
    </form>
  )
}
