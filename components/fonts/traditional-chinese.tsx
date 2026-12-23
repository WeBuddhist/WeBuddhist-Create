"use client"

import { Noto_Sans_TC } from "next/font/google"

/* Noto Sans TC, for pages in traditional Chinese only: see
   app/[locale]/layout.tsx, which says why it is loaded this way. */
const font = Noto_Sans_TC({ preload: false })

export default function TraditionalChinese() {
  return <style>{`:root{--font-noto-sans-tc:${font.style.fontFamily}}`}</style>
}
