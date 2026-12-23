"use client"

import { Noto_Sans_SC } from "next/font/google"

/* Noto Sans SC, for pages in simplified Chinese only: see
   app/[locale]/layout.tsx, which says why it is loaded this way. */
const font = Noto_Sans_SC({ preload: false })

export default function SimplifiedChinese() {
  return <style>{`:root{--font-noto-sans-sc:${font.style.fontFamily}}`}</style>
}
