"use client"

import { useTranslations } from "next-intl"

import { CaretDownIcon } from "@/components/icons"
import { SkillIcon, skillIcon } from "@/components/script/skill-icons"
import { useSkillWords } from "@/components/script/skill-words"
import { InputGroupButton } from "@/components/ui/input-group"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItemText,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SKILLS, STORY, type Skill } from "@/lib/script/skills"

/* The Write page's choice of format, at the foot of the box beside the
   length: the studio's own story, or one of the skills. Skills have no
   page of their own: they are here, always in sight, where a story is
   asked for. */
export function SkillPicker({ skill, onSkill, disabled }: { skill: Skill; onSkill: (skill: Skill) => void; disabled?: boolean }) {
  const t = useTranslations("script.skillPicker")
  const words = useSkillWords()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<InputGroupButton variant="outline" size="sm" aria-label={t("change", { name: words.name(skill) })} />}
        disabled={disabled}
      >
        <SkillIcon id={skill.id} data-icon="inline-start" className="text-primary" />
        {words.name(skill)}
        <CaretDownIcon
          data-icon="inline-end"
          className="transition-transform group-aria-expanded/button:rotate-180 motion-reduce:transition-none"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" className="w-80 max-w-(--available-width)">
        <DropdownMenuRadioGroup
          value={skill.id}
          onValueChange={(id: string) => onSkill([STORY, ...SKILLS].find((each) => each.id === id) ?? STORY)}
        >
          <Choice skill={STORY} />
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuLabel>{t("skills")}</DropdownMenuLabel>
            {SKILLS.map((each) => (
              <Choice key={each.id} skill={each} />
            ))}
          </DropdownMenuGroup>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Choice({ skill }: { skill: Skill }) {
  const words = useSkillWords()
  return (
    <DropdownMenuRadioItem value={skill.id} className="items-start gap-3 px-3">
      <DropdownMenuItemText icon={skillIcon(skill.id)} name={words.name(skill)} note={words.summary(skill)} />
    </DropdownMenuRadioItem>
  )
}
