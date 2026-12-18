import { createElement } from "react"
import type { Icon, IconProps } from "@phosphor-icons/react"
import {
  BalloonIcon,
  CalendarBlankIcon,
  FlowerLotusIcon,
  LifebuoyIcon,
  PenNibIcon,
  QuotesIcon,
  TextAaIcon,
} from "@phosphor-icons/react/dist/ssr"

/* Each skill's icon (lib/script/skills.ts), in the Write page's picker. The studio's own story has the Write pen. */
const icons: Record<string, Icon> = {
  story: PenNibIcon,
  jataka: BalloonIcon,
  "verse-explainer": QuotesIcon,
  "one-word": TextAaIcon,
  "everyday-problem": LifebuoyIcon,
  "guided-meditation": FlowerLotusIcon,
  "holy-day": CalendarBlankIcon,
}

export const skillIcon = (id: string): Icon => icons[id] ?? PenNibIcon

/** A skill's icon, as an element. */
export const SkillIcon = ({ id, ...props }: IconProps & { id: string }) => createElement(skillIcon(id), props)
