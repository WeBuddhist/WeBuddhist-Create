/* The Script tool's frame inside the studio's. Its places (Write, My
   scripts, Directory) are in the dock, in a row above the tools
   (components/studio/tools.ts, components/studio/dock.tsx). That makes the
   dock taller on these pages, and the mark here is what tells the page so
   (app/globals.css): it is part of the static frame, so the room is left
   from the first paint and nothing moves when the dock's row arrives. */
export default function ScriptLayout({ children }: LayoutProps<"/studio/script">) {
  return (
    <div data-studio-places className="flex flex-1 flex-col">
      {children}
    </div>
  )
}
