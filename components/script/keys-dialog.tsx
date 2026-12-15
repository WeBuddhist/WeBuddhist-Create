"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { ArrowSquareOutIcon, WarningCircleIcon } from "@phosphor-icons/react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { removeModelKeyAction, saveModelKeyAction } from "@/app/studio/script/actions"
import { ProviderLogo } from "@/components/script/provider-logo"
import { defaultModel, keyProblem, MAX_KEY_LENGTH, PROVIDERS, type ModelOption, type Provider } from "@/lib/script/providers"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Every service a key can be brought for, with the end of the key where one is kept. */
  options: ModelOption[]
  /** A key was checked with its service and kept: that service is now the creator's model. */
  onSaved: (provider: Provider, hint: string) => void
  onRemoved: (provider: Provider) => void
}

/* Where a creator brings a key of their own. Each service has a row: the
   models a key for it can write with, and either the box to paste a key
   into or the end of the key already kept, with the way to replace or
   remove it. Which of the models writes is chosen under the box, not here.

   A key is tried with its service before it is kept, so a key that is
   mistyped or spent is refused here, not on the first script. Once kept,
   a key is never shown again: only its last few characters are. */
export function KeysDialog({ open, onOpenChange, options, onSaved, onRemoved }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Your own keys</DialogTitle>
          <DialogDescription>
            Write with a service on your own account. The key is kept encrypted, used only to write your scripts, and what it writes is
            billed to you by that service.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col divide-y">
          {options.map((option) => (
            <li key={option.provider} className="py-4 first:pt-0 last:pb-0">
              <KeyRow option={option} onSaved={(hint) => onSaved(option.provider, hint)} onRemoved={() => onRemoved(option.provider)} />
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}

function KeyRow({ option, onSaved, onRemoved }: { option: ModelOption; onSaved: (hint: string) => void; onRemoved: () => void }) {
  const { provider, keyHint } = option
  const info = PROVIDERS[provider]
  // A kept key is shown until Replace is asked for; then the box is, until a new key is kept or the change is given up.
  const [replacing, setReplacing] = useState(false)
  const [key, setKey] = useState("")
  const [error, setError] = useState<string | null>(null)
  const inputId = `model-key-${provider}`

  const save = useMutation({
    mutationFn: async () => {
      const result = await saveModelKeyAction(provider, key)
      if (!result.ok) throw new Error(result.message)
      return result.hint
    },
    onMutate: () => setError(null),
    onError: (failure) => setError(failure.message),
    onSuccess: (hint) => {
      setKey("")
      setReplacing(false)
      toast.add({
        type: "success",
        title: `${info.name} key saved`,
        description: `Your scripts are now written with ${defaultModel(provider).name}. The menu under the box has the others.`,
      })
      onSaved(hint)
    },
  })
  const remove = useMutation({
    mutationFn: async () => {
      const result = await removeModelKeyAction(provider)
      if (!result.ok) throw new Error(result.message)
    },
    onMutate: () => setError(null),
    onError: (failure) => setError(failure.message),
    onSuccess: () => {
      toast.add({ type: "success", title: `${info.name} key removed` })
      onRemoved()
    },
  })
  const busy = save.isPending || remove.isPending

  const head = (
    <div className="flex flex-col gap-0.5">
      <span className="flex items-center gap-1.5 text-sm font-medium">
        <ProviderLogo provider={provider} className="size-4" />
        {info.name}
      </span>
      <span className="text-xs text-muted-foreground">{info.models.map((model) => model.name).join(" · ")}</span>
    </div>
  )

  if (keyHint !== null && !replacing) {
    return (
      <div className="flex flex-col gap-2">
        {head}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">Key ending in …{keyHint}</span>
          <div className="flex gap-1">
            <Button type="button" variant="ghost" size="xs" disabled={busy} onClick={() => setReplacing(true)}>
              Replace
            </Button>
            <Button type="button" variant="ghost" size="xs" disabled={busy} onClick={() => remove.mutate()}>
              {remove.isPending ? <Spinner data-icon="inline-start" /> : null}
              Remove
            </Button>
          </div>
        </div>
        {error ? (
          <Alert variant="destructive" role="alert">
            <WarningCircleIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    )
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (busy) return
        // What is plainly not a key is said here, before the service is asked.
        const problem = keyProblem(provider, key)
        if (problem) return setError(problem)
        save.mutate()
      }}
    >
      {head}
      <Field>
        <FieldLabel htmlFor={inputId} className="sr-only">
          {info.name} key
        </FieldLabel>
        <div className="flex gap-2">
          <Input
            id={inputId}
            type="password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            placeholder={`${info.keyPrefix}…`}
            maxLength={MAX_KEY_LENGTH}
            disabled={busy}
            aria-describedby={`${inputId}-help`}
            autoComplete="off"
            spellCheck={false}
          />
          <Button type="submit" variant="outline" disabled={busy || !key.trim()}>
            {save.isPending ? <Spinner data-icon="inline-start" /> : null}
            {save.isPending ? "Checking" : "Save"}
          </Button>
          {replacing ? (
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setReplacing(false)
                setKey("")
                setError(null)
              }}
            >
              Keep the old one
            </Button>
          ) : null}
        </div>
        <FieldDescription id={`${inputId}-help`}>
          {replacing ? `Paste the new key. The one ending in …${keyHint} is kept until this one is accepted.` : "Paste a key from "}
          {replacing ? null : (
            <a href={info.keysHref} target="_blank" rel="noreferrer" className="text-foreground underline underline-offset-4">
              {info.name}
              <ArrowSquareOutIcon aria-hidden className="ml-0.5 inline size-3 align-[-0.125em]" />
            </a>
          )}
          {replacing ? null : ". It is checked with them before it is kept."}
        </FieldDescription>
      </Field>
      {error ? (
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </form>
  )
}
