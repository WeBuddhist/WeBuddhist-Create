"use client"

import type { ReactNode } from "react"
import { useTranslations } from "next-intl"

import {
  BookmarkSimpleIcon,
  ChatCircleIcon,
  DotsThreeIcon,
  GlobeHemisphereWestIcon,
  HeartIcon,
  ImagesIcon,
  LinkSimpleIcon,
  LockIcon,
  PaperPlaneTiltIcon,
  RepeatIcon,
  ShareFatIcon,
  ThumbsUpIcon,
  YoutubeLogoIcon,
  type Icon,
} from "@/components/icons"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { MediaThumb } from "@/components/publish/media-thumb"
import { NetworkIcon } from "@/components/publish/network-icon"
import type { MediaView } from "@/lib/media-rules"
import type { NetworkRules } from "@/lib/publish/types"
import type { AccountView } from "@/lib/social-accounts"
import { cn } from "@/lib/utils"

type Props = {
  rules: NetworkRules
  /** The account it goes from, for its name and picture; undefined only while none is chosen. */
  account: AccountView | undefined
  /** The text this network will carry: its own, or the post's. */
  text: string
  /** This network's settings, defaults filled in. */
  options: Record<string, unknown>
  media: MediaView[]
}

/* How the post will sit on the network: laid out the way that network
   lays out a post, from the account's own name and picture. Along with
   network-icon.tsx this is the one place in the publisher that knows a
   network by sight. A network without a layout here gets a plain card,
   so adding a network never breaks the composer.

   The words a network prints on its own post ("Like", "Just now") are in
   the page's language, as the network would show them to this reader; the
   post's own words are the creator's and are left alone. */
export function NetworkPreview({ rules, account, text, options, media }: Props) {
  const t = useTranslations("publish.networkPreview")
  // What this network would actually carry: its own count of images, or its one video.
  const video = rules.media.maxVideos > 0 ? media.find((item) => item.kind === "video") : undefined
  const shown = video ? [video] : media.filter((item) => item.kind === "image").slice(0, rules.media.maxImages)
  const who: Who = {
    name: account?.displayName ?? rules.name,
    handle: account?.handle ?? null,
    avatarUrl: account?.avatarUrl ?? null,
  }
  const Layout = layouts[rules.id] ?? Plain

  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <NetworkIcon network={rules.id} />
        {t("caption", { name: rules.name })}
      </figcaption>
      <div className="overflow-hidden rounded-lg border bg-background text-foreground">
        <Layout who={who} text={text} options={options} media={shown} />
      </div>
    </figure>
  )
}

type Who = { name: string; handle: string | null; avatarUrl: string | null }
type LayoutProps = { who: Who; text: string; options: Record<string, unknown>; media: MediaView[] }

/* ----- Shared pieces ----- */

/** The account's own picture, or its initial. Decorative: the name is always written beside it. */
function Picture({ who, className }: { who: Who; className: string }) {
  return (
    <Avatar aria-hidden className={className}>
      {who.avatarUrl ? <AvatarImage src={who.avatarUrl} alt="" /> : null}
      <AvatarFallback className="font-medium">{who.name.slice(0, 1).toUpperCase()}</AvatarFallback>
    </Avatar>
  )
}

function Words({ text, className }: { text: string; className?: string }) {
  if (!text.trim()) return null
  return <p className={cn("text-sm/relaxed break-words whitespace-pre-wrap", className)}>{text}</p>
}

/** A row of the network's own buttons, drawn as the network draws them but
    doing nothing: they are there so the post reads as a post. */
function Actions({ items, className }: { items: { icon: Icon; label?: string }[]; className?: string }) {
  return (
    <div aria-hidden className={cn("flex items-center text-muted-foreground", className)}>
      {items.map(({ icon: Glyph, label }, index) => (
        <span key={index} className="flex items-center gap-1.5 text-xs font-medium">
          <Glyph className="size-[1.125rem]" />
          {label}
        </span>
      ))}
    </div>
  )
}

/** Images laid out as the network lays them out: one wide, or a grid. */
function Pictures({ media, rounded, square }: { media: MediaView[]; rounded?: boolean; square?: boolean }) {
  if (media.length === 0) return null
  const one = media.length === 1
  return (
    <div className={cn("grid gap-0.5 overflow-hidden", !one && "grid-cols-2", rounded && "rounded-lg")}>
      {media.map((item) => (
        <MediaThumb key={item.id} media={item} className={cn(one && (square ? "aspect-square" : "aspect-video"))} />
      ))}
    </div>
  )
}

