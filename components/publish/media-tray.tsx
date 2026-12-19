"use client"

import { useRef } from "react"

import { ImagesIcon, XIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Progress } from "@/components/ui/progress"
import { MediaThumb } from "@/components/publish/media-thumb"
import { ACCEPT, MAX_MEDIA_PER_POST, type MediaView } from "@/lib/media-rules"

/** A file on the draft: on its way up, in, or refused. */
export type TrayItem = {
  key: string
  name: string
  kind: "image" | "video"
  /** 0 to 1 while it is uploading. */
  progress: number
  /** Set once it is in. */
  media?: MediaView
  altText: string
  error?: string
}

type Props = {
  items: TrayItem[]
  /** False where the deployment has no bucket yet. */
  storageReady: boolean
  onAdd: (files: File[]) => void
  onRemove: (key: string) => void
  onAltText: (key: string, text: string) => void
}

/* The files on a draft. Each goes straight from here to storage; the
   draft only ever holds the ones that arrived and were checked. */
export function MediaTray({ items, storageReady, onAdd, onRemove, onAltText }: Props) {
  const picker = useRef<HTMLInputElement>(null)
  const full = items.length >= MAX_MEDIA_PER_POST

  return (
    <div className="flex flex-col gap-3">
      {items.length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {items.map((item) => (
            <li key={item.key} className="flex flex-col gap-2">
              <div className="relative">
                <MediaThumb media={{ kind: item.kind, url: item.media?.url ?? null, altText: item.altText, filename: item.name }} />
                <Button
                  type="button"
                  variant="secondary"
                  size="icon-xs"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => onRemove(item.key)}
                  className="absolute top-1 right-1"
                >
                  <XIcon />
                </Button>
                {!item.media && !item.error ? (
                  <Progress
                    value={Math.round(item.progress * 100)}
                    aria-label={`Uploading ${item.name}`}
                    className="absolute inset-x-1 bottom-1"
                  />
                ) : null}
              </div>
              {item.error ? (
                <p role="alert" className="text-xs text-destructive">
                  {item.error}
                </p>
              ) : item.media?.kind === "image" ? (
                <Input
                  value={item.altText}
                  onChange={(event) => onAltText(item.key, event.target.value)}
                  placeholder="Describe the image"
                  aria-label={`Description of ${item.name}, for people who cannot see it`}
                  maxLength={2000}
                />
              ) : (
                <p className="truncate text-xs text-muted-foreground">
                  {item.media ? item.name : `Uploading ${Math.round(item.progress * 100)}%`}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      <input
        ref={picker}
        type="file"
        multiple
        accept={ACCEPT}
        hidden
        onChange={(event) => {
          onAdd([...(event.target.files ?? [])])
          // So choosing the same file again is still a change.
          event.target.value = ""
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" disabled={!storageReady || full} onClick={() => picker.current?.click()}>
          <ImagesIcon data-icon="inline-start" />
          Add images or video
        </Button>
        <p className="text-xs text-muted-foreground">
          {!storageReady
            ? "Uploads are not set up on this deployment yet (it needs its storage bucket)."
            : full
              ? `A post can have up to ${MAX_MEDIA_PER_POST} files.`
              : "JPEG, PNG, WebP or GIF up to 20 MB; MP4 or MOV up to 1,000 MB."}
        </p>
      </div>
    </div>
  )
}
