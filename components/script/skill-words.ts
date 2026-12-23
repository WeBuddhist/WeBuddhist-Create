import { useTranslations } from "next-intl"

import type { Beat, Skill } from "@/lib/script/skills"

type Field = keyof Skill["fields"]

/* What a format is called and how it is described, in the page's language.
   The formats themselves (lib/script/skills.ts) keep their English, since
   the same words are sent to the model; here each is looked up by the
   format's id, and what has no translation is said as the format has it. */
export function useSkillWords() {
  const t = useTranslations("script.skills")
  type Key = Parameters<typeof t>[0]
  const say = (key: string, original: string) => (t.has(key as Key) ? t(key as Key) : original)

  return {
    name: (skill: Skill) => say(`${skill.id}.name`, skill.name),
    summary: (skill: Skill) => say(`${skill.id}.summary`, skill.summary),
    detail: (skill: Skill) => say(`${skill.id}.detail`, skill.detail),
    question: (skill: Skill) => say(`${skill.id}.question`, skill.question),
    placeholder: (skill: Skill) => say(`${skill.id}.placeholder`, skill.placeholder),
    /** The button that asks for a different plan of the same idea. */
    another: (skill: Skill) => say(`${skill.id}.another`, `Ask for another ${skill.name.toLowerCase()}`),
    field: (skill: Skill, key: Field) => ({
      label: say(`${skill.id}.fields.${key}.label`, skill.fields[key].label),
      hint: say(`${skill.id}.fields.${key}.hint`, skill.fields[key].hint),
    }),
    beat: (skill: Skill, beat: Beat) => ({
      label: say(`${skill.id}.beats.${beat.key}.label`, beat.label),
      hint: say(`${skill.id}.beats.${beat.key}.hint`, beat.hint),
    }),
    /** One of the ideas to start from, by its place in the format's list. */
    idea: (skill: Skill, index: number) => {
      const idea = skill.ideas[index]
      return {
        label: say(`${skill.id}.ideas.${index + 1}.label`, idea?.label ?? ""),
        prompt: say(`${skill.id}.ideas.${index + 1}.prompt`, idea?.prompt ?? ""),
      }
    },
  }
}
