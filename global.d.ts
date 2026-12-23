import type { Locale } from "@/i18n/locales"
import type { Messages } from "@/messages"

/* Tells next-intl what this project's languages and messages are, so a
   message key that does not exist in messages/en/ is a type error. */
declare module "next-intl" {
  interface AppConfig {
    Locale: Locale
    Messages: Messages
  }
}
