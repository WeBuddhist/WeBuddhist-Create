import type { ReactNode } from "react"

/* For `t.rich`: what stands between <hidden> and </hidden> in a message is
   said by a screen reader and not shown. The punctuation and the words
   that join a label to its count are part of the message, so each language
   writes its own. */
export const hidden = (chunks: ReactNode) => <span className="sr-only">{chunks}</span>
