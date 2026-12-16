"use client"

import { useState } from "react"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { BriefSummary } from "@/components/script/brief-card"
import { LookColumn } from "@/components/script/look-column"
import { ScriptWithSources } from "@/components/script/script-with-sources"
import { StoryboardColumn } from "@/components/script/storyboard-column"
import { VoiceColumn } from "@/components/script/voice-column"
import type { ScriptView } from "@/lib/scripts"
import { measuredDurations, scenes as scenesOf } from "@/lib/script/rules"

/* A finished story as a board: its stages as tabs, left to right, the
   way they were made. Story (the plan), Script (the words, with the
   sources beside them), Characters (the look and the cast, with
   their sheets), Storyboard (a scene per paragraph with its directions and
   a frame drawn in the look with the sheets) and Voice (a clip per scene,
   read aloud). Each tab is the stage's name alone. One stage is shown at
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
  const durations = measuredDurations(script.audio, scenesOf(script.body).length)
  const stages: { value: Stage; title: string }[] = [
    { value: "story", title: "Story" },
    { value: "script", title: "Script" },
    { value: "characters", title: "Characters" },
    { value: "storyboard", title: "Storyboard" },
    { value: "voice", title: "Voice" },
  ]

  return (
    <Tabs value={stage} onValueChange={(value) => setStage(isStage(value) ? value : "script")} className="gap-6">
      {/* The stage shown has the red line under it, as the current page has in a tool's own tabs (components/studio/tool-nav.tsx). */}
      <TabsList
        aria-label="The stages of the story"
        className="w-full flex-wrap justify-start gap-1 border-b bg-transparent p-0 group-data-horizontal/tabs:h-auto"
      >
        {stages.map(({ value, title }) => (
          <TabsTrigger
            key={value}
            value={value}
            className="-mb-px h-auto flex-none gap-2 border-0 border-b-2 px-3 py-2 font-heading text-sm font-medium tracking-wider uppercase data-active:border-primary data-active:bg-transparent dark:data-active:border-primary dark:data-active:bg-transparent"
          >
            {title}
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
        <ScriptWithSources body={script.body} sources={script.sources} language={script.language} />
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

/** One stage of the story: in the page whether or not it is the one shown. */
function Panel({ value, children }: { value: Stage; children: React.ReactNode }) {
  return (
    <TabsContent value={value} keepMounted className="flex min-w-0 flex-col gap-4 text-sm">
      {children}
    </TabsContent>
  )
}
