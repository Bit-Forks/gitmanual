# Self-hosting GitManual

Running GitManual locally needs nothing but Node.js. A public deployment needs three things: a **GitHub token**, a **database** and the **site's address**. This guide sets them up on Vercel and Turso (both have free tiers), but any Node.js host works.

- [1. Run it locally](#1-run-it-locally)
- [2. A GitHub token](#2-a-github-token)
- [3. A database (Turso)](#3-a-database-turso)
- [4. Deploy to Vercel](#4-deploy-to-vercel)
- [5. Optional: rising repos, every day](#5-optional-rising-repos-every-day)
- [6. Optional: AI guides](#6-optional-ai-guides)
- [7. Optional: Finds from a Facebook Page](#7-optional-finds-from-a-facebook-page)
- [Private repos (Connect GitHub)](#private-repos-connect-github)
- [All settings](#all-settings)

## 1. Run it locally

```bash
git clone https://github.com/zainnoori/gitmanual.git
cd gitmanual
npm install
cp .env.example .env.local
npm run dev                  # http://localhost:3000
```

Without a database URL, history is kept in `data/gitmanual.db` (SQLite). Set `GITMANUAL_DB` to use another path. The `data/` folder is git-ignored.

## 2. A GitHub token

Without a token GitHub allows 60 API requests an hour, and each new repo uses 3, so about 20 repos an hour. With a token it's 5,000.

1. Open <https://github.com/settings/personal-access-tokens/new> (fine-grained token).
2. **Repository access:** *Public repositories*. **Permissions:** leave them all as they are; none are needed.
3. Generate it and put it in `.env.local` (and later in your host's settings):

   ```
   GITHUB_TOKEN=github_pat_…
   ```

Use separate tokens for your machine and for production, so you can revoke one without breaking the other.

## 3. A database (Turso)

The database keeps the 12-hour analysis cache, the shelf, votes and cached AI guides. Turso is hosted SQLite, so it's the same engine as the local file.

```bash
brew install tursodatabase/tap/turso      # or: curl -sSfL https://get.tur.so/install.sh | bash
turso auth signup
turso db create gitmanual
turso db show gitmanual --url            # → TURSO_DATABASE_URL
turso db tokens create gitmanual         # → TURSO_AUTH_TOKEN
```

Tables are created on the first request, and new columns are added automatically on upgrades. If a deployment has no database, GitManual still works, just with no cache, shelf or votes.

## 4. Deploy to Vercel

1. Push your fork to GitHub and import it at <https://vercel.com/new>, or use the **Deploy** button in the README.
2. Add these environment variables:

   | Variable | Value |
   |---|---|
   | `GITHUB_TOKEN` | From step 2 |
   | `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | From step 3 |
   | `NEXT_PUBLIC_SITE_URL` | Your address, e.g. `https://gitmanual.com` |
   | `NEXT_PUBLIC_REPO_URL` | Optional: your fork, e.g. `https://github.com/you/gitmanual` |

3. Deploy, then add your domain under **Settings → Domains**.
4. After launch: submit `https://<your-site>/sitemap.xml` in Google Search Console.

## 5. Optional: rising repos, every day

`vercel.json` also runs `/api/cron/trending` daily at 06:00 UTC. It looks up repos gaining stars fast on GitHub (its search API; there's no API for the Trending page) and adds manuals for up to 15 new ones, so they're on the shelf and in the sitemap while people search for them. It needs `CRON_SECRET`.

Only repos that look like real projects are added: a description and a license, some use (issues or forks), no giveaway, cracking or adult words, and an owner account that's at least a year old (an organization, or a person with 20+ followers). Star-farmed and malware repos usually come from fresh accounts. The rules are in `risingRepos` in `lib/github.ts`.

## 6. Optional: AI guides

Without a key, each manual ends with **"Ask Claude"** and **"Ask ChatGPT"** links that open the visitor's own chat with the manual filled in, at no cost to you. Set `ANTHROPIC_API_KEY` to replace them with **"Write my guide"**. Claude reads the repo's key files on the server (the browser only sends the repo name). Each guide is generated once per repo and system and then served from the database, so costs stay bounded by the number of different repos people ask about.

New guides are rate-limited: 5 a day per visitor and 100 a day in all. Guides that are already written are never limited. The numbers are in `lib/limit.ts`.

## 7. Optional: Finds from a Facebook Page

Finds is a `/finds` page that shows a Facebook Page's posts (posters and Reels) as a feed. Each post links to its repo's manual, the repo's page shows a "Featured in …" block, and Reels play in the feed (Facebook's player loads only when someone presses ▶). **It's off unless `FINDS_NAME` is set.**

### Turn it on

```
FINDS_NAME=My Finds
FINDS_ABOUT=Open-source finds, one poster or Reel at a time.
FINDS_URL=https://www.facebook.com/<your-page>
# FINDS_AVATAR=https://…   (defaults to the Page's own profile picture when FB_PAGE_ID is set)
```

### Sync the Page automatically

A post shows up when it points to a repo, checked in this order:
1. a `gitmanual.com/owner/repo` or `github.com/owner/repo` link in the caption,
2. the same kind of link in the Page's own comments,
3. the caption naming a repo that's already on the shelf.

Posts without a match are skipped. Images are copied into the database, because Facebook's links expire.

1. Create an app at <https://developers.facebook.com/apps> and add the **"Manage everything on your Page"** use case. Under its permissions add `pages_show_list`, `pages_read_engagement` and `pages_read_user_content`.
2. In the [Graph API Explorer](https://developers.facebook.com/tools/explorer/), select the app, add the same permissions, click **Generate Access Token**, and pick your Page.
3. Extend the token in the [Access Token Debugger](https://developers.facebook.com/tools/debug/accesstoken/) (**Extend Access Token**).
4. With the extended token, run `<page-id>?fields=name,access_token`, or `me/accounts?fields=id,name,access_token`. The Page's `access_token` doesn't expire.
   - If `me/accounts` is empty or skips your Page, ask for the Page directly by its ID. Pages owned by a Business portfolio can also need the `business_management` permission, and your account needs **full control** of the Page.
5. Set the sync settings:

   ```
   FB_PAGE_ID=1234567890
   FB_PAGE_TOKEN=EAAB…
   CRON_SECRET=<any long random string>
   ```

`vercel.json` runs the sync daily at 07:00 UTC, the limit on Vercel's Hobby plan. On Pro you can run it hourly (`0 * * * *`). To sync right after posting:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<your-site>/api/cron/facebook
# ?images=1 also re-downloads images for posts already saved
```

The response lists what was added, updated and skipped, with the reason for each skip.

### Add posts by hand

Put a file in `content/finds/` (e.g. `2026-11-04-peekaboo.md`): a few settings between `---` lines, then the caption exactly as written.

```
---
repo: openclaw/Peekaboo
kind: poster              # or: reel
image: https://example.com/peekaboo.png
url: https://www.facebook.com/<your-page>/posts/…
date: 2026-11-04
---
Your AI can actually SEE your screen now? 😳
#macos #opensource
```

A file with the same `url` as a synced post overrides it, which is handy for fixing a caption.

## Private repos (Connect GitHub)

A private repo's page offers two ways in: **Connect GitHub** (the GitManual GitHub App, read-only, on the repos the visitor picks) or a **fine-grained token** they paste (kept in their browser). Either way the manual is built for that request only and never saved, listed, voted on or sent to an AI service ([`app/api/private`](../app/api/private/route.ts)).

To turn on Connect GitHub, create a GitHub App at [github.com/settings/apps/new](https://github.com/settings/apps/new):

- **Callback URL** and **Setup URL**: `https://<your-site>/api/github/callback`. Tick **Request user authorization (OAuth) during installation** and **Redirect on update**; leave **Expire user authorization tokens** on.
- **Webhook**: off.
- **Repository permissions**: **Contents: Read-only** (Metadata: Read-only is added automatically). Nothing else.
- **Where can it be installed**: Any account.

Then generate a client secret and set `GITHUB_APP_SLUG` (from `github.com/apps/<slug>`), `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` and `SESSION_SECRET` (`openssl rand -hex 32`).

The JSON API and the MCP server open private repos too, with a free GitManual API key (`Authorization: Bearer gm_…`, made at `/developers`) and your own read-only token as `X-GitHub-Token`. Public repos ignore the token; private answers are never saved or cached. Without a key, the API and MCP server answer 60 requests an hour (10 new repos a day); a free key raises that to 250 requests and 50 new repos an hour. Besides manuals, the API has `/api/v1/search` (the shelf, with filters), `/api/v1/lists` and `/api/v1/lists/{slug}`, and `/api/v1/alternatives` (similar repos that run on a system); the MCP server has a tool for each. Full docs: [`/developers`](https://gitmanual.com/developers).

```bash
curl -H "Authorization: Bearer $GITMANUAL_KEY" -H "X-GitHub-Token: $GITHUB_TOKEN" \
  "https://gitmanual.com/api/v1/manual?repo=acme/internal-app&os=mac&format=md"
```

## All settings

All settings are environment variables, and every one is optional for local use. See [`.env.example`](../.env.example).

| Variable | What for |
|---|---|
| `GITHUB_TOKEN` | GitHub API limit 60 → 5,000 requests/hour. **Needed in production** |
| `GITMANUAL_DB` | Path of the local SQLite file (default `data/gitmanual.db`) |
| `NEXT_PUBLIC_SITE_URL` | The site's address, for canonical links, the sitemap and share images. **Needed in production** |
| `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` | Hosted database for history, cache and votes. **Needed in production** (falls back to a local file in development) |
| `ANTHROPIC_API_KEY` | Optional: "Write my guide", the repo chat and Deep Inspection (Claude) |
| `CHAT_ENABLED`, `CHAT_MODEL` | Optional: `CHAT_ENABLED=on` turns on "Ask about this repo" (needs the key, the GitHub App and a database). `CHAT_MODEL` picks the model |
| `PRO_ENABLED`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Optional: [GitManual Pro](https://gitmanual.com/pro) through Stripe. Run `npm run stripe:setup` once and add a webhook at `/api/stripe/webhook` |
| `NEXT_PUBLIC_CARBON_SERVE`, `NEXT_PUBLIC_CARBON_PLACEMENT` | Optional: one Carbon ad on manual, shelf, list and developer pages (hidden for Pro). `next dev` shows a placeholder |
| `NEXT_PUBLIC_ETHICALADS_PUBLISHER` | Optional: EthicalAds in the same box as Carbon. Which network runs, and the share of page views that ask EthicalAds first, is switched on /admin/sponsors; each fills in when the other has no ad. Never both on one page |
| `INDEXNOW_KEY` | Optional: tells Bing and others about each new manual right away |
| `NEXT_CHROME_EXTENSION_URL`, `PRODUCT_HUNT_URL` | Optional: links to the extension's store page and to a launch page |
| `NEXT_PUBLIC_REPO_URL` | Your fork's GitHub URL: a GitHub link with stars in the menu, and "Report a wrong setup" |
| `RATE_LIMITS`, `LIMIT_SALT` | Limits are on by default (new analyses 40/hour per visitor and 1,000/hour in all, new AI guides 5/day and 100/day, votes once per repo and system a day). `RATE_LIMITS=off` turns them off; `LIMIT_SALT` is any random string that keeps visitor codes unguessable |
| `FINDS_*`, `FB_PAGE_*`, `CRON_SECRET` | Optional [Finds](#7-optional-finds-from-a-facebook-page) page: posts from a Facebook Page, each linked to its manual |
| `GITHUB_APP_*`, `SESSION_SECRET` | Optional: "Connect GitHub" for [private repos](#private-repos-connect-github), and sign-in for saved repos, the chat, Pro and free API keys. Without them, visitors can still paste their own read-only token |
| `ADMIN_GITHUB_LOGINS` | Optional: GitHub usernames who can open `/admin`: API keys, chat and AI spend, saves and interest stats |
