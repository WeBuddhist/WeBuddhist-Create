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

/* A finished story as a board: its stages side by side, left to right,
   the way they were made. Story (the plan), Script (the words, as a
   script or as scenes, with the review and the sources under them),
   Characters (the look and the cast, with their sheets), Storyboard (a
   frame per scene, drawn in the look with the sheets) and Voice (a clip
   per scene, read aloud). Each column says where it stands. On a narrow
   screen the columns stack in the same order; on a middling one they are
   two by two. It is a grid, not a canvas: the stages are fixed, and what
   varies is what is in them. Once every scene has its clip, the times
   shown anywhere on the board are measured from the recordings. */

type Props = {
  script: ScriptView
  /** Whether this deployment can draw pictures. */
  drawing: boolean
  /** Whether this deployment can record a voice-over. */
  speaking: boolean
  onError: (message: string | null) => void
}

export function Board({ script, drawing, speaking, onError }: Props) {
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

  return (
    <div className="grid items-start gap-8 lg:grid-cols-2 2xl:grid-cols-[16rem_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <Column title="Story" state={script.brief ? { label: "Planned", variant: "secondary" } : { label: "No plan", variant: "outline" }}>
        {script.brief ? (
          <BriefSummary brief={script.brief} />
        ) : (
          <p className="text-sm text-muted-foreground">This script was written from the request alone, without a plan.</p>
        )}
      </Column>

      <Column title="Script" state={reviewState}>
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
      </Column>

      <Column title="Characters" state={castState}>
        <LookColumn script={script} drawing={drawing} onError={onError} />
      </Column>

      <Column title="Storyboard" state={storyboardState(script)}>
        <StoryboardColumn script={script} drawing={drawing} durations={durations} onError={onError} />
      </Column>

      <Column title="Voice" state={voiceState(script)}>
        <VoiceColumn script={script} speaking={speaking} durations={durations} onError={onError} />
      </Column>
    </div>
  )
}

function Column({
  title,
  state,
  children,
}: {
  title: string
  state: { label: string; variant: "outline" | "secondary" | "destructive" }
  children: React.ReactNode
}) {
  const id = `column-${title.toLowerCase()}`
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-4">
      <header className="flex items-center justify-between gap-2 border-b pb-2">
        <h2 id={id} className="font-heading text-sm font-medium tracking-wide uppercase">
          {title}
        </h2>
        <Badge variant={state.variant} className="font-normal">
          {state.label}
        </Badge>
      </header>
      {children}
    </section>
  )
}
