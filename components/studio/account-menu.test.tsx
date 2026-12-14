import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { AccountMenu } from "@/components/studio/account-menu"
import { LOGOUT_PATH } from "@/lib/sign-in"

/* The account's button, rendered to HTML. It does not open the menu, so the
   name and address inside it are not on the page. */

describe("the account's menu", () => {
  const html = renderToStaticMarkup(
    <AccountMenu name="Someone" email="someone@example.com">
      <span>picture</span>
    </AccountMenu>,
  )

  it("is a button that says it opens a menu and whose account it is, showing the picture alone", () => {
    const button = html.match(/<button\b[^>]*>/)?.[0]
    expect(button).toContain('aria-haspopup="menu"')
    expect(button).toContain('aria-label="Account: Someone"')
    expect(html).toContain("picture")
    expect(html).not.toContain("someone@example.com")
  })

  it("is named by the address when there is no name", () => {
    const unnamed = renderToStaticMarkup(
      <AccountMenu name={null} email="someone@example.com">
        <span>picture</span>
      </AccountMenu>,
    )
    expect(unnamed).toContain('aria-label="Account: someone@example.com"')
  })

  it("signs out with a POST, never a link", () => {
    expect(html).toMatch(new RegExp(`<form\\b[^>]*action="${LOGOUT_PATH}"[^>]*method="post"`))
    expect(html).not.toContain(`href="${LOGOUT_PATH}"`)
  })
})
