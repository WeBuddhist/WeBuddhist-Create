"use client"

import { useCallback, useRef, useState } from "react"
import { useTranslations } from "next-intl"

import type { TrayItem } from "@/components/publish/media-tray"
import { MAX_MEDIA_PER_POST, mediaKindOf, postable, type MediaView } from "@/lib/media-rules"
import { UploadError, uploadFile } from "@/lib/upload-client"

/* The files on a draft, and getting new ones up. Each goes straight from
   the browser to storage (lib/upload-client.ts); the draft only counts the
   ones that arrived and were checked (`ready`). */
export function useMediaUploads(initial: MediaView[]) {
  const t = useTranslations("publish.mediaUploads")
  const [items, setItems] = useState<TrayItem[]>(() =>
    initial
      .filter(postable)
      .map((media) => ({ key: media.id, name: media.filename, kind: media.kind, progress: 1, media, altText: media.altText ?? "" })),
  )
  const uploads = useRef(new Map<string, AbortController>())

  // Leaving the page stops what is still on its way up. Given to the form
  // as its ref: what it returns runs when the form is taken off the page.
  const stopOnLeave = useCallback(() => {
    const running = uploads.current
    return () => running.forEach((upload) => upload.abort())
  }, [])

  const change = (key: string, update: Partial<TrayItem>) =>
    setItems((current) => current.map((item) => (item.key === key ? { ...item, ...update } : item)))

  function add(files: File[]) {
    const room = MAX_MEDIA_PER_POST - items.length
    for (const file of files.slice(0, Math.max(0, room))) {
      const key = crypto.randomUUID()
      const control = new AbortController()
      uploads.current.set(key, control)
      setItems((current) => [...current, { key, name: file.name, kind: mediaKindOf(file.type) ?? "image", progress: 0, altText: "" }])
      uploadFile(file, (progress) => change(key, { progress }), control.signal)
        .then((media) => change(key, { media, progress: 1 }))
        .catch((failure: unknown) => {
          if (control.signal.aborted) return
          change(key, { error: failure instanceof UploadError ? failure.message : t("failed") })
        })
        .finally(() => uploads.current.delete(key))
    }
  }

  function remove(key: string) {
    uploads.current.get(key)?.abort()
    setItems((current) => current.filter((item) => item.key !== key))
  }

  return {
    items,
    /** The files that are in, with the descriptions as they are being typed. */
    ready: items.flatMap((item) => (item.media ? [{ ...item.media, altText: item.altText.trim() || null }] : [])),
    uploading: items.some((item) => !item.media && !item.error),
    add,
    remove,
    describe: (key: string, altText: string) => change(key, { altText }),
    stopOnLeave,
  }
}
