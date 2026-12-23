"use client"

import { useId } from "react"
import { useTranslations } from "next-intl"

import { Slide } from "@/components/storybook/slide"
import type { MediaView } from "@/lib/media-rules"
import { movable, type Opening } from "@/lib/storybook/rules"

type Placed = Pick<Opening, "pictureId" | "focusX" | "focusY">

/** Which of the book's pictures is on a page, and which part of it shows where its edges are cut. */
export function PictureFields({
  placed,
  pictures,
  ratio,
  onChange,
}: {
  placed: Placed
  pictures: MediaView[]
  /** The width over the height of the part of the book it fills. */
  ratio: number
  onChange: (change: Partial<Placed>, field: string | null) => void
}) {
  const t = useTranslations("storybook.pictureFields")
  const id = useId()
  const picture = pictures.find((one) => one.id === placed.pictureId)
  const moves = picture ? movable(picture, ratio) : { x: false, y: false }
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="min-w-0">
        <legend className="mb-2 text-xs font-medium">{t("legend")}</legend>
        <div className="grid max-h-64 scroll-fade-y grid-cols-3 gap-2 overflow-y-auto p-0.5">
          {pictures.map((picture, index) => (
            <button
              key={picture.id}
              type="button"
              aria-pressed={placed.pictureId === picture.id}
              aria-label={t("picture", { number: index + 1 })}
              onClick={() => onChange({ pictureId: picture.id, focusX: 50, focusY: 50 }, null)}
              className="aspect-4/3 overflow-hidden rounded-md border bg-muted outline-primary focus-visible:outline-2 aria-pressed:outline-2"
            >
              {picture.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- a signed link to the creator's own bucket, good for an hour.
                <img src={picture.url} alt="" loading="lazy" className="size-full object-cover" />
              ) : null}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={placed.pictureId === null}
            onClick={() => onChange({ pictureId: null }, null)}
            className="aspect-4/3 rounded-md border border-dashed text-xs text-muted-foreground outline-primary hover:bg-muted focus-visible:outline-2 aria-pressed:outline-2"
          >
            {t("none")}
          </button>
        </div>
      </fieldset>
      {moves.x || moves.y ? (
        <fieldset className="flex min-w-0 flex-col gap-3">
          <legend className="mb-2 text-xs font-medium">{t("shown")}</legend>
          {moves.x ? (
            <Slide id={`${id}-x`} label={t("leftToRight")} value={placed.focusX} onChange={(focusX) => onChange({ focusX }, "focusX")} />
          ) : null}
          {moves.y ? (
            <Slide id={`${id}-y`} label={t("topToBottom")} value={placed.focusY} onChange={(focusY) => onChange({ focusY }, "focusY")} />
          ) : null}
        </fieldset>
      ) : null}
    </div>
  )
}
