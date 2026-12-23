export const site = {
  name: "WeBuddhist Create",
  /** The address people and reviewers reach it at. Written into the legal
      pages, which must name it whatever machine renders them. */
  url: "https://create.webuddhist.com",
  tagline: "From source text to every screen",
  description:
    "A creator studio for Buddhist teachings. Search the WeBuddhist library, write Buddhist stories grounded in it and publish them everywhere, on one canvas.",
  /** Where the primary call to action leads. The studio itself is not built yet. */
  studioHref: "/studio",
  /** Where the docs are (content/docs, read by lib/docs.ts). */
  docsHref: "/docs",
} as const

/* Who answers for the studio, and the pages that say so. Google and Meta
   read these pages when they review the studio's apps, and compare the
   names and addresses here with what their consoles were told: change
   them in both places together. */
export const legal = {
  /** The organisation that runs the studio, as WeBuddhist's own terms name it. */
  operator: "Dharmaduta Services LLP",
  address: "Trehan Cottage, H. 112, Ward 3, Khara Danda Road, Dharamshala, Distt. Kangra, Himachal Pradesh 176215, India",
  /** Whose law the terms are read under. */
  law: "India",
  /** Where privacy questions and deletion requests go. Someone must read it. */
  email: "contact@dharmaduta.in",
  /** Shown on each page. Change it when the page's meaning changes. */
  updated: "23 December 2026",
  /** How many calendar days a deletion request may take. YouTube's rules
      allow seven (Developer Policies III.E.4.g). */
  deletionDays: 7,
  /** `id` is the page's name in the messages (common.legal), which is what
      a page shows; `label` is its English name, for anything that is not a
      page in a language. */
  pages: [
    { id: "privacy", href: "/privacy", label: "Privacy Policy" },
    { id: "terms", href: "/terms", label: "Terms of Service" },
    { id: "dataDeletion", href: "/data-deletion", label: "Data deletion" },
  ],
} as const
