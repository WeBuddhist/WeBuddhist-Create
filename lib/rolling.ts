/* Works through a list a few at a time: `limit` jobs begin together, and
   each one that ends lets the next begin, so a slow job holds up nobody
   but itself. Used where a whole story is drawn or recorded at once
   (app/api/scripts/[scriptId]/frames and /voice).

   A job says for itself what became of it. One that throws all the same
   is logged, and the rest go on.

   A job can wait longer for its turn than its row is given to finish in,
   so while any are waiting `stillWaiting` is called with them every
   `everyMs`, for the caller to say that they are not lost. */

type Options<Job> = {
  limit: number
  everyMs: number
  stillWaiting: (jobs: Job[]) => Promise<unknown>
}

export async function rolling<Job>(jobs: Job[], work: (job: Job) => Promise<unknown>, { limit, everyMs, stillWaiting }: Options<Job>) {
  const waiting = [...jobs]
  const clock = setInterval(() => {
    if (waiting.length === 0) return
    stillWaiting([...waiting]).catch((error) => console.error("rolling: could not keep the waiting jobs alive", error))
  }, everyMs)
  const takeTurns = async () => {
    for (let job = waiting.shift(); job !== undefined; job = waiting.shift()) {
      try {
        await work(job)
      } catch (error) {
        console.error("rolling: a job threw", error)
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, takeTurns))
  } finally {
    clearInterval(clock)
  }
}
