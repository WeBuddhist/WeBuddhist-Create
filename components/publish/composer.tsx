"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useMutation } from "@tanstack/react-query"
import { CalendarBlankIcon, CheckIcon, PaperPlaneTiltIcon, WarningCircleIcon } from "@phosphor-icons/react"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { AccountPicker } from "@/components/publish/account-picker"
import { DeletePostButton } from "@/components/publish/delete-post-button"
import { MediaTray } from "@/components/publish/media-tray"
import { NetworkIcon } from "@/components/publish/network-icon"
import { NetworkTabs, type NetworkDraft } from "@/components/publish/network-tabs"
import { ScheduleDialog } from "@/components/publish/schedule-dialog"
import { unwrap } from "@/components/publish/unwrap"
import { useMediaUploads } from "@/components/publish/use-media-uploads"
import {
  publishNowAction,
  saveDraftAction,
  schedulePostAction,
  startDraftAction,
  type DraftPayload,
  type WhenPayload,
} from "@/app/studio/publish/actions"
import { postable } from "@/lib/media-rules"
import type { PostView } from "@/lib/posts"
import { getRules } from "@/lib/publish/registry"
import type { Issue, NetworkRules } from "@/lib/publish/types"
import type { AccountView } from "@/lib/social-accounts"
import { cn } from "@/lib/utils"

type Props = {
  /** The draft being written, or null in the blank composer, where there is none yet. */
  post: PostView | null
  accounts: AccountView[]
  /** The networks this deployment can connect, for the picker to point to those not connected yet. */
  connectable: string[]
  /** False where the deployment has no bucket yet. */
  storageReady: boolean
}

/** A network's settings before the creator has touched them. */
const defaultsOf = (rules: NetworkRules) =>
  Object.fromEntries(rules.options.flatMap((field) => (field.type === "select" ? [[field.name, field.default]] : [])))

const AUTOSAVE_MS = 1200
/** The line under the buttons. A button that cannot be pressed points to it for the reason. */
const STATUS_ID = "composer-status"

/* Where a draft is written: the text and files every network shares, the
   accounts it goes to (account-picker.tsx), and beside them one panel per
   network for what differs there (network-tabs.tsx). The draft saves
   itself as it changes. The same rules that mark a problem here run again
   on the server when the post is published or scheduled (lib/posts.ts).

   It opens on a draft, or blank (`post` is null) on the publisher's front
   page. Blank, there is no draft to save into until there is something to
   keep: the first save makes one, or publishing does, whichever is first.

   A page that is left is not taken down: Next hides it with everything in
   it as it was, and shows it again on the way back (cacheComponents in
   next.config.ts). That suits a draft still being written. A post that was
   sent or deleted has left the composer for good, so what was written for
   it is dropped and a new composer put in its place (the key). That waits
   for the page to be hidden, so the composer does not go blank in front of
   the creator while the next page is on its way; if the page was already
   left when the answer came, it happens at once. */
export function Composer(props: Props) {
  const [round, setRound] = useState(0)
  const shown = useRef(false)
  const postLeft = useRef(false)
  useLayoutEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
      if (!postLeft.current) return
      postLeft.current = false
      setRound((current) => current + 1)
    }
  }, [])
  function startOver() {
    if (shown.current) postLeft.current = true
    else setRound((current) => current + 1)
  }
  return <ComposerForm key={round} {...props} onPostLeft={startOver} />
}

