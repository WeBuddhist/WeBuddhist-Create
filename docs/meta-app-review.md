# Meta App Review: text for the form

What to paste into Meta's App Review form for the app `WeBuddhist Create`.
Written 11 December 2026 from what the adapters in `lib/publish/networks/`
do. If an adapter changes what it asks Meta for, change the matching text
here before the next request.

Meta asks for a separate description for each permission and rejects
copies, so each one below is different. The same video can be uploaded
for every permission of one network.

The form asks three things of every permission: how the app uses it, how
that adds value for the person, and why the app cannot work without it.
Each text answers them in that order. Every paragraph is one long line,
so it pastes into the form without line breaks in the middle of a
sentence.

## Reviewer instructions

Four boxes on the last page of the form. Fill in the two blanks before
pasting. Do not use a personal account.

### Instructions for accessing the app (instructions-web-2)

```
Facebook Login: yes. WeBuddhist Create uses Facebook Login for Business to connect a Facebook Page and an Instagram professional account, so that a person can publish their own posts to them. It is not used to sign in to the website; the website signs people in with Google or Apple. A Threads account is connected through the Threads sign-in, not Facebook Login.

About the website
WeBuddhist Create (https://create.webuddhist.com) is a website where Buddhist teachers and creators write a post once and publish it to their own social accounts. It is a website only; there is no mobile app. No payment or membership is needed.

Sign in to the website
1. Open https://create.webuddhist.com/login
2. Press "Continue with Google" and sign in with this test account:
Email: ________
Password: ________

Connect an account
3. Open https://create.webuddhist.com/studio/publish/accounts
4. Press "Connect Facebook", "Connect Instagram" or "Connect Threads" and sign in with your own test account. "Connect Facebook" and "Connect Instagram" open Facebook Login. "Connect Threads" opens the Threads sign-in. For Facebook choose a Page. For Instagram choose a business portfolio and a professional Instagram account.
5. The account now appears on the Accounts page with its name and picture.

Publish a post
6. Open https://create.webuddhist.com/studio/publish
7. Write a caption and add a JPEG photo (Instagram needs a photo or video).
8. Under "Publish to", tick the account you connected.
9. Press "Publish now". The post's page shows its progress and, when it is published, a link to the post on the network.

Disconnect
10. On the Accounts page press "Disconnect" on the account and confirm. The website deletes the access token it held.
```

### Is Facebook Login integrated on this platform? (fblogin-web-1)

Yes.

### Access codes or test credentials (accesscode-web-1)

```
No payment or membership is needed; every feature is open to any signed-in person. The only credentials needed are the Google test account in the instructions above (Email: ________ Password: ________).
```

### Gift codes (accesscode-web-2)

Leave empty: there is nothing to download.

### Geographic limits (geo-web-5)

```
None. The website is not limited to any country and uses no geo-blocking or geo-fencing.
```

## Facebook Pages

### pages_show_list

```
WeBuddhist Create (https://create.webuddhist.com) is a website where Buddhist teachers and creators write a post once and publish it to their own social accounts, including the Facebook Pages they manage.

How we use it: on our Accounts page the creator presses "Connect Facebook" and, in Facebook's dialog, chooses which of their Pages to share with us. We then call GET /me/accounts once to get the list of those Pages. Each Page appears on our Accounts page, and in the "Publish to" list of the post composer, where the creator ticks the Page a post should go to.

Value for the person: the creator sees which of their Pages are connected and picks the right one for each post. A creator who manages several Pages connects them all in one sign-in and never has to find or type a Page ID.

Why it is necessary: without this permission we cannot know which Pages the creator manages, so we would have no Page to offer in the composer and publishing to a Page could not work at all. We use the list only to show the creator their own Pages. We do not use it for analytics or advertising, and we do not share it with anyone.
```

### pages_read_engagement

```
How we use it: when a creator connects a Facebook Page on our Accounts page, we read that Page's name, link and profile picture, and the tasks the creator has on the Page. The name and picture identify the Page on our Accounts page and in the post composer. The tasks let us offer only Pages the creator is allowed to create content on. After a video is published, we read that one video's status and link.

Value for the person: the creator recognises each connected Page at a glance, is never offered a Page they cannot post to, and sees when a video they published is live, with a link to open it on Facebook.

Why it is necessary: publishing to a Page with pages_manage_posts depends on this permission, and without it we could not show which Page is which or tell the creator that their video finished processing. We do not read followers, comments, insights or content posted by other people.
```

### pages_manage_posts

