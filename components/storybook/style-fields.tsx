"use client"

import { useId } from "react"
import { useTranslations } from "next-intl"

import { WarningCircleIcon } from "@/components/icons"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Choices } from "@/components/storybook/choices"
import { familyOf } from "@/components/storybook/fonts"
import { COLOURS, FONTS, readable, SIZES, type FontKey, type SizeKey, type Style } from "@/lib/storybook/rules"

/** A colour pair's name in storybook.colours: its English name, in small letters. */
const colourKey = <Label extends string>(label: Label) => label.toLowerCase() as Lowercase<Label>

/** The look of the words and the paper: of the whole book, or of one page. */
export function StyleFields({ style, onChange }: { style: Style; onChange: (change: Partial<Style>, field: string | null) => void }) {
  const t = useTranslations("storybook")
  const id = useId()
  // Colours that are hard to read are said to be.
  const notice = readable(style) ? null : t("styleFields.hardToRead")
  return (
    <div className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor={`${id}-font`}>{t("styleFields.font")}</FieldLabel>
        <Select
          items={FONTS.map(({ key, label }) => ({ value: key, label }))}
          value={style.font}
          onValueChange={(font) => font && onChange({ font: font as FontKey }, null)}
        >
          <SelectTrigger id={`${id}-font`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {FONTS.map((font) => (
                <SelectItem key={font.key} value={font.key}>
                  <span className="text-sm" style={{ fontFamily: familyOf(font.key) }}>
                    {font.label}
                  </span>
                  <span className="text-muted-foreground">{t(`fonts.${font.key}`)}</span>
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <Choices
        legend={t("styleFields.size")}
        options={SIZES.map(({ key }) => ({ value: key, label: t(`sizes.${key}`) }))}
        value={style.size}
        onChange={(size) => onChange({ size: size as SizeKey }, null)}
      />
      <Choices
        legend={t("styleFields.align.legend")}
        options={[
          { value: "start", label: t("styleFields.align.start") },
          { value: "center", label: t("styleFields.align.center") },
        ]}
        value={style.align}
        onChange={(align) => onChange({ align: align as Style["align"] }, null)}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xs font-medium">{t("styleFields.colours")}</legend>
        <div className="flex flex-wrap gap-2">
          {COLOURS.map(({ label, paper, ink }) => {
            const name = t(`colours.${colourKey(label)}`)
            return (
              <button
                key={label}
                type="button"
                aria-pressed={style.paper === paper && style.ink === ink}
                aria-label={name}
                title={name}
                onClick={() => onChange({ paper, ink }, null)}
                className="size-8 rounded-md border font-heading text-sm font-medium outline-offset-2 outline-primary focus-visible:outline-2 aria-pressed:outline-2"
                style={{ backgroundColor: paper, color: ink }}
              >
                {t("styleFields.swatchLetter")}
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap gap-4">
          <Colour
            id={`${id}-paper`}
            label={t("styleFields.paper")}
            value={style.paper}
            onChange={(paper) => onChange({ paper }, "paper")}
          />
          <Colour id={`${id}-ink`} label={t("styleFields.ink")} value={style.ink} onChange={(ink) => onChange({ ink }, "ink")} />
        </div>
        {notice ? (
          <p role="status" className="flex items-start gap-2 text-xs text-pretty text-muted-foreground">
            <WarningCircleIcon className="mt-0.5 shrink-0" />
            {notice}
          </p>
        ) : null}
      </fieldset>
    </div>
  )
}

/** A colour to mix freely, beside its name. */
export function Colour({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 text-xs">
      <input
        id={id}
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-8 w-10 cursor-pointer rounded-md border bg-transparent p-0.5 outline-primary focus-visible:outline-2"
      />
      {label}
    </label>
  )
}
