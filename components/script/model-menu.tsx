"use client"

import { CaretDownIcon, KeyIcon } from "@phosphor-icons/react"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ProviderLogo } from "@/components/script/provider-logo"
import { ownChoice, ownModel, PROVIDERS, type ModelChoice, type ModelOption } from "@/lib/script/providers"
import { cn } from "@/lib/utils"

type Props = {
  choice: ModelChoice
  onChoice: (choice: ModelChoice) => void
  /** What the studio's own model is called, and whether this deployment has it. */
  studioModel: string
  studioReady: boolean
  /** Every service a creator can bring a key for, with the end of their key where they have one. */
  options: ModelOption[]
  /** Opens where keys are added and removed. */
  onKeys: () => void
  disabled?: boolean
}

/** The model a choice names, for the trigger. */
export function chosenName(choice: ModelChoice, studioModel: string): string {
  return ownModel(choice)?.model.name ?? studioModel
}

/* Which model writes the next script, at the foot of the box. It reads
   as a quiet label with a caret, like the Script menu in the header, and
   opens to the studio's own model first, then, under each service the
   creator has brought a key for, that service's models. A service they
   have no key for is not offered, since it cannot write: the way to it is
   the last item, which opens the keys. */
export function ModelMenu({ choice, onChoice, studioModel, studioReady, options, onKeys, disabled }: Props) {
  const own = options.filter((option) => option.keyHint !== null)
  const name = chosenName(choice, studioModel)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={`Model: ${name}`}
        className={cn(
          "flex h-6 max-w-48 cursor-pointer items-center gap-1 px-1.5 text-xs font-medium text-foreground transition-colors duration-150",
          "outline-none hover:bg-muted focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-popup-open:bg-muted",
        )}
      >
        <span className="truncate">{name}</span>
        <CaretDownIcon aria-hidden className="size-3 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-auto min-w-56">
        <DropdownMenuRadioGroup value={choice} onValueChange={(value) => onChoice(value as ModelChoice)}>
          <DropdownMenuGroup>
            <DropdownMenuLabel>Written by</DropdownMenuLabel>
            <DropdownMenuRadioItem value="studio" disabled={!studioReady} className="flex-col items-start gap-0 py-1.5">
              {studioModel}
              <span className="font-normal text-muted-foreground">
                {studioReady ? "Included with WeBuddhist Create" : "Not set up here"}
              </span>
            </DropdownMenuRadioItem>
          </DropdownMenuGroup>
          {own.map((option) => (
            <DropdownMenuGroup key={option.provider}>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="flex items-center gap-1.5">
                <ProviderLogo provider={option.provider} className="size-3.5" />
                {PROVIDERS[option.provider].name}
                <span className="font-normal">· your key ending in {option.keyHint}</span>
              </DropdownMenuLabel>
              {PROVIDERS[option.provider].models.map((model) => (
                <DropdownMenuRadioItem key={model.id} value={ownChoice(option.provider, model.id)}>
                  {model.name}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuGroup>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onKeys}>
          <KeyIcon />
          {own.length > 0 ? "Your keys" : "Use your own key"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