function ComposerForm({
  post,
  accounts,
  connectable,
  storageReady,
  onPostLeft,
}: Props & { /** The post was sent or deleted. */ onPostLeft: () => void }) {
  const [body, setBody] = useState(post?.body ?? "")
  const [selected, setSelected] = useState(() => new Set(post?.targets.map((target) => target.accountId)))
  // Both keyed by network; seeded from what the draft's targets were saved with.
  const [overrides, setOverrides] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      (post?.targets ?? []).flatMap((target) => (target.bodyOverride === null ? [] : [[target.network, target.bodyOverride]])),
    ),
  )
  const [options, setOptions] = useState<Record<string, Record<string, unknown>>>(() =>
    Object.fromEntries((post?.targets ?? []).map((target) => [target.network, target.options])),
  )
  const [error, setError] = useState<string | null>(null)
  const { items, ready, uploading, add, remove, describe, stopOnLeave } = useMediaUploads(post?.media ?? [])

  // The draft's id, once it has one; what can only be done to a saved draft waits for it.
  const [draftId, setDraftId] = useState(post?.id ?? null)
  // The one request for a new draft, shared, so a save and a click on
  // "Publish now" at the same moment make one draft and not two.
  const starting = useRef<Promise<string> | null>(null)
  function draftIdOrNew(): Promise<string> {
    if (post) return Promise.resolve(post.id)
    starting.current ??= startDraftAction().then(
      (id) => {
        setDraftId(id)
        return id
      },
      (failure: unknown) => {
        // Nothing was made: the next save or click asks again.
        starting.current = null
        throw failure
      },
    )
    return starting.current
  }

  const chosen = accounts.filter((account) => selected.has(account.id) && account.status === "active")

  // One entry per network among the chosen accounts, with what it makes of the draft.
  const networks = useMemo<NetworkDraft[]>(() => {
    const ids = [...new Set(chosen.map((account) => account.network))]
    const empty = body.trim() === "" && ready.length === 0
    return ids.flatMap((id) => {
      const rules = getRules(id)
      if (!rules) return []
      const settings = { ...defaultsOf(rules), ...options[id] }
      const own = id in overrides ? overrides[id] : null
      const issues: Issue[] = rules
        .validate({ body: own?.trim() ? own : body, media: ready.filter(postable), options: settings })
        // A draft nobody has started is not "wrong" yet; the buttons simply wait.
        .filter((issue) => !(empty && (issue.code === "empty" || issue.code === "media_required")))
      return [{ id, rules, settings, own, issues, blocked: issues.some((issue) => issue.level === "error") }]
    })
    // `chosen` and `ready` are derived from these on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [body, selected, accounts, items, overrides, options])

  const payload: DraftPayload = {
    body,
    accountIds: chosen.map((account) => account.id),
    media: ready.map((file) => ({ id: file.id, altText: file.altText })),
    overrides: Object.fromEntries(networks.flatMap((network) => (network.own === null ? [] : [[network.id, network.own]]))),
    options: Object.fromEntries(networks.map((network) => [network.id, network.settings as Record<string, string>])),
  }
  const snapshot = JSON.stringify(payload)

  const save = useMutation({ mutationFn: async (input: DraftPayload) => unwrap(saveDraftAction(await draftIdOrNew(), input)) })
  const publish = useMutation({
    mutationFn: async () => unwrap(publishNowAction(await draftIdOrNew(), payload, !post)),
    onMutate: () => setError(null),
    onSuccess: onPostLeft,
    onError: (failure) => setError(failure.message),
  })
  const schedule = useMutation({
    mutationFn: async (when: WhenPayload) => unwrap(schedulePostAction(await draftIdOrNew(), payload, when, !post)),
    onMutate: () => setError(null),
    onSuccess: onPostLeft,
    onError: (failure) => setError(failure.message),
  })
  // A post that was sent is on its way out of the composer: the page is about
  // to show how it is getting on instead (showProgress in the actions). Until
  // it does, the composer stays as it was while sending, so nothing more is
  // saved to, or sent from, a post that is no longer a draft.
  const publishing = publish.isPending || publish.isSuccess
  const scheduling = schedule.isPending || schedule.isSuccess
  const sending = publishing || scheduling

  // In the blank composer, ticking accounts is not yet something to keep: a
  // draft is begun by text, a file, or a network's own wording or settings.
  const begun =
    draftId !== null || body.trim() !== "" || ready.length > 0 || Object.keys(overrides).length > 0 || Object.keys(options).length > 0

  // Save the draft a moment after it stops changing. What was last saved is
  // remembered, so opening a draft and changing nothing saves nothing.
  const [saved, setSaved] = useState(snapshot)
  const { mutate: saveNow } = save
  useEffect(() => {
    if (snapshot === saved || sending || !begun) return
    const timer = setTimeout(() => {
      setSaved(snapshot)
      saveNow(JSON.parse(snapshot) as DraftPayload)
    }, AUTOSAVE_MS)
    return () => clearTimeout(timer)
  }, [snapshot, saved, sending, begun, saveNow])

  function toggleAccount(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function setOverride(network: string, text: string | null) {
    setOverrides((current) => {
      const next = { ...current }
      if (text === null) delete next[network]
      else next[network] = text
      return next
    })
  }

  const blocked = networks.some((network) => network.blocked)
  const something = body.trim() !== "" || ready.length > 0
  const canSend = !sending && !uploading && something && chosen.length > 0 && !blocked
  const whyNot = sending
    ? null
    : uploading
      ? "Waiting for the uploads to finish."
      : accounts.length === 0
        ? "Connect an account to publish this."
        : chosen.length === 0
          ? "Choose at least one account."
          : !something
            ? "Write something or add a file."
            : blocked
              ? "Fix what is marked for each network first."
              : null

  return (
    <form
      ref={stopOnLeave}
      className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]"
      onSubmit={(event) => {
        event.preventDefault()
        if (canSend) publish.mutate()
      }}
    >
      <div className="flex min-w-0 flex-col gap-6">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="post-body">Post</FieldLabel>
            <Textarea
              id="post-body"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="What do you want to share?"
              rows={8}
              aria-describedby="post-body-count"
              className="min-h-40"
            />
            <FieldDescription id="post-body-count" className="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
              <BodyCounts body={body} networks={networks} hasAccounts={accounts.length > 0} />
            </FieldDescription>
          </Field>

          <MediaTray items={items} storageReady={storageReady} onAdd={add} onRemove={remove} onAltText={describe} />

          <AccountPicker accounts={accounts} connectable={connectable} selected={selected} onToggle={toggleAccount} />
        </FieldGroup>

        {error ? (
          <Alert variant="destructive" role="alert">
            <WarningCircleIcon />
            <AlertTitle>That did not work</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!canSend} aria-describedby={whyNot ? STATUS_ID : undefined}>
              {publishing ? <Spinner data-icon="inline-start" /> : <PaperPlaneTiltIcon data-icon="inline-start" />}
              Publish now
            </Button>
            <ScheduleDialog
              trigger={
                <Button type="button" variant="outline" disabled={!canSend} aria-describedby={whyNot ? STATUS_ID : undefined}>
                  <CalendarBlankIcon data-icon="inline-start" />
                  Schedule
                </Button>
              }
              title="Schedule this post"
              confirmLabel="Schedule"
              pending={scheduling}
              onConfirm={(when) => schedule.mutate(when)}
            />
            {/* A draft was opened from the gallery, so it offers the way back; the blank composer is the front page. */}
            {post ? (
              <Button variant="ghost" render={<Link href="/studio/publish/gallery" />} nativeButton={false}>
                Back to gallery
              </Button>
            ) : null}
            {/* Nothing to delete until the draft exists. It sits alone on the trailing edge, so nothing moves when it appears. */}
            {draftId ? (
              <div className="ms-auto">
                <DeletePostButton
                  postId={draftId}
                  description="The draft and what you have written in it will be gone."
                  disabled={sending}
                  onDeleted={onPostLeft}
                  onError={setError}
                />
              </div>
            ) : null}
          </div>
          <p id={STATUS_ID} className="flex min-h-4 items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
            {whyNot ??
              (save.isPending ? (
                "Saving the draft…"
              ) : save.isError ? (
                <span className="text-destructive">The draft could not be saved: {save.error.message}</span>
              ) : save.isSuccess && snapshot === saved ? (
                <>
                  {/* In the blank composer, say where it went: it is not on this page's address. */}
                  <CheckIcon aria-hidden className="size-3.5" /> {post ? "Draft saved" : "Saved as a draft in your gallery"}
                </>
              ) : null)}
          </p>
        </div>
      </div>

      <NetworkTabs
        networks={networks}
        chosen={chosen}
        body={body}
        media={ready}
        hasAccounts={accounts.length > 0}
        onOverride={setOverride}
        onOption={(network, name, value) => setOptions((current) => ({ ...current, [network]: { ...current[network], [name]: value } }))}
      />
    </form>
  )
}

/* Under the text: how long it is by each chosen network's own count,
   against that network's limit. Past the limit it says by how much, so the
   colour is not the only sign. */
function BodyCounts({ body, networks, hasAccounts }: { body: string; networks: NetworkDraft[]; hasAccounts: boolean }) {
  if (networks.length === 0) {
    return (
      <span>
        {body.length.toLocaleString("en")} characters.{hasAccounts ? " Choose an account to see its limit." : ""}
      </span>
    )
  }
  return networks.map(({ id, rules, own }) => {
    const count = rules.countText(body)
    const over = count - rules.maxChars
    // A network with its own text is counted in its own panel.
    const ownText = Boolean(own?.trim())
    return (
      <span key={id} className={cn("inline-flex items-center gap-1", !ownText && over > 0 && "font-medium text-destructive")}>
        <NetworkIcon network={id} className="size-3.5" />
        {ownText ? (
          `${rules.name}: own text`
        ) : (
          <>
            {rules.name} {count.toLocaleString("en")} / {rules.maxChars.toLocaleString("en")}
            {over > 0 ? ` (${over.toLocaleString("en")} over)` : ""}
          </>
        )}
      </span>
    )
  })
}
