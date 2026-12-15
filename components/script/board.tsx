"use client"

import { useState } from "react"

import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { BriefSummary } from "@/components/script/brief-card"
import { LookColumn } from "@/components/script/look-column"
import { ReviewCard } from "@/components/script/review-card"
import { Scenes } from "@/components/script/scenes"
import { ScriptText } from "@/components/script/script-text"
import { Sources } from "@/components/script/sources"
import { storyboardState, StoryboardColumn } from "@/components/script/storyboard-column"
import { voiceState, VoiceColumn } from "@/components/script/voice-column"
import type { ScriptView } from "@/lib/scripts"
import { measuredDurations, scenes as scenesOf } from "@/lib/script/rules"

/* A finished story as a board: its stages as tabs, left to right, the
   way they were made. Story (the plan), Script (the words, as a script or
   as scenes, with the review and the sources under them), Characters (the
   look and the cast, with their sheets), Storyboard (a frame per scene,
   drawn in the look with the sheets) and Voice (a clip per scene, read
   aloud). Each tab says where its stage stands, and one stage is shown at
   a time, the Script first. The other stages stay in the page while they
   are hidden, so a sheet being drawn or a scene being recorded goes on
   when the creator looks elsewhere, and so that a reader without eyes has
   the whole story. The stages are fixed; what varies is what is in them.
   Once every scene has its clip, the times shown anywhere on the board
   are measured from the recordings. */

type Props = {
  script: ScriptView
  /** Whether this deployment can draw pictures. */
  drawing: boolean
  /** Whether this deployment can record a voice-over. */
  speaking: boolean
  onError: (message: string | null) => void
}

export function Board({ script, drawing, speaking, onError }: Props) {
  const [stage, setStage] = useState<Stage>("script")
  const [view, setView] = useState<"script" | "scenes">("script")
  const { look } = script
  const durations = measuredDurations(script.audio, scenesOf(script.body).length)
  const castState =
    look.style === null
      ? { label: "Not yet", variant: "outline" as const }
      : look.approvedAt === null
        ? { label: "Open", variant: "outline" as const }
        : look.characters.length > 0 && look.characters.every((member) => member.sheetStatus === "drawn")
          ? { label: "Drawn", variant: "secondary" as const }
          : { label: "Approved", variant: "secondary" as const }
  const reviewState =
    script.review === null
      ? { label: "Not reviewed", variant: "outline" as const }
      : script.review.verdict === "pass"
        ? { label: "Passed review", variant: "secondary" as const }
        : { label: "Needs work", variant: "destructive" as const }

  const stages: { value: Stage; title: string; state: State }[] = [
    {
      value: "story",
      title: "Story",
      state: script.brief ? { label: "Planned", variant: "secondary" } : { label: "No plan", variant: "outline" },
    },
    { value: "script", title: "Script", state: reviewState },
    { value: "characters", title: "Characters", state: castState },
    { value: "storyboard", title: "Storyboard", state: storyboardState(script) },
    { value: "voice", title: "Voice", state: voiceState(script) },
  ]

  return (
    <Tabs value={stage} onValueChange={(value) => setStage(isStage(value) ? value : "script")} className="gap-6">
      <TabsList variant="line" aria-label="The stages of the story" className="h-auto w-full flex-wrap justify-start gap-x-4 border-b p-0">
        {stages.map(({ value, title, state }) => (
          <TabsTrigger
            key={value}
            value={value}
            className="h-auto flex-none gap-2 px-0 py-2 font-heading text-sm font-medium tracking-wide uppercase"
          >
            {title}
            <Badge variant={state.variant} className="font-normal normal-case tracking-normal">
              {state.label}
            </Badge>
          </TabsTrigger>
        ))}
      </TabsList>

      <Panel value="story">
        {script.brief ? (
          <BriefSummary brief={script.brief} />
        ) : (
          <p className="text-sm text-muted-foreground">This script was written from the request alone, without a plan.</p>
        )}
      </Panel>

      <Panel value="script">
        <Tabs value={view} onValueChange={(value) => setView(value === "scenes" ? "scenes" : "script")} className="gap-4">
          <TabsList aria-label="How to read the script">
            <TabsTrigger value="script">Script</TabsTrigger>
            <TabsTrigger value="scenes">Scenes</TabsTrigger>
          </TabsList>
          <TabsContent value="script" className="text-base">
            <article lang={script.language ?? undefined}>
              <ScriptText body={script.body} className="max-w-prose" />
            </article>
          </TabsContent>
          <TabsContent value="scenes" className="text-base">
            <article lang={script.language ?? undefined}>
              <Scenes body={script.body} durations={durations} />
            </article>
          </TabsContent>
        </Tabs>
        {script.review ? (
          <section aria-labelledby="review-heading" className="flex flex-col gap-2 border-t pt-4">
            <h3 id="review-heading" className="font-heading text-sm font-medium">
              Review
            </h3>
            <ReviewCard review={script.review} />
          </section>
        ) : null}
        <section aria-labelledby="sources-heading" className="flex flex-col gap-1 border-t pt-4">
          <h3 id="sources-heading" className="font-heading text-sm font-medium">
            Sources
          </h3>
          <Sources body={script.body} sources={script.sources} />
        </section>
      </Panel>

      <Panel value="characters">
        <LookColumn script={script} drawing={drawing} onError={onError} />
      </Panel>

      <Panel value="storyboard">
        <StoryboardColumn script={script} drawing={drawing} durations={durations} onError={onError} />
      </Panel>

      <Panel value="voice">
        <VoiceColumn script={script} speaking={speaking} durations={durations} onError={onError} />
      </Panel>
    </Tabs>
  )
}

const STAGES = ["story", "script", "characters", "storyboard", "voice"] as const
type Stage = (typeof STAGES)[number]
const isStage = (value: unknown): value is Stage => STAGES.includes(value as Stage)

type State = { label: string; variant: "outline" | "secondary" | "destructive" }

/** One stage of the story: in the page whether or not it is the one shown. */
function Panel({ value, children }: { value: Stage; children: React.ReactNode }) {
  return (
    <TabsContent value={value} keepMounted className="flex min-w-0 flex-col gap-4 text-sm">
      {children}
    </TabsContent>
  )
}
