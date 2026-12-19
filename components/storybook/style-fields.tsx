"use client"

import { useId } from "react"

import { WarningCircleIcon } from "@/components/icons"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Choices } from "@/components/storybook/choices"
import { familyOf } from "@/components/storybook/fonts"
import { colourNotice } from "@/components/storybook/opening"
import { COLOURS, FONTS, SIZES, type FontKey, type SizeKey, type Style } from "@/lib/storybook/rules"

/** The look of the words and the paper: of the whole book, or of one page. */
export function StyleFields({ style, onChange }: { style: Style; onChange: (change: Partial<Style>, field: string | null) => void }) {
  const id = useId()
  const notice = colourNotice(style)
  return (
    <div className="flex flex-col gap-4">
      <Field>
        <FieldLabel htmlFor={`${id}-font`}>Font</FieldLabel>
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
                  <span className="text-muted-foreground">{font.note}</span>
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      <Choices
        legend="Size"
        options={SIZES.map(({ key, label }) => ({ value: key, label }))}
        value={style.size}
        onChange={(size) => onChange({ size: size as SizeKey }, null)}
      />
      <Choices
        legend="Words"
        options={[
          { value: "start", label: "From the side" },
          { value: "center", label: "Centred" },
        ]}
        value={style.align}
        onChange={(align) => onChange({ align: align as Style["align"] }, null)}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-xs font-medium">Colours</legend>
        <div className="flex flex-wrap gap-2">
          {COLOURS.map(({ label, paper, ink }) => (
            <button
              key={label}
              type="button"
              aria-pressed={style.paper === paper && style.ink === ink}
              aria-label={label}
              title={label}
              onClick={() => onChange({ paper, ink }, null)}
              className="size-8 rounded-md border font-heading text-sm font-medium outline-offset-2 outline-primary focus-visible:outline-2 aria-pressed:outline-2"
              style={{ backgroundColor: paper, color: ink }}
            >
              A
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-4">
          <Colour id={`${id}-paper`} label="Paper" value={style.paper} onChange={(paper) => onChange({ paper }, "paper")} />
          <Colour id={`${id}-ink`} label="Words" value={style.ink} onChange={(ink) => onChange({ ink }, "ink")} />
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
