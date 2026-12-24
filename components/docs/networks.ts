/* What the docs say about each network in one line, by its id in
   lib/publish/registry.ts: what it is, there, that the studio connects to.
   Each network also has a page of its own, content/docs/publish/connect/
   <id>.mdx. lib/docs.test.ts fails when a network has neither.

   These are the English lines. A page shows the line in its own language,
   from the messages (docs.networks.<id>, read in
   components/docs/diagrams.tsx), and falls back to the one here for a
   network the messages do not have yet. */
export const DOCS_CONNECT_PATH = "/docs/publish/connect"

export const connects: Record<string, string> = {
  studio: "The spaces you are an author in",
  instagram: "A professional account (Creator or Business)",
  facebook: "A Page you manage",
  threads: "Your Threads profile",
  youtube: "A channel you own",
  linkedin: "Your own profile",
  bluesky: "Your account, through an app password",
}
