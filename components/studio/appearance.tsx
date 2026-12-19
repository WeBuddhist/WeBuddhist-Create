"use client"

import { useSyncExternalStore } from "react"
import { useTheme } from "next-themes"

import { DesktopIcon, MoonIcon, SunIcon, type Icon } from "@/components/icons"

/* Light, dark or the system's choice: three radio buttons, so the arrow
   keys move between them. The choice holds across pages
   (components/theme-provider.tsx). It is the icons alone, sized for a
   header, and takes its colour from the text around it. */

const choices: { value: string; label: string; icon: Icon }[] = [
  { value: "system", label: "System", icon: DesktopIcon },
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
]

// The choice is the browser's (localStorage), so the server, and the first
// render in the browser, know nothing: no button is checked until mounted.
const subscribe = () => () => {}
const useMounted = () =>
  useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )

export function Appearance({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme()
  const mounted = useMounted()

  return (
    <fieldset className={className}>
      <legend className="sr-only">Appearance</legend>
      <div className="flex">
        {choices.map(({ value, label, icon: Glyph }) => (
          <label
            key={value}
            className="flex size-8 cursor-pointer items-center justify-center rounded-md opacity-70 outline-offset-2 outline-current transition-opacity duration-150 has-checked:bg-current/15 has-checked:opacity-100 has-focus-visible:outline-2 hover:opacity-100"
          >
            <input
              type="radio"
              name="appearance"
              value={value}
              checked={mounted && theme === value}
              onChange={() => setTheme(value)}
              className="sr-only"
            />
            <Glyph className="size-4" aria-hidden />
            <span className="sr-only">{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
