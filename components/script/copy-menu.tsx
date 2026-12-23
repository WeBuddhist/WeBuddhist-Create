"use client"

import { useTranslations } from "next-intl"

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
type Words = ReturnType<typeof useTranslations<"script.copyMenu">>

export function CopyMenu({ script }: { script: ScriptView }) {
  const t = useTranslations("script.copyMenu")
  const actions = useTranslations("common.actions")
  /** Puts `text` on the clipboard, and says whether it got there. */
  const put = async (text: string, said: { copied: string; refused: string }) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.add({ type: "success", title: actions("copied"), description: said.copied })
    } catch {
      toast.add({ type: "error", title: t("failedTitle"), description: said.refused })
    }
  }
  const { pictures, sounds } = storyboardLinks(script)
  const linked = Boolean(pictures || sounds)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" />}>
        <CopyIcon data-icon="inline-start" />
        {actions("copy")}
        <CaretDownIcon
          data-icon="inline-end"
          className="transition-transform group-aria-expanded/button:rotate-180 motion-reduce:transition-none"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-72 max-w-(--available-width)">
        <Choice
          icon={TextAlignLeftIcon}
          name={t("text.name")}
          what={t("text.what")}
          onCopy={() => put(`${script.title}\n\n${plainText(script.body)}`, { copied: t("text.copied"), refused: t("text.refused") })}
        />
        <Choice
          icon={TableIcon}
          name={t("scenes.name")}
          what={t("scenes.what")}
          onCopy={() => put(scenesAsText(script.title, timedScenes(script)), { copied: t("scenes.copied"), refused: t("scenes.refused") })}
        />
        <Choice
          icon={FilmStripIcon}
          name={t("storyboard.name")}
          what={linked ? t("storyboard.what") : t("storyboard.notReady")}
          disabled={!linked}
          onCopy={() => {
            const links = storyboardLinks(script)
            return put(scenesAsText(script.title, timedScenes(script), links), {
              copied: storyboardCopied(t, links),
              refused: t("storyboard.refused"),
            })
          }}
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

/** What the storyboard's copy says it holds: the links it has, pictures, recordings or both. */
const storyboardCopied = (t: Words, links: ReturnType<typeof storyboardLinks>) =>
  links.pictures && links.sounds ? t("storyboard.copiedBoth") : links.sounds ? t("storyboard.copiedSounds") : t("storyboard.copiedPictures")
