"use client"

import { useState } from "react"
import Link from "next/link"
import { useMutation } from "@tanstack/react-query"

import {
  ArrowClockwiseIcon,
  ArrowSquareOutIcon,
  CalendarBlankIcon,
  CheckIcon,
  PencilSimpleIcon,
  WarningCircleIcon,
} from "@/components/icons"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { LocalTime } from "@/components/local-time"
import { DeletePostButton } from "@/components/publish/delete-post-button"
import { MediaThumb } from "@/components/publish/media-thumb"
import { NetworkIcon } from "@/components/publish/network-icon"
import { ScheduleDialog } from "@/components/publish/schedule-dialog"
import { PostStatusBadge, TargetStatusBadge } from "@/components/publish/status"
import { usePostStatus } from "@/components/publish/use-post-status"
import {
  markTargetPublishedAction,
  reschedulePostAction,
  retryTargetAction,
  unschedulePostAction,
  type ActionResult,
} from "@/app/studio/publish/actions"
import type { PostView, TargetView } from "@/lib/posts"
import { getRules, networkName } from "@/lib/publish/registry"
import { cn } from "@/lib/utils"

type Props = {
  post: PostView
  workerOn: boolean
}

function useAction<T>(action: (input: T) => Promise<ActionResult>, onError: (message: string | null) => void) {
  return useMutation({
    mutationFn: async (input: T) => {
      const result = await action(input)
      if (!result.ok) throw new Error(result.message)
    },
    onMutate: () => onError(null),
    onError: (failure) => onError(failure.message),
  })
}

/* A post that has left the composer: what will be or was sent, and how
   each account is getting on. A scheduled post can be moved, or taken back
   to a draft to edit. A sent one is kept current while anything is still
   moving. */
export function PostProgress({ post: initial, workerOn: initialWorkerOn }: Props) {
  const { post, workerOn } = usePostStatus(initial, initialWorkerOn)
  const [error, setError] = useState<string | null>(null)
  const moving = post.status === "publishing"
  const scheduled = post.status === "scheduled"
  const reschedule = useAction((when: { at: string; timezone: string | null }) => reschedulePostAction(post.id, when), setError)
  const unschedule = useAction(() => unschedulePostAction(post.id), setError)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <PostStatusBadge status={post.status} />
        <span className="text-xs text-muted-foreground">
          {scheduled && post.scheduledAt ? (
            <>
              Goes out <LocalTime iso={post.scheduledAt} />
            </>
          ) : post.publishedAt ? (
            <>
              Finished <LocalTime iso={post.publishedAt} />
            </>
          ) : (
            <>
              Updated <LocalTime iso={post.updatedAt} />
            </>
          )}
        </span>
      </div>

      {(moving || scheduled) && !workerOn ? (
        <Alert>
          <WarningCircleIcon />
          <AlertTitle>Nothing is sending posts on this machine</AlertTitle>
          <AlertDescription>
            The publish worker is off, so this post will wait. Set <code className="font-mono">PUBLISH_WORKER=on</code> in{" "}
            <code className="font-mono">.env.local</code> and restart the server.
          </AlertDescription>
        </Alert>
      ) : null}

      {scheduled ? (
        <div className="flex flex-wrap items-center gap-2">
          <ScheduleDialog
            trigger={
              <Button variant="outline">
                <CalendarBlankIcon data-icon="inline-start" />
                Change the time
              </Button>
            }
            title="Move this post"
            confirmLabel="Move"
            current={post.scheduledAt}
            pending={reschedule.isPending}
            onConfirm={(when) => reschedule.mutate(when)}
          />
          <Button variant="outline" disabled={unschedule.isPending} onClick={() => unschedule.mutate(undefined)}>
            {unschedule.isPending ? <Spinner data-icon="inline-start" /> : <PencilSimpleIcon data-icon="inline-start" />}
            Edit (takes it off the schedule)
          </Button>
        </div>
      ) : null}

      {post.body.trim() ? (
        <p className="rounded-lg border bg-muted/30 p-4 text-sm leading-relaxed whitespace-pre-wrap">{post.body}</p>
      ) : null}

      {post.media.length > 0 ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {post.media.map((media) => (
            <li key={media.id}>
              <MediaThumb media={media} />
            </li>
          ))}
        </ul>
      ) : null}

      <ul className="flex flex-col overflow-hidden rounded-lg border">
        {post.targets.map((target) => (
          <TargetRow key={target.id} target={target} scheduled={scheduled} onError={setError} />
        ))}
      </ul>

      {error ? (
        <Alert variant="destructive" role="alert">
          <WarningCircleIcon />
          <AlertTitle>That did not work</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" render={<Link href="/studio/publish/gallery" />} nativeButton={false}>
          Back to gallery
        </Button>
        <div className="ml-auto">
          <DeletePostButton
            postId={post.id}
            description={
              scheduled
                ? "The post will not go out, and it will be gone from the studio."
                : "This removes the post from the studio. Anything already published stays on the network it went to."
            }
            disabled={moving}
            onError={setError}
          />
        </div>
      </div>
    </div>
  )
}