/** Where a network needs a picture and there is none yet: the space it would take. */
function Missing({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 bg-muted text-center text-xs text-muted-foreground", className)}>
      {children}
    </div>
  )
}

function Nothing() {
  const t = useTranslations("publish.networkPreview")
  return <p className="text-sm text-muted-foreground">{t("nothing")}</p>
}

/* ----- One layout per network ----- */

/** Bluesky: picture, name and handle on one line, the words, pictures with
    rounded corners, and its four quiet buttons. */
function Bluesky({ who, text, media }: LayoutProps) {
  const t = useTranslations("publish.networkPreview")
  return (
    <div className="flex gap-3 p-4">
      <Picture who={who} className="size-10" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="truncate text-sm leading-tight">
          <span className="font-semibold">{who.name}</span>
          {who.handle ? <span className="text-muted-foreground"> @{who.handle}</span> : null}
          <span className="text-muted-foreground">{` · ${t("now")}`}</span>
        </p>
        {text.trim() || media.length > 0 ? <Words text={text} /> : <Nothing />}
        <Pictures media={media} rounded />
        <Actions
          className="max-w-64 justify-between"
          items={[{ icon: ChatCircleIcon }, { icon: RepeatIcon }, { icon: HeartIcon }, { icon: DotsThreeIcon }]}
        />
      </div>
    </div>
  )
}

/** LinkedIn: a bigger picture, the name over when it was posted and who can
    see it, the words, a picture out to the edges, and labelled buttons under a rule. */
function LinkedIn({ who, text, media }: LayoutProps) {
  const t = useTranslations("publish.networkPreview")
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-3 px-4 pt-4">
        <Picture who={who} className="size-12" />
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm font-semibold">{who.name}</span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            {`${t("nowCapital")} · `}
            <GlobeHemisphereWestIcon aria-hidden className="size-3" />
          </span>
        </div>
      </div>
      <div className="px-4 pt-3 pb-3">{text.trim() || media.length > 0 ? <Words text={text} /> : <Nothing />}</div>
      <Pictures media={media} />
      <Actions
        className="justify-around border-t px-2 py-2"
        items={[
          { icon: ThumbsUpIcon, label: t("like") },
          { icon: ChatCircleIcon, label: t("comment") },
          { icon: RepeatIcon, label: t("repost") },
          { icon: PaperPlaneTiltIcon, label: t("send") },
        ]}
      />
    </div>
  )
}

/** Who can see a video, by the setting's value: the mark for it. Its word is publish.networkPreview.visibility. */
const visibility = {
  public: GlobeHemisphereWestIcon,
  unlisted: LinkSimpleIcon,
  private: LockIcon,
} satisfies Record<string, Icon>
type Visibility = keyof typeof visibility

/** YouTube: the video as a card, the way a channel page lists one: a wide
    frame with its length, then the channel's picture beside the title, the
    channel, who can see it, and the description under all of it. */
function YouTube({ who, text, options, media }: LayoutProps) {
  const video = media[0]
  const title = typeof options.title === "string" ? options.title.trim() : ""
  const t = useTranslations("publish.networkPreview")
  const seen: Visibility =
    typeof options.privacy === "string" && Object.hasOwn(visibility, options.privacy) ? (options.privacy as Visibility) : "public"
  const Seen = visibility[seen]

  return (
    <div className="flex flex-col gap-3 pb-4">
      <div className="relative">
        {video ? (
          <MediaThumb media={video} className="aspect-video" />
        ) : (
          <Missing className="aspect-video">
            <YoutubeLogoIcon aria-hidden className="size-8 opacity-60" />
            {t("noVideo")}
          </Missing>
        )}
        {video?.durationMs ? (
          <span className="absolute right-2 bottom-2 bg-black/80 px-1 py-px text-xs font-medium text-white tabular-nums">
            {clock(video.durationMs)}
          </span>
        ) : null}
      </div>
      <div className="flex gap-3 px-4">
        <Picture who={who} className="size-9" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className={cn("line-clamp-2 text-sm font-medium", !title && "text-muted-foreground")}>{title || t("untitled")}</p>
          <p className="truncate text-xs text-muted-foreground">{who.name}</p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Seen aria-hidden className="size-3" />
            {t(`visibility.${seen}`)}
          </p>
        </div>
      </div>
      {text.trim() ? <Words text={text} className="px-4 text-xs/relaxed text-muted-foreground" /> : null}
    </div>
  )
}

/** Threads: like Bluesky, but the name sits alone over the words and the
    buttons huddle at the start. */