```
How we use it: this is the main feature of the Facebook connection. The creator writes a post in our composer, adds photos or a video if they wish, ticks their Page under "Publish to" and presses "Publish now" or "Schedule". We then create that post on the Page: POST /{page-id}/feed for text, POST /{page-id}/photos for photos, POST /{page-id}/videos for a video.

Value for the person: a teacher or creator prepares a post once and it goes to their Facebook Page together with their other accounts, now or at a time they choose, without opening each network and repeating the work.

Why it is necessary: a post cannot be created on a Page without this permission, so the Facebook part of our product would not exist. We only create posts the creator wrote and asked us to publish. We never post by ourselves, and we do not edit or delete posts on the Page.
```

### business_management

```
How we use it: we request business_management only as a dependency of pages_show_list (Facebook Pages) and of instagram_basic and instagram_content_publish (Instagram through Facebook Login for Business). It is marked as required on both use cases. In the Instagram sign-in the creator picks the business portfolio that holds their Instagram account, and we then list the Instagram accounts they shared with us.

Value for the person: a creator whose Page or Instagram account is managed through a business portfolio can connect it. Without this they would finish the sign-in and find nothing to connect.

Why it is necessary: Pages and Instagram accounts that are managed through a business portfolio are not returned to us without it. We do not read or change business settings, people, ad accounts or any other business asset.
```

### public_profile

Meta puts this one in the request by itself. Leave it in: without it,
people who have no role on the app cannot sign in with Facebook at all.

```
How we use it: public_profile is granted automatically when a creator signs in with Facebook Login on our Accounts page to connect a Facebook Page or an Instagram account. We do not request, store or display the person's name, profile picture or any other profile field.

Value for the person: the sign-in is what lets the creator choose, in Facebook's own dialog, which Pages or accounts to share with WeBuddhist Create.

Why it is necessary: Facebook Login cannot complete without it, so no Page or Instagram account could be connected. Our Accounts page shows only the Pages and Instagram accounts the creator connected, never the person's own profile.
```

## Instagram

### instagram_basic

```
How we use it: after the creator presses "Connect Instagram" on our Accounts page and finishes the Facebook Login for Business dialog, we call GET /me/assigned_instagram_accounts to find the professional accounts they shared, and GET /{ig-user-id}?fields=username,name,profile_picture_url for each one. We show its name and picture on our Accounts page and in the post composer. After a post we published goes live, we read that post's permalink.

Value for the person: the creator sees exactly which Instagram account is connected, chooses it by name and picture when publishing, and gets a link to open the published post on Instagram.

Why it is necessary: instagram_content_publish depends on it, and without it we would not know which Instagram account to publish to. We do not read the account's other media, comments or insights.
```

### instagram_content_publish

```
How we use it: the creator writes a caption in our composer, adds a photo, several photos or a video, ticks their Instagram account under "Publish to" and presses "Publish now" or "Schedule". We create a media container with POST /{ig-user-id}/media (a photo, a carousel or a reel), wait until Instagram has processed it, and publish it with POST /{ig-user-id}/media_publish.

Value for the person: a teacher or creator publishes to Instagram from the same place they write for their other accounts, from a computer, and can set a post to go out at a time that suits their audience.

Why it is necessary: this permission is the only way to publish to an Instagram professional account, which is what the creator connects the account for. We only publish content the creator made and asked us to publish, and we do not delete or change anything on the account.
```

## Threads

### threads_basic

```
How we use it: after the creator presses "Connect Threads" on our Accounts page and approves the dialog, we call GET /me?fields=id,username,name,threads_profile_picture_url. We show the account's name and picture on our Accounts page and in the post composer. While a post is being published we read the status of that post's container and, once it is live, its permalink.

Value for the person: the creator sees which Threads account is connected, sees when their post has been published, and gets a link to open it on Threads.

Why it is necessary: threads_content_publish depends on it, and without it we could not identify the account or tell the creator whether their post went out. We do not read the account's other posts, replies or insights.
```

### threads_content_publish

```
How we use it: the creator writes a post in our composer, with text only or with photos or a video, ticks their Threads account under "Publish to" and presses "Publish now" or "Schedule". We create a container with POST /{threads-user-id}/threads (text, an image, a video or a carousel) and, once Threads has processed any files, publish it with POST /{threads-user-id}/threads_publish.

Value for the person: a teacher or creator writes a post once and it goes to Threads alongside their other accounts, straight away or at a time they pick, instead of posting the same thing by hand in each app.

Why it is necessary: publishing is the whole purpose of the Threads connection, and no post can be created without this permission. We only publish content the creator wrote and asked us to publish. We do not reply, repost or delete.
```
