# Meta App Review: text for the form

What to paste into Meta's App Review form for the app `WeBuddhist Create`.
Written 11 December 2026 from what the adapters in `lib/publish/networks/`
do. If an adapter changes what it asks Meta for, change the matching text
here before the next request.

Meta asks for a separate description for each permission and rejects
copies, so each one below is different. The same video can be uploaded
for every permission of one network.

## Reviewer instructions

Fill in the two blanks before pasting. Do not use a personal account.

```
WeBuddhist Create (https://create.webuddhist.com) is a website where
Buddhist teachers and creators write a post once and publish it to their
own social accounts. It is a website only; there is no mobile app.

Sign in to the website
1. Open https://create.webuddhist.com/login
2. Press "Continue with Google" and sign in with this test account:
   Email: ________
   Password: ________
   (The website signs people in with Google or Apple. Facebook Login is
   not used to sign in to the website. It is used on the Accounts page,
   below, to connect a Facebook Page, an Instagram account or a Threads
   account.)

Connect an account (this is where Facebook Login is)
3. Open https://create.webuddhist.com/studio/publish/accounts
4. Press "Connect Facebook", "Connect Instagram" or "Connect Threads" and
   sign in with your own test account. For Facebook choose a Page. For
   Instagram choose a business portfolio and a professional Instagram
   account.
5. The account now appears on the Accounts page with its name and picture.

Publish a post
6. Open https://create.webuddhist.com/studio/publish
7. Write a caption and add a JPEG photo (Instagram needs a photo or video).
8. Under "Publish to", tick the account you connected.
9. Press "Publish now". The post's page shows its progress and, when it is
   published, a link to the post on the network.

Disconnect
10. On the Accounts page press "Disconnect" on the account. The website
    deletes the access token it held.
```

## Facebook Pages

### pages_show_list

```
WeBuddhist Create (https://create.webuddhist.com) is a website where
Buddhist teachers and creators write a post once and publish it to their
own social accounts, including the Facebook Pages they manage.

How we use it: on our Accounts page the creator presses "Connect
Facebook" and, in Facebook's dialog, chooses which of their Pages to
share with us. We then call GET /me/accounts once to get the list of
those Pages. Each Page appears on our Accounts page, and in the "Publish
to" list of the post composer, where the creator ticks the Page a post
should go to.

Value for the person: the creator sees which of their Pages are
connected and picks the right one for each post. A creator who manages
several Pages connects them all in one sign-in and never has to find or
type a Page ID.

Why it is necessary: without this permission we cannot know which Pages
the creator manages, so we would have no Page to offer in the composer
and publishing to a Page could not work at all. We use the list only to
show the creator their own Pages. We do not use it for analytics or
advertising, and we do not share it with anyone.
```

### pages_read_engagement

```
We request this permission because publishing to a Page with
pages_manage_posts depends on it. We read the Page's name, link and
profile picture to show the connected Page in our Accounts page, and the
tasks the creator has on the Page so that we only offer Pages they are
allowed to post to. After a video is published we read that video's
status and link, so the creator sees when it is live and can open it. We
do not read followers, comments, insights or content posted by other
people.
```

### pages_manage_posts

```
This is the main feature of the Facebook connection. The creator writes a
post in our composer, adds photos or a video, ticks their Page under
"Publish to" and presses "Publish now" or "Schedule". We then create that
post on the Page with POST /{page-id}/feed, /{page-id}/photos or
/{page-id}/videos. We only create posts the creator wrote and asked us to
publish. We do not edit or delete posts on the Page.
```

### business_management

```
We request business_management only as a dependency of pages_show_list
(Facebook Pages) and of instagram_basic and instagram_content_publish
(Instagram through Facebook Login for Business). It is marked as required
on both use cases. In the Instagram sign-in the creator picks the business
portfolio that holds their Instagram account, and we then list the
Instagram accounts they shared with us. We do not read or change business
settings, people, ad accounts or any other business asset.
```

### public_profile

Meta puts this one in the request by itself. Leave it in: without it,
people who have no role on the app cannot sign in with Facebook at all.

```
public_profile is granted automatically when a creator signs in with
Facebook Login on our Accounts page to connect a Facebook Page or an
Instagram account. We need that sign-in so the creator can choose which
Pages or accounts to share with WeBuddhist Create. We do not request,
store or display the person's name, profile picture or any other profile
field. The Accounts page shows only the Pages and Instagram accounts the
creator connected.
```

## Instagram

### instagram_basic

```
A creator connects their professional Instagram account so they can
publish to it from WeBuddhist Create. After they press "Connect Instagram"
and finish the Facebook Login for Business dialog, we call
GET /me/assigned_instagram_accounts to find the accounts they shared, and
GET /{ig-user-id}?fields=username,name,profile_picture_url to show each
account's name and picture on our Accounts page and in the composer. We do
not read the account's media, comments or insights.
```

### instagram_content_publish

```
The creator writes a caption in our composer, adds a photo, several
photos or a video, ticks their Instagram account under "Publish to" and
presses "Publish now" or "Schedule". We create a media container with
POST /{ig-user-id}/media (a photo, a carousel or a reel), wait until
Instagram has processed it, and publish it with
POST /{ig-user-id}/media_publish. We then show the creator a link to the
published post. We only publish content the creator made and asked us to
publish.
```

## Threads

### threads_basic

```
A creator connects their Threads account so they can publish to it from
WeBuddhist Create. After they press "Connect Threads" and approve the
dialog, we call GET /me?fields=id,username,name,threads_profile_picture_url
to show the account's name and picture on our Accounts page. When a post
is being published we read the status of that post's container and, once
it is published, its permalink, so the creator can open it. We do not read
the account's other posts, replies or insights.
```

### threads_content_publish

```
The creator writes a post in our composer, with text only or with photos
or a video, ticks their Threads account under "Publish to" and presses
"Publish now" or "Schedule". We create a container with
POST /{threads-user-id}/threads and publish it with
POST /{threads-user-id}/threads_publish. We only publish content the
creator wrote and asked us to publish. We do not reply, repost or delete.
```
