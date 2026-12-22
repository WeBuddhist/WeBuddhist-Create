"use client"

import { CaretDownIcon, CopyIcon, FilmStripIcon, TableIcon, TextAlignLeftIcon, type Icon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemText,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "@/components/ui/toast"
import type { ScriptView } from "@/lib/scripts"
import { measuredDurations, plainText, scenes, scenesAsText } from "@/lib/script/rules"

/* Every way to copy a finished script, behind one button: its words as
   plain text, its scenes as a table, and the storyboard, which is that
   table with a link to each scene's picture and clip. Each says in a line
   what it puts on the clipboard. The storyboard is always listed, and can
   be chosen once a scene of the script has a picture or a clip: until
   then it would be the scenes table over again. */
export function CopyMenu({ script }: { script: ScriptView }) {
  const { pictures, sounds } = storyboardLinks(script)
  const linked = Boolean(pictures || sounds)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <CopyIcon data-icon="inline-start" />
        Copy
        <CaretDownIcon
          data-icon="inline-end"
          className="transition-transform group-aria-expanded/button:rotate-180 motion-reduce:transition-none"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-72 max-w-(--available-width)">
        <Choice icon={TextAlignLeftIcon} name="Text" what="The title and the words, as plain text" onCopy={() => copyText(script)} />
        <Choice icon={TableIcon} name="Scenes" what="A table with a line for each scene" onCopy={() => copyScenes(script)} />
        <Choice
          icon={FilmStripIcon}
          name="Storyboard"
          what={linked ? "The scenes table, with links to the pictures and recordings" : "Ready once a scene is drawn or recorded"}
          disabled={!linked}
          onCopy={() => copyStoryboard(script)}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Choice({
  icon,
  name,
  what,
  disabled,
  onCopy,
}: {
  icon: Icon
  name: string
  /** What is put on the clipboard, or why nothing can be yet. */
  what: string
  disabled?: boolean
  onCopy: () => void
}) {
  return (
    <DropdownMenuItem className="items-start gap-3 px-3" disabled={disabled} onClick={onCopy}>
      <DropdownMenuItemText icon={icon} name={name} note={what} />
    </DropdownMenuItem>
  )
}

/** A link to each scene's newest picture and to its newest clip, in the scenes' order; a list is left out when no scene has one. */
export function storyboardLinks(script: ScriptView): { pictures?: (string | null)[]; sounds?: (string | null)[] } {
  const list = scenes(script.body)
  const pictures = list.map(
    ({ index }) =>
      script.frames.find((frame) => frame.sceneIndex === index && frame.status === "drawn" && frame.picture?.url)?.picture?.url ?? null,
  )
  const sounds = list.map(
    ({ index }) =>
      script.audio.find((clip) => clip.sceneIndex === index && clip.status === "recorded" && clip.sound?.url)?.sound?.url ?? null,
  )
  return {
    ...(pictures.some((url) => url !== null) ? { pictures } : {}),
    ...(sounds.some((url) => url !== null) ? { sounds } : {}),
  }
}

/** The scenes, timed by their recordings once every one has its own. */
const timedScenes = (script: ScriptView) => scenes(script.body, measuredDurations(script.audio, scenes(script.body).length))

const copyText = (script: ScriptView) =>
  put(`${script.title}\n\n${plainText(script.body)}`, {
    copied: "The script is on your clipboard as plain text, without its source marks.",
    refused: "The browser did not allow it. Select the text and copy it by hand.",
  })

const copyScenes = (script: ScriptView) =>
  put(scenesAsText(script.title, timedScenes(script)), {
    copied:
      "The scenes are on your clipboard as a table: scene, start, end, visual, audio, text, words. Paste it into a spreadsheet or a video tool.",
    refused: "The browser did not allow it. Open the storyboard and copy them by hand.",
  })

function copyStoryboard(script: ScriptView) {
  const links = storyboardLinks(script)
  const [linked, keep] =
    links.pictures && links.sounds
      ? ["a link to each picture and to each recording", "what"]
      : links.sounds
        ? ["and a link to each recording", "the sounds"]
        : ["and a link to each picture", "the pictures"]
  return put(scenesAsText(script.title, timedScenes(script), links), {
    copied: `The storyboard is on your clipboard as a table: scene, start, end, visual, audio, text, words, ${linked}. The links work for an hour; save ${keep} you want to keep.`,
    refused: "The browser did not allow it. Save the pictures and the sounds by hand.",
  })
}

/** Puts `text` on the clipboard, and says whether it got there. */
async function put(text: string, said: { copied: string; refused: string }) {
  try {
    await navigator.clipboard.writeText(text)
    toast.add({ type: "success", title: "Copied", description: said.copied })
  } catch {
    toast.add({ type: "error", title: "Could not copy", description: said.refused })
  }
}
