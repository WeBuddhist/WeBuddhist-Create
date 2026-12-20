"use client"

import { useId } from "react"
import { cn } from "cn"

/** A few choices side by side, one of them chosen: radio buttons, drawn as a row of buttons. */
export function Choices<T extends string>({
  legend,
  options,
  value,
  onChange,
  className,
}: {
  legend: string
  options: readonly { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  /** For the row, to set how many stand beside each other. */
  className?: string
}) {
  const name = useId()
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-xs font-medium">{legend}</legend>
      <div className={cn("flex flex-wrap gap-1", className)}>
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-8 flex-auto cursor-pointer items-center justify-center rounded-md border px-2 py-1 text-center text-xs outline-primary hover:bg-muted has-checked:border-primary has-checked:font-medium has-focus-visible:outline-2"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
