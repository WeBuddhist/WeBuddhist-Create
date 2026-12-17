import { Andika, Baloo_2, Jomolhari, Lora, Noto_Serif_Devanagari, Patrick_Hand, Playfair_Display } from "next/font/google"

import type { FontKey } from "@/lib/storybook/rules"

/* The faces a storybook can be set in. Only the storybook pages import
   this, and none is preloaded: the browser fetches a face when the first
   word set in it is on the page. */
const lora = Lora({ variable: "--book-lora", subsets: ["latin"], preload: false })
const andika = Andika({ variable: "--book-andika", subsets: ["latin"], weight: ["400", "700"], preload: false })
const baloo = Baloo_2({ variable: "--book-baloo", subsets: ["latin"], preload: false })
const patrick = Patrick_Hand({ variable: "--book-patrick", subsets: ["latin"], weight: "400", preload: false })
const playfair = Playfair_Display({ variable: "--book-playfair", subsets: ["latin"], preload: false })
const jomolhari = Jomolhari({ variable: "--book-jomolhari", subsets: ["tibetan"], weight: "400", preload: false })
const devanagari = Noto_Serif_Devanagari({ variable: "--book-devanagari", subsets: ["devanagari"], preload: false })

/** On any element a book is drawn inside: it names the faces for `familyOf`. */
export const bookFonts = [lora, andika, baloo, patrick, playfair, jomolhari, devanagari].map((font) => font.variable).join(" ")

/* The face, then one for each script it may not have. Set it on the very
   element that holds the words: app/globals.css gives every element marked
   Tibetan a face of its own, which an inherited one does not override. */
export const familyOf = (font: FontKey) => `var(--book-${font}), var(--font-noto-serif-tibetan), var(--book-devanagari), serif`
