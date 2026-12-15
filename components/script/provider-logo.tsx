import { GoogleLogoIcon, OpenAiLogoIcon } from "@phosphor-icons/react"
import type { ComponentProps, ComponentType } from "react"

import type { Provider } from "@/lib/script/providers"

/* Each service's mark, the size and colour of an icon, so a creator finds
   their service by sight. Google's and OpenAI's come with the icon set;
   Anthropic's is drawn here, after the mark they publish. */

function AnthropicLogo(props: ComponentProps<"svg">) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" fill="currentColor" viewBox="0 0 24 24" {...props}>
      <path d="M17.304 3.541h-3.672l6.696 16.918H24Zm-10.608 0L0 20.459h3.744l1.37-3.553h7.005l1.369 3.553h3.744L10.432 3.541Zm-.371 10.223 2.291-5.945 2.292 5.945Z" />
    </svg>
  )
}

const LOGOS: Record<Provider, ComponentType<ComponentProps<"svg">>> = {
  anthropic: AnthropicLogo,
  google: (props) => <GoogleLogoIcon weight="bold" {...props} />,
  openai: OpenAiLogoIcon,
}

export function ProviderLogo({ provider, ...props }: { provider: Provider } & ComponentProps<"svg">) {
  const Logo = LOGOS[provider]
  return <Logo aria-hidden {...props} />
}
