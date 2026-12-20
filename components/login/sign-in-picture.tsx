import Image from "next/image"

import flowers from "@/public/login/flowers.webp"

/**
 * The picture beside the sign-in block: flowers out of focus, with the
 * product's name in the middle, a small "WeBuddhist" over a large "Create".
 * Decorative, so it is hidden from assistive technology and shown only
 * where there is room for it.
 *
 * The picture fills the panel and is cropped to fit, so the words are text
 * set over it, not part of the file: they stay whole and centred whatever
 * shape the panel takes, and their size follows its width. The paragraph
 * carries the size of "Create"; the name above is sized from it.
 */
export function SignInPicture() {
  return (
    <div aria-hidden="true" className="@container relative hidden overflow-hidden border-l bg-[#7d8f5c] select-none lg:block">
      <Image src={flowers} alt="" fill sizes="50vw" loading="eager" draggable={false} className="object-cover" />
      <p className="absolute inset-0 flex flex-col items-center justify-center font-sans text-[clamp(5rem,23.3cqw,13rem)] leading-none whitespace-nowrap text-[#eee7d5]">
        <span className="-mb-[0.12em] text-[0.21em] font-medium tracking-[-0.02em]">WeBuddhist</span>
        <span className="font-semibold tracking-[-0.06em]">Create</span>
      </p>
    </div>
  )
}