/* One account the post goes to: the network's mark, whose account, and how
   it went there. A disconnected account says so in words. Where
   disconnecting also forgot the account and unlinked the post from it
   (NetworkRules.forgetsOnDisconnect: YouTube) it is greyed with a dashed
   edge, as in the gallery, and the network's name stands in for the
   account's. Elsewhere the account is only signed out and the post still
   linked, so it keeps its colour. */
function TargetRow({ target, scheduled, onError }: { target: TargetView; scheduled: boolean; onError: (message: string | null) => void }) {
  const retry = useAction(() => retryTargetAction(target.id), onError)
  const confirm = useAction(() => markTargetPublishedAction(target.id), onError)
  const canRetry = target.status === "failed" || target.status === "uncertain"
  const busy = retry.isPending || confirm.isPending
  const network = networkName(target.network)
  const gone = !target.accountConnected
  const forgotten = gone && getRules(target.network)?.forgetsOnDisconnect === true
  const about = forgotten
    ? ["Account disconnected"]
    : [network, target.accountHandle ? `@${target.accountHandle}` : null, gone ? "Disconnected" : null].filter(Boolean)

  return (
    <li className="flex flex-col gap-2 border-b p-4 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={cn("flex size-9 shrink-0 items-center justify-center rounded-md border bg-muted/50", forgotten && "border-dashed")}
          >
            <NetworkIcon network={target.network} muted={forgotten} className="size-5" />
          </span>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium">{forgotten ? network : target.accountName}</span>
            <span className="truncate text-xs text-muted-foreground">{about.join(" · ")}</span>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {/* Before its time a target has no status worth showing: the post's own says "Scheduled". */}
          {scheduled ? null : <TargetStatusBadge status={target.status} />}
          {target.externalUrl ? (
            <Button
              variant="outline"
              size="sm"
              render={<a href={target.externalUrl} target="_blank" rel="noreferrer" />}
              nativeButton={false}
            >
              View
              <ArrowSquareOutIcon data-icon="inline-end" />
            </Button>
          ) : null}
          {target.status === "uncertain" ? (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => confirm.mutate(undefined)}>
              {confirm.isPending ? <Spinner data-icon="inline-start" /> : <CheckIcon data-icon="inline-start" />}
              It did go out
            </Button>
          ) : null}
          {canRetry ? (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => retry.mutate(undefined)}>
              {retry.isPending ? <Spinner data-icon="inline-start" /> : <ArrowClockwiseIcon data-icon="inline-start" />}
              Try again
            </Button>
          ) : null}
        </div>
      </div>
      {target.bodyOverride ? (
        <p className="border-l-2 pl-3 text-xs leading-relaxed whitespace-pre-wrap text-muted-foreground">{target.bodyOverride}</p>
      ) : null}
      <TargetNote target={target} />
    </li>
  )
}

/** The line under an account that says why, or what happens next. */
function TargetNote({ target }: { target: TargetView }) {
  if (target.status === "failed" || target.status === "uncertain") {
    return <p className="text-xs text-destructive">{target.errorMessage ?? "No reason was given."}</p>
  }
  if (target.status === "queued" && target.errorMessage && target.runAt) {
    return (
      <p className="text-xs text-muted-foreground">
        {target.errorMessage} Trying again at <LocalTime iso={target.runAt} /> (attempt {target.attemptCount + 1}).
      </p>
    )
  }
  if (target.status === "processing") {
    return <p className="text-xs text-muted-foreground">The network has the post and is still working on it.</p>
  }
  return null
}