function Threads({ who, text, media }: LayoutProps) {
  const t = useTranslations("publish.networkPreview")
  return (
    <div className="flex gap-3 p-4">
      <Picture who={who} className="size-9" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="flex items-center gap-2 text-sm leading-tight">
          <span className="truncate font-semibold">{who.handle ?? who.name}</span>
          <span className="text-muted-foreground">{t("now")}</span>
          <DotsThreeIcon aria-hidden className="ms-auto size-4 text-muted-foreground" />
        </p>
        {text.trim() || media.length > 0 ? <Words text={text} /> : <Nothing />}
        <Pictures media={media} rounded />
        <Actions
          className="gap-4 pt-1"
          items={[{ icon: HeartIcon }, { icon: ChatCircleIcon }, { icon: RepeatIcon }, { icon: PaperPlaneTiltIcon }]}
        />
      </div>
    </div>
  )
}

/** Instagram: the username over a square picture, the buttons under it,
    and the words as a caption that opens with the username. */
function Instagram({ who, text, media }: LayoutProps) {
  const t = useTranslations("publish.networkPreview")
  const first = media[0]
  const name = who.handle ?? who.name
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2.5 px-3 py-2.5">
        <Picture who={who} className="size-8" />
        <span className="truncate text-sm font-semibold">{name}</span>
        <DotsThreeIcon aria-hidden className="ms-auto size-5" />
      </div>
      <div className="relative">
        {first ? (
          <MediaThumb media={first} className="aspect-square" />
        ) : (
          <Missing className="aspect-square">
            <ImagesIcon aria-hidden className="size-8 opacity-60" />
            {t("needsPicture")}
          </Missing>
        )}
        {media.length > 1 ? (
          <span className="absolute top-2 right-2 rounded-full bg-black/70 px-2 py-0.5 text-xs font-medium text-white tabular-nums">
            1/{media.length}
          </span>
        ) : null}
      </div>
      <div className="flex items-center px-3 py-2.5">
        <Actions className="gap-3.5" items={[{ icon: HeartIcon }, { icon: ChatCircleIcon }, { icon: PaperPlaneTiltIcon }]} />
        <BookmarkSimpleIcon aria-hidden className="ms-auto size-[1.125rem] text-muted-foreground" />
      </div>
      {text.trim() ? (
        <p className="px-3 pb-3 text-sm/relaxed break-words whitespace-pre-wrap">
          <span className="font-semibold">{name}</span> {text}
        </p>
      ) : null}
    </div>
  )
}

/** Facebook: the name over when it was posted, the words, a picture out to
    the edges, and three labelled buttons under a rule. */
function Facebook({ who, text, media }: LayoutProps) {
  const t = useTranslations("publish.networkPreview")
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2.5 px-4 pt-4">
        <Picture who={who} className="size-10" />
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm font-semibold">{who.name}</span>
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            {`${t("justNow")} · `}
            <GlobeHemisphereWestIcon aria-hidden className="size-3" />
          </span>
        </div>
      </div>
      <div className="px-4 py-3">{text.trim() || media.length > 0 ? <Words text={text} /> : <Nothing />}</div>
      <Pictures media={media} />
      <Actions
        className="justify-around border-t px-2 py-2"
        items={[
          { icon: ThumbsUpIcon, label: t("like") },
          { icon: ChatCircleIcon, label: t("comment") },
          { icon: ShareFatIcon, label: t("share") },
        ]}
      />
    </div>
  )
}

/** A network with no layout of its own: who, the words, the files. */
function Plain({ who, text, options, media }: LayoutProps) {
  const title = typeof options.title === "string" ? options.title.trim() : ""
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center gap-2">
        <Picture who={who} className="size-8" />
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate text-sm font-medium">{who.name}</span>
          {who.handle ? <span className="truncate text-xs text-muted-foreground">@{who.handle}</span> : null}
        </span>
      </div>
      {title ? <p className="text-sm font-medium">{title}</p> : null}
      <Pictures media={media} />
      {text.trim() || media.length > 0 ? <Words text={text} /> : <Nothing />}
    </div>
  )
}

const layouts: Record<string, (props: LayoutProps) => ReactNode> = {
  bluesky: Bluesky,
  linkedin: LinkedIn,
  youtube: YouTube,
  threads: Threads,
  instagram: Instagram,
  facebook: Facebook,
}

/** 83_000 ms as "1:23"; an hour or more as "1:02:03". */
function clock(ms: number) {
  const total = Math.round(ms / 1000)
  const seconds = total % 60
  const minutes = Math.floor(total / 60) % 60
  const hours = Math.floor(total / 3600)
  const pad = (n: number) => String(n).padStart(2, "0")
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`
}
