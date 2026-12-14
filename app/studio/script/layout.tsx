import { ScriptNav } from "@/components/script/script-nav"

/* The Script tool's frame inside the studio's: its places along the top,
   the page below. */
export default function ScriptLayout({ children }: LayoutProps<"/studio/script">) {
  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <ScriptNav />
      </div>
      {children}
    </div>
  )
}
