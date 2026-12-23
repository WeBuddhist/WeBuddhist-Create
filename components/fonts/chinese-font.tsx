"use client"

import dynamic from "next/dynamic"

/* The Chinese face for a page in Chinese: Noto Sans SC or TC
   (app/[locale]/layout.tsx says why it is loaded this way). Each is its
   own piece of the browser's code, fetched only when this renders it, and
   never on the server: a stylesheet the server knew of would be sent with
   every page. Until the face arrives the text stands in the reader's own
   system Chinese face (app/globals.css), which is close in size and
   weight, so little moves when it is swapped. */
const SimplifiedChinese = dynamic(() => import("./simplified-chinese"), { ssr: false })
const TraditionalChinese = dynamic(() => import("./traditional-chinese"), { ssr: false })

export function ChineseFont({ locale }: { locale: string }) {
  if (locale === "zh-Hans") return <SimplifiedChinese />
  if (locale === "zh-Hant") return <TraditionalChinese />
  return null
}
