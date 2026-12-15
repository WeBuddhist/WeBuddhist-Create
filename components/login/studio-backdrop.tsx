import { HooksCard, LibraryCard, PassageCard, PublishCard, ScheduleCard, ScriptCard } from "@/components/home/studio-cards"

/**
 * The studio's canvas, seen from the sign-in page: the same cards as the home
 * page hero, in two staggered columns that run off the top and bottom of the
 * panel and fade out there. Decorative, so it is hidden from assistive
 * technology and shown only where there is room beside the sign-in block.
 *
 * At the narrowest two-column width the second column runs off the trailing
 * edge, the way the wide feature cells do on the home page; from xl both fit
 * and the pair is centred.
 */
export function StudioBackdrop() {
  return (
    <div aria-hidden="true" className="relative hidden overflow-hidden border-l bg-muted select-none lg:block">
      <div className="absolute inset-0 flex items-center justify-start gap-7 pl-10 [mask-image:linear-gradient(to_bottom,transparent,black_16%,black_84%,transparent)] xl:justify-center xl:pl-0">
        <div className="flex w-72 shrink-0 translate-y-10 flex-col gap-7">
          <PassageCard />
          <ScriptCard />
          <PublishCard />
        </div>
        <div className="flex w-72 shrink-0 -translate-y-10 flex-col gap-7">
          <LibraryCard />
          <HooksCard />
          <ScheduleCard />
        </div>
      </div>
    </div>
  )
}
