import type { Metadata } from "next"
import { Link } from "@/i18n/navigation"

import { Contact, LegalPage, legalMetadata, Out } from "@/components/legal/legal-page"
import { legal, site } from "@/lib/site"

/* The page's name and what it is about, in the reader's language. The
   text below is in English in every language (components/legal/legal-page.tsx). */
export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata("terms")
}

/* The sentence that users agree to the YouTube Terms of Service is required
   by the YouTube API Services terms, and is tested for in legal.test.tsx. */
export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" lead={<>The terms you agree to when you use {site.name}. They are short; please read them.</>}>
      <h2 id="agreement">1. The agreement</h2>
      <p>
        {site.name} (“the studio”) is run by {legal.operator} (“we”). By signing in to the studio or using it, you agree to these terms and
        to the <Link href="/privacy">Privacy Policy</Link>. If you do not agree, do not use the studio.
      </p>

      <h2 id="the-studio">2. What the studio is</h2>
      <p>
        The studio is a tool for writing scripts with the help of an AI model, and for writing posts, attaching images and video, and
        publishing them, now or at a time you choose, to social accounts that you connect. A script the AI model writes can be wrong,
        including in what it says a text teaches: read it, and check each quotation against the passage shown beside it, before you use it.
        The studio is offered free of charge. We may add, change or remove features, and we may stop offering the studio; if we stop, we
        will give you reasonable notice where we can.
      </p>

      <h2 id="your-account">3. Your account</h2>
      <ul>
        <li>
          You sign in with a Google or Apple account. Keep that account secure: what is done in the studio under your sign-in is your
          responsibility.
        </li>
        <li>You must be 18 or older, or the age of majority where you live.</li>
        <li>The information you give us must be true, and the account must be your own.</li>
      </ul>

      <h2 id="connected-accounts">4. Connected accounts and other services’ terms</h2>
      <p>
        Connect only social accounts that are yours or that you are authorised to manage. When you connect an account you allow the studio
        to publish to it on your instructions. You can withdraw that at any time by disconnecting the account.
      </p>
      <p>
        Each network has its own terms, and they apply to what you publish there through the studio as much as to what you publish there
        directly.
      </p>
      <h3>YouTube</h3>
      <p>
        The studio uses YouTube API Services. By using the studio to connect a YouTube channel or to upload a video to YouTube,{" "}
        <strong>you agree to be bound by the YouTube Terms of Service</strong>, at{" "}
        <Out href="https://www.youtube.com/t/terms">https://www.youtube.com/t/terms</Out>. Google’s handling of your information is
        described in the <Out href="https://www.google.com/policies/privacy">Google Privacy Policy</Out>.
      </p>
      <p>
        You can take back the studio’s access to your channel at any time, by disconnecting it in the studio or by removing {site.name} in
        your Google account’s security settings, at{" "}
        <Out href="https://security.google.com/settings/security/permissions">security.google.com/settings/security/permissions</Out>.
        Either way the studio deletes what it holds from YouTube about the channel; the <Link href="/privacy#youtube">Privacy Policy</Link>{" "}
        says what that is and how soon.
      </p>

      <h2 id="your-content">5. Your content</h2>
      <p>
        What you write and upload remains yours. You give us permission to store it, process it and send it to the networks you choose, only
        so far as that is needed to run the studio for you. That permission ends when the content is deleted from the studio.
      </p>
      <p>
        A script is private until you share it. By sharing a script in the directory you also let every signed-in creator read it and make a
        copy of their own, which they may change and use. You can stop sharing at any time; a copy made before then stays with the creator
        who made it.
      </p>
      <p>You are responsible for what you publish. You confirm that:</p>
      <ul>
        <li>you have the right to use and publish it, including any text, images, music and footage made by others;</li>
        <li>it is lawful, and it follows the rules of the network it is sent to.</li>
      </ul>

      <h2 id="acceptable-use">6. Acceptable use</h2>
      <p>Do not use the studio to:</p>
      <ul>
        <li>publish anything unlawful, or that infringes someone else’s rights;</li>
        <li>harass, threaten or defame anyone, or incite hatred or violence;</li>
        <li>send spam, or mislead people about who you are;</li>
        <li>upload malicious files, or try to break, overload or get around the studio’s limits and protections;</li>
        <li>reach accounts or information that are not yours.</li>
      </ul>

      <h2 id="publishing">7. Publishing</h2>
      <p>
        The studio sends your post at the time you set, but a network may refuse it, delay it, limit it or remove it, and networks change
        their rules without telling us. The studio shows whether each post went out; please check the ones that matter. We are not
        responsible for what a network does with your post or your account.
      </p>
      <p>The studio limits the size and type of files and the amount each person may store.</p>

      <h2 id="ending">8. Stopping, suspension and deletion</h2>
      <p>
        You can stop using the studio at any time and have your information deleted: see the{" "}
        <Link href="/data-deletion">data deletion</Link> page. We may suspend or close an account that breaks these terms or puts the studio
        or other people at risk. Where we reasonably can, we will tell you first and say why.
      </p>

      <h2 id="no-warranty">9. No warranty</h2>
      <p>
        The studio is provided as it is and as available. To the extent the law allows, we make no promise that it will be uninterrupted or
        free of errors, or that a post will be published on time or at all. Keep your own copies of anything you cannot afford to lose.
      </p>

      <h2 id="liability">10. Limit of liability</h2>
      <p>
        To the extent the law allows, we are not liable for indirect or consequential loss, or for loss of profit, revenue, audience, data
        or goodwill, arising from your use of the studio. Nothing in these terms limits liability that the law does not allow to be limited.
      </p>

      <h2 id="changes">11. Changes to these terms</h2>
      <p>
        When these terms change, the date at the top changes with them. If a change is significant, we will tell you by email before it
        takes effect. Using the studio after a change means you accept the new terms.
      </p>

      <h2 id="law">12. Governing law</h2>
      <p>
        These terms are governed by the laws of {legal.law}, and the courts of {legal.law} have jurisdiction over any dispute about them.
        This does not take away rights that the law of the country you live in gives you and that cannot be waived.
      </p>

      <Contact />
    </LegalPage>
  )
}
