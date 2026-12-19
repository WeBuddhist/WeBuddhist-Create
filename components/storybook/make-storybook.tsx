"use client"

import Link from "next/link"
import { useMutation } from "@tanstack/react-query"

import { ArrowRightIcon, BookOpenIcon } from "@/components/icons"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { unwrap } from "@/components/publish/unwrap"
import { createStorybookAction } from "@/app/studio/script/storybooks/actions"
import type { ScriptView } from "@/lib/scripts"
import { scenes } from "@/lib/script/rules"
import { unpicturedScenes } from "@/lib/storybook/rules"

/** "scene 3", "scenes 2, 3 and 5". */
const naming = (list: number[]) =>
  list.length === 1 ? `scene ${list[0]}` : `scenes ${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`

/* The way from a finished storyboard to its storybook. It can be taken once
   every scene has its picture, and says which do not until then. A story
   has one book: once made, the button opens it instead of making another.
   Books made before that rule (newest first) are still listed. */
export function MakeStorybook({
  script,
  storybooks,
  onError,
}: {
  script: ScriptView
  storybooks: { id: string; title: string }[]
  onError: (message: string | null) => void
}) {
  const make = useMutation({
    mutationFn: () => unwrap(createStorybookAction(script.id)),
    onMutate: () => onError(null),
    onError: (failure) => onError(failure.message),
  })
  const list = scenes(script.body)
  const missing = unpicturedScenes(list.length, script.frames)
  // The picture a book would take is the newest; the frames come newest first.
  const outdated = list
    .filter(({ index }) => script.frames.find((frame) => frame.sceneIndex === index && frame.status === "drawn" && frame.picture)?.stale)
    .map(({ index }) => index)
  // Made, the page is about to change to the book; the button stays busy until it does.
  const making = make.isPending || make.isSuccess
  const made = storybooks[0]

  return (
    <section aria-labelledby="storybook-heading" className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id="storybook-heading" className="font-heading font-medium">
            Storybook
          </h3>
          <p id="storybook-help" className="text-pretty text-muted-foreground">
            {made
              ? "A picture book of this story: the words on one side, the picture on the other."
              : missing.length > 0
                ? `A picture book of this story can be made once every scene has its picture. Still to draw: ${naming(missing)}.`
                : "A picture book of this story: the words on one side, the picture on the other."}
            {!made && missing.length === 0 && outdated.length > 0
              ? ` The ${outdated.length === 1 ? "picture" : "pictures"} of ${naming(outdated)} ${outdated.length === 1 ? "was" : "were"} drawn for an earlier direction, and would go in as ${outdated.length === 1 ? "it is" : "they are"}.`
              : ""}
          </p>
        </div>
        {made ? (
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/studio/script/storybooks/${made.id}`} />}>
            <BookOpenIcon data-icon="inline-start" />
            Open storybook
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            disabled={missing.length > 0 || making}
            aria-describedby="storybook-help"
            onClick={() => make.mutate()}
          >
            {making ? <Spinner data-icon="inline-start" /> : <BookOpenIcon data-icon="inline-start" />}
            Turn into a storybook
          </Button>
        )}
      </div>
      {storybooks.length > 1 ? (
        <ul aria-label="Storybooks made from this story" className="flex flex-wrap gap-x-4 gap-y-1">
          {storybooks.map((storybook) => (
            <li key={storybook.id}>
              <Link
                href={`/studio/script/storybooks/${storybook.id}`}
                className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
              >
                {storybook.title}
                <ArrowRightIcon />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
