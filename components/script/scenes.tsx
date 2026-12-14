import { ScriptText } from "@/components/script/script-text"
import { durationLabel, scenes as scenesOf, spokenSeconds, timeLabel } from "@/lib/script/rules"

/* A script as the scenes of the video it may become: one per paragraph,
   each with when it begins, what is on screen while it is spoken (its
   visual cue, written by the model) and the words themselves, with their
   marks leading to the same list of sources as the script. The times come
   from the words at 140 a minute (lib/script/rules.ts); writing without
   spaces between words has none. This is the view a creator checks before
   taking the script to a video tool, and the shape such a tool will read. */

type Props = {
  body: string
  /** The page whose list of sources the marks lead to. Left out, it is this page. */
  sourcesAt?: string | null
}

export function Scenes({ body, sourcesAt }: Props) {
  const list = scenesOf(body)
  if (list.length === 0) return <p className="text-sm text-muted-foreground">This script has no scenes yet.</p>
  const words = list.reduce<number | null>((sum, scene) => (sum === null || scene.words === null ? null : sum + scene.words), 0)
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-4">
        {list.map((scene) => (
          <li key={scene.index} className="grid gap-x-4 gap-y-2 border p-4 sm:grid-cols-[4.5rem_minmax(0,1fr)]">
            <div className="flex items-baseline gap-2 text-sm sm:flex-col sm:gap-0.5">
              <span className="font-medium text-primary tabular-nums">Scene {scene.index}</span>
              {scene.startSeconds === null ? null : (
                <span className="text-muted-foreground tabular-nums">
                  <span className="sr-only">starts at </span>
                  {timeLabel(scene.startSeconds)}
                </span>
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-3">
              <p className="text-sm text-pretty break-words text-muted-foreground">
                <span className="font-medium">Visual: </span>
                {scene.visual ?? <span className="italic">No visual note</span>}
              </p>
              <ScriptText body={scene.narration} numbering={body} sourcesAt={sourcesAt} className="text-[0.95rem]" />
            </div>
          </li>
        ))}
      </ol>
      <p className="text-sm text-muted-foreground tabular-nums">
        {list.length === 1 ? "1 scene" : `${list.length} scenes`}
        {words === null ? "" : `, about ${durationLabel(spokenSeconds(words))} to say`}. Times are where each scene begins when the script
        is read at an unhurried pace.
      </p>
    </div>
  )
}
