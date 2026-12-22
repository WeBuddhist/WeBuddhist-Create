import Image from "next/image"
import type { CSSProperties } from "react"

import { FilmStripIcon, NotePencilIcon, UploadSimpleIcon, type Icon } from "@/components/icons"
import { papers } from "@/components/studio/tool-cards"

/* What the Clipper does, for a creator who has not brought a video yet:
   three steps on the Clipper's own sheet of paper, with its drawing from
   the studio's home page (components/studio/tool-cards.tsx). It is the
   front page's empty state, and goes once there is a video to show
   instead. */

const STEPS: { icon: Icon; title: string; line: string }[] = [
  { icon: UploadSimpleIcon, title: "Bring a long talk", line: "A teaching, a talk or an interview you recorded." },
  { icon: NotePencilIcon, title: "Read what was said", line: "It is written down for you, and clips are proposed from it." },
  { icon: FilmStripIcon, title: "Make the clips you keep", line: "Shape each one for a phone, add captions, then download or post it." },
]

export function HowItWorks() {
  const paper = papers.clipper
  return (
    <section
      aria-labelledby="how-the-clipper-works"
      style={{ "--paper": paper.light, "--paper-dark": paper.dark } as CSSProperties}
      className="@container rounded-2xl bg-(--paper) p-5 dark:bg-(--paper-dark)"
    >
      <div className="flex flex-col gap-5 @3xl:flex-row @3xl:items-center @3xl:gap-8">
        {/* Decoration: the words beside it say everything. */}
        <span aria-hidden className="relative block aspect-[4/3] w-36 shrink-0 @3xl:w-48">
          <Image src={paper.picture} alt="" fill sizes="12rem" className="object-contain" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <h2 id="how-the-clipper-works" className="font-heading text-lg font-semibold tracking-tight">
            From one long video to clips you can post
          </h2>
          <ol className="grid gap-4 @xl:grid-cols-3 @xl:gap-6">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex gap-3 @xl:flex-col @xl:gap-2">
                <step.icon aria-hidden className="mt-0.5 size-5 shrink-0" />
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-sm font-medium">
                    <span className="sr-only">Step </span>
                    {index + 1}. {step.title}
                  </p>
                  <p className="text-xs/relaxed text-pretty text-muted-foreground">{step.line}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
