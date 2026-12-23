import type { Metadata } from "next"
import { Link } from "@/i18n/navigation"

import { Contact, ContactEmail, LegalPage, legalMetadata, Out } from "@/components/legal/legal-page"
import { legal, site } from "@/lib/site"

/* The page's name and what it is about, in the reader's language. The
   text below is in English in every language (components/legal/legal-page.tsx). */
export async function generateMetadata(): Promise<Metadata> {
  return legalMetadata("dataDeletion")
}

/* What you can remove yourself must match what the studio does: deletePost
   and disconnectAccount (lib/posts.ts), deleteScript and unshareScript
   (lib/scripts.ts). There is no "delete my account"
   button yet, so that part is a request by email, carried out with
   `npm run user:delete` (docs/operations.md); when a button is built, say
   so here. This is also the address given to Meta as the app's data
   deletion instructions. */
export default function DataDeletionPage() {
  return (
    <LegalPage
      title="Data deletion"
      lead={
        <>
          How to delete what {site.name} holds about you, and how to remove its access to your social accounts. Some of it you can do
          yourself in a moment; the rest we do for you on request.
        </>
      }
    >
      <h2 id="delete-everything">Delete everything we hold about you</h2>
      <ol>
        <li>
          Write to <ContactEmail subject="Delete my data" /> with the subject “Delete my data”.
        </li>
        <li>Send it from the email address you sign in to the studio with, or tell us that address.</li>
        <li>
          We delete your information as soon as possible, and within {legal.deletionDays} calendar days of your request, and write back when
          it is done.
        </li>
      </ol>
      <p>What is deleted:</p>
      <ul>
        <li>your studio account: name, email address, profile picture and time zone;</li>
        <li>every connected social account, with its access keys, name, id and picture;</li>
        <li>every post, draft and schedule, and the history of each;</li>
        <li>every script, with what you asked for; a script you shared leaves the directory;</li>
        <li>every image and video you uploaded.</li>
      </ul>
      <p>What is not:</p>
      <ul>
        <li>
          <strong>Posts already published on a network.</strong> They belong to your account there. Delete them on the network itself.
        </li>
        <li>
          <strong>Your WeBuddhist sign-in.</strong> It is shared with the WeBuddhist apps and is covered by{" "}
          <Out href="https://webuddhist.com/privacy-policy">WeBuddhist’s policy</Out>. Deleting your studio data does not close it.
        </li>
        <li>
          <strong>Copies of a script you shared.</strong> A creator who used your shared script as a starting point has a copy of their own,
          which stays with them.
        </li>
        <li>Copies in backups, which are overwritten within a short time.</li>
      </ul>

      <h2 id="yourself">What you can remove yourself</h2>

      <h3>A post and its files</h3>
      <p>
        Open the post in Publish and choose Delete. The post, its history and the files only it used are removed at once. A post that is
        being published at that moment can be deleted as soon as it has finished.
      </p>

      <h3>A script</h3>
      <p>
        Open the script in Script and choose Delete. It is removed at once, with its list of sources, and leaves the directory if it was
        shared. To take a script out of the directory and keep it, open it, choose Shared, then Stop sharing.
      </p>

      <h3>A connected social account</h3>
      <p>
        Open Publish, then Accounts, and choose Disconnect. The studio deletes that account’s access keys at once and can no longer publish
        to it.
      </p>
      <p>
        <strong>A YouTube channel:</strong> the studio also tells Google to revoke its access, and at once deletes everything YouTube told
        it about the channel (its id, name, handle and picture) and about the videos it uploaded there (their ids and links). Posts already
        sent stay in the studio, with their text and files, shown as disconnected; you can delete each of them as described above. A draft
        or scheduled post that was going only to that channel is deleted, with its files; one that also goes to another account stays,
        without the channel. What the studio holds from YouTube while a channel is connected is refreshed from YouTube once a day, and is
        never kept for more than 30 calendar days without being refreshed or deleted.
      </p>
      <p>
        <strong>Any other network:</strong> the account’s name and the links to what you published there stay with the history of your
        posts. To remove those too, ask us as described above.
      </p>
      <p>
        Deleting what the studio holds does not affect anything stored by YouTube or any other network: your channel, your account and what
        you published there stay as they are.
      </p>

      <h2 id="remove-access">Remove the studio’s access at the network</h2>
      <p>
        Disconnecting in the studio deletes our copy of the keys. You can also withdraw the permission at its source, in the network’s own
        settings. For YouTube that also deletes what the studio holds; for the other networks, disconnect in the studio as well, or ask us.
      </p>
      <ul>
        <li>
          <strong>YouTube (Google):</strong> open{" "}
          <Out href="https://security.google.com/settings/security/permissions">security.google.com/settings/security/permissions</Out>,
          choose {site.name}, then remove its access. That is enough on its own: the studio checks its access to every connected channel
          once a day, and when it finds the access gone it disconnects the channel itself and deletes what it holds from YouTube, exactly as
          Disconnect does. This happens as soon as possible, normally within a day, and always within 30 calendar days.
        </li>
        <li>
          <strong>LinkedIn:</strong> Settings &amp; Privacy, then Data privacy, then Permitted services. Remove {site.name}.
        </li>
        <li>
          <strong>Bluesky:</strong> Settings, then Privacy and security, then App passwords. Delete the app password you made for the
          studio.
        </li>
        <li>
          <strong>Facebook, Instagram and Threads:</strong> in each one’s settings, find the list of connected apps and websites and remove{" "}
          {site.name}.
        </li>
      </ul>

      <h2 id="questions">Questions</h2>
      <p>
        The <Link href="/privacy">Privacy Policy</Link> says what the studio keeps and why. For anything else, write to us.
      </p>

      <Contact />
    </LegalPage>
  )
}
