import { loader } from "fumadocs-core/source"
import type { Node } from "fumadocs-core/page-tree"
import { defineDocs } from "fumadocs-mdx/macro"

import { defaultLocale, locales, type Locale } from "@/i18n/locales"
import { site } from "@/lib/site"

/* The docs: the MDX files under content/docs, shown under /docs.

   A page is a file, and its address is its path: content/docs/publish/
   connect/instagram.mdx is /docs/publish/connect/instagram. A folder's
   meta.json names it and puts its pages in order; a page it does not list
   is not in the menu. Adding a page is one file and one line in its
   folder's meta.json. Nothing here is fetched: the pages are compiled into
   the build (the plugin in next.config.ts) and prerendered.

   A page is written in English. Its translation is a file beside it with
   the language before the ending (instagram.hi.mdx, meta.hi.json), and a
   page with no translation is shown in English. A page has one address
   whatever its language: /docs/... here, and the language's prefix is
   added by the links, as for every other page (i18n/navigation.ts). A
   translated heading keeps its English id ("## ... [#connect-it]"), so a
   link to a heading works in every language; lib/docs.test.ts holds the
   translations to their English pages.

   The call below is rewritten by that plugin, which is why it is a
   top-level constant with its options written out in place. */
const docs = defineDocs({
  dir: "content/docs",
  docs: {
    // Every page is in the build, so a page's text is there when it is asked for.
    async: false,
  },
})

export const DOCS_PATH = site.docsHref

export const source = loader({
  baseUrl: DOCS_PATH,
  source: docs.toFumadocsSource(),
  i18n: { languages: [...locales], defaultLanguage: defaultLocale, parser: "dot", hideLocale: "always" },
})

/** The docs' pages, once each: the English ones, which every translation is a copy of. */
export const docsPages = () => source.getPages(defaultLocale)

/** The menu, as plain data a client component can be handed. A node with
    children is a folder; its `href` is the folder's own page, where it has one. */
export type DocsNavNode = { title: string; href?: string; children?: DocsNavNode[] }

const text = (name: unknown) => (typeof name === "string" ? name : "")

function toNav(node: Node, locale: Locale): DocsNavNode | null {
  if (node.type === "separator") return null
  if (node.type === "page") {
    return { title: text(node.name), href: node.url }
  }
  // A folder's own page is its index.mdx. A meta.json that lists "index"
  // leaves it among the children, so it is looked for there too.
  const own =
    node.index ??
    node.children.find(
      (child) => child.type === "page" && /(^|\/)index(\.[\w-]+)?\.mdx$/.test(source.getNodePage(child, locale)?.path ?? ""),
    )
  return {
    title: text(node.name),
    href: own?.type === "page" ? own.url : undefined,
    children: node.children.map((child) => toNav(child, locale)).filter((child) => child !== null),
  }
}

export function docsNav(locale: Locale): DocsNavNode[] {
  return source
    .getPageTree(locale)
    .children.map((node) => toNav(node, locale))
    .filter((node) => node !== null)
}

/** The folders a page is in, outermost first, for its breadcrumb. A folder
    is left out of its own page's trail. */
export function docsTrail(url: string, locale: Locale): DocsNavNode[] {
  const walk = (nodes: DocsNavNode[], above: DocsNavNode[]): DocsNavNode[] | null => {
    for (const node of nodes) {
      if (node.href === url) return above
      const found = node.children ? walk(node.children, [...above, node]) : null
      if (found) return found
    }
    return null
  }
  return walk(docsNav(locale), []) ?? []
}
