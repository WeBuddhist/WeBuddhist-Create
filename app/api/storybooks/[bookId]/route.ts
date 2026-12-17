import { z } from "zod"

import { answer, withUser } from "@/lib/api"
import { db } from "@/lib/db"
import { getStorybook, type StorybookView } from "@/lib/storybooks"

/* One storybook, for its pages to ask after: while a cover is being drawn
   (cover/route.ts goes on without the page), and again before the links to
   its pictures, good for an hour, run out. */

export type StorybookResponse = { storybook: StorybookView }

export async function GET(_request: Request, ctx: RouteContext<"/api/storybooks/[bookId]">) {
  return withUser(async (user) => {
    const { bookId } = await ctx.params
    const id = z.uuid().safeParse(bookId)
    const storybook = id.success ? await getStorybook(db(), user.id, id.data) : null
    if (!storybook) return answer({ error: "not_found" }, 404)
    return answer({ storybook } satisfies StorybookResponse)
  })
}
