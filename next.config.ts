import type { NextConfig } from "next"
import { createMDX } from "fumadocs-mdx/next"
import createNextIntlPlugin from "next-intl/plugin"

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  /* next/image serves each file as it is, with no resizing, as the main site
     does. Resizing runs inside the server process and ran its 512 MB Render
     instance out of memory. This also turns the /_next/image endpoint off
     (it answers 404), so nothing outside can ask the server to resize
     either, and the signed media links can be shown without being proxied. */
  images: {
    unoptimized: true,
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
}

/* The docs (content/docs, shown under /docs) are MDX files that Fumadocs
   compiles. lib/docs.ts is the one module that declares them. */
const withDocs = createMDX()

/* The studio's languages (i18n/, messages/). The plugin tells next-intl
   where i18n/request.ts is: which language a request is in, and its words. */
const withLanguages = createNextIntlPlugin("./i18n/request.ts")

export default withLanguages(withDocs(nextConfig))
