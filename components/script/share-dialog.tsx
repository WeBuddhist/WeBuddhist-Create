"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { useTranslations } from "next-intl"

import { CheckIcon, ShareNetworkIcon, WarningCircleIcon, XIcon } from "@/components/icons"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { unwrap } from "@/components/publish/unwrap"
import { shareScriptAction, unshareScriptAction } from "@/app/[locale]/studio/script/actions"
import type { ScriptView } from "@/lib/scripts"
import { MAX_TAG_LENGTH, MAX_TAGS, tidyTags } from "@/lib/script/rules"

/* Sharing a script: putting it in the directory, where every signed-in
   creator can read it and start from it. The dialog says what others will
   and will not see, and asks for the tags the script is found by. They
   begin as the ones proposed when the script was written; the creator
   has the last word on them.

   For a script already shared the same dialog changes its tags, or takes
   it out of the directory again. */
export function ShareDialog({ script }: { script: ScriptView }) {
  const t = useTranslations("script.shareDialog")
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant={script.shared ? "outline" : "default"} />}>
        {script.shared ? <CheckIcon data-icon="inline-start" /> : <ShareNetworkIcon data-icon="inline-start" />}
        {script.shared ? t("shared") : t("share")}
      </DialogTrigger>
      <DialogContent>
        {/* Mounted when opened, so each opening begins from the script as it now is. */}
        {open ? <ShareForm script={script} onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function ShareForm({ script, onDone }: { script: ScriptView; onDone: () => void }) {
  const t = useTranslations("script.shareDialog")
  const actions = useTranslations("common.actions")
  const [tags, setTags] = useState(() => tidyTags(script.tags))
  const [typing, setTyping] = useState("")
  const [error, setError] = useState<string | null>(null)

  // What is still in the box counts as a tag: nobody should have to press Enter before Share.
  const chosen = () => tidyTags([...tags, typing])
  const add = () => {
    setTags(chosen())
    setTyping("")
  }

  const share = useMutation({
    mutationFn: () => unwrap(shareScriptAction(script.id, chosen())),
    onMutate: () => setError(null),
    onError: (failure) => setError(failure.message),
    onSuccess: () => {
      toast.add(
        script.shared
          ? { type: "success", title: t("toast.tagsSaved") }
          : { type: "success", title: t("toast.shared.title"), description: t("toast.shared.body") },
      )
      onDone()
    },
  })
  const unshare = useMutation({
    mutationFn: () => unwrap(unshareScriptAction(script.id)),
    onMutate: () => setError(null),
    onError: (failure) => setError(failure.message),
    onSuccess: () => {
      toast.add({
        type: "success",
        title: t("toast.unshared.title"),
        description: t("toast.unshared.body"),
      })
      onDone()
    },
  })
  const busy = share.isPending || unshare.isPending
  const full = tags.length >= MAX_TAGS

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (chosen().length > 0) share.mutate()
        else setError(t("noTags"))
      }}
    >
      <DialogHeader>
        <DialogTitle>{script.shared ? t("title.shared") : t("title.share")}</DialogTitle>
        <DialogDescription>{t("body", { author: script.authorName })}</DialogDescription>
      </DialogHeader>

      <Field>
        <FieldLabel htmlFor="script-tags">{t("tags")}</FieldLabel>
        {tags.length > 0 ? (
          <ul aria-label={t("chosen")} className="flex flex-wrap gap-1.5">
            {tags.map((tag) => (
              <li key={tag} className="flex items-center rounded-md border bg-muted/50 ps-2 text-xs">
                {tag}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t("removeTag", { tag })}
                  disabled={busy}
                  onClick={() => setTags(tags.filter((kept) => kept !== tag))}
                >
                  <XIcon />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex gap-2">
          <Input
            id="script-tags"
            value={typing}
            onChange={(event) => {
              // A comma ends a tag, as Enter does.
              if (event.target.value.includes(",")) {
                setTags(tidyTags([...tags, ...event.target.value.split(",")]))
                setTyping("")
              } else setTyping(event.target.value)
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && typing.trim()) {
                event.preventDefault()
                add()
              }
            }}
            placeholder={full ? "" : t("placeholder")}
            maxLength={MAX_TAG_LENGTH}
            disabled={busy || full}
            aria-describedby="script-tags-help"
            autoComplete="off"
          />
          <Button type="button" variant="outline" disabled={busy || full || !typing.trim()} onClick={add}>
            {t("add")}
          </Button>
        </div>
        <FieldDescription id="script-tags-help">{full ? t("full", { max: MAX_TAGS }) : t("help", { max: MAX_TAGS })}</FieldDescription>
      </Field>

      {error ? (
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <DialogFooter>
        {script.shared ? (
          <Button type="button" variant="ghost" className="sm:me-auto" disabled={busy} onClick={() => unshare.mutate()}>
            {unshare.isPending ? <Spinner data-icon="inline-start" /> : null}
            {t("stop")}
          </Button>
        ) : (
          <DialogClose render={<Button type="button" variant="outline" />}>{actions("cancel")}</DialogClose>
        )}
        <Button type="submit" disabled={busy}>
          {share.isPending ? <Spinner data-icon="inline-start" /> : null}
          {script.shared ? t("saveTags") : t("share")}
        </Button>
      </DialogFooter>
    </form>
  )
}
