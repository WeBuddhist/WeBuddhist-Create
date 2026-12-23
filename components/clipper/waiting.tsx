import { useTranslations } from "next-intl"
import { cn } from "cn"

import { WaitingScene } from "@/components/clipper/waiting-scene"
import { CheckIcon, FilmSlateIcon, NotePencilIcon, ScissorsIcon, type Icon } from "@/components/icons"

/* A video's page while the video waits for its first clips: one sheet in
   the place where its desk will be, and as large, with a dashed edge and
   no colour of its own, like the place a video is dropped on. On it, the
   drawing of the step under way (components/clipper/
   waiting-scene.tsx), what is happening in a line or two, and the three
   steps in a row: the talk is taken from the video, it is written down,
   and clips are proposed.

   The sheet is the same from the moment the video is brought until its
   clips are there. Only what is on it changes, and each piece keeps its
   place and its size while it does, so nothing on the page moves; the
   desk then takes the sheet's place in one step. */

/* The three steps, in order; what each is called is in the messages (clipper.waiting.steps). */
const STEPS: { id: "taken" | "written" | "proposed"; icon: Icon }[] = [
  { id: "taken", icon: FilmSlateIcon },
  { id: "written", icon: NotePencilIcon },
  { id: "proposed", icon: ScissorsIcon },
]

/** Where a video stands on its way to its clips, for the sheet to show. */
export type Wait = {
  /** The step under way: 0, 1 or 2. */
  at: 0 | 1 | 2
  /** What is happening now, and a line more about it. */
  title: string
  note: string
  /** How far the step is, 0 to 1, where that is known. */
  progress?: number
}

export function Waiting({ at, title, note, progress }: Wait) {
  const t = useTranslations("clipper.waiting")
  return (
    <section
      // On a wide screen the sheet is the rest of the screen, as the desk will be (components/studio/studio-shell.tsx).
      data-fill-screen="wide"
      aria-label={t("label")}
      className="@container flex min-h-128 flex-col items-center justify-center gap-6 rounded-lg border border-dashed border-muted-foreground/40 px-5 py-10 lg:min-h-0 lg:flex-1"
    >
      <WaitingScene at={at} className="w-full max-w-64" />

      {/* Room is kept for a title and a note of two lines each where the sheet is narrow, so a longer one does not push the steps down. */}
      <div role="status" className="flex max-w-lg flex-col items-center gap-2 text-center">
        <p className="flex min-h-14 items-center font-heading text-lg font-semibold tracking-tight text-balance @lg:min-h-7">
          {title}
          {progress !== undefined ? (
            // As wide as "100%", so the title stays where it is while the number grows.
            <span className="ml-2 inline-block w-[4ch] text-left font-sans text-sm font-normal text-muted-foreground tabular-nums">
              {Math.round(progress * 100)}%
            </span>
          ) : null}
        </p>
        <p className="min-h-10 text-sm text-pretty text-muted-foreground">{note}</p>
      </div>

      <ol className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center">
        {STEPS.map((step, index) => {
          const done = index < at
          const current = index === at
          const StepIcon = step.icon
          return (
            <li
              key={step.id}
              aria-current={current ? "step" : undefined}
              className={cn("flex items-center gap-2.5 text-xs", current ? "font-medium" : "text-muted-foreground")}
            >
              <span
                className={cn(
                  "relative flex size-7 shrink-0 items-center justify-center rounded-full",
                  done ? "bg-primary/10 text-primary" : current ? "text-primary" : "bg-muted",
                )}
              >
                {done ? <CheckIcon aria-hidden className="size-3.5" /> : <StepIcon aria-hidden className="size-3.5" />}
                {current ? <Ring progress={progress} /> : null}
              </span>
              <span className="min-w-0">
                {t(`steps.${step.id}`)}
                <span className="sr-only"> {done ? t("done") : current ? t("now") : t("toCome")}</span>
              </span>
              {/* The line to the next step, where the steps sit in a row. */}
              {index < STEPS.length - 1 ? <span aria-hidden className="hidden h-px w-8 bg-border @2xl:block" /> : null}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

const ROUND = 2 * Math.PI * 15

/* Around the step under way: a ring that fills as the step goes, where
   how far it is is known, and a quarter of one that turns where it is not. */
function Ring({ progress }: { progress?: number }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 34 34"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={cn("absolute -inset-[3px] size-[calc(100%+6px)]", progress === undefined && "animate-spin")}
    >
      <circle cx="17" cy="17" r="15" strokeOpacity="0.2" />
      <circle
        cx="17"
        cy="17"
        r="15"
        strokeLinecap="round"
        strokeDasharray={ROUND}
        strokeDashoffset={ROUND * (1 - (progress ?? 0.25))}
        transform="rotate(-90 17 17)"
        className="transition-[stroke-dashoffset] duration-300 ease-out"
      />
    </svg>
  )
}
