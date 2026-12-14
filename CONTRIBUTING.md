# Contributing to GitManual

Thanks for helping more people get open source running. Every fixed rule fixes the manual for many repos at once.

## The most useful contribution: a wrong setup

If GitManual gave a wrong step, command or "Will it work?" answer for a repo, [open a "Wrong setup" issue](../../issues/new?template=wrong-setup.yml) with:

- the repo,
- your system (and chip, if it matters),
- what GitManual said and what actually worked, ideally with a link to where the repo's README or docs say so.

That's often all a fix needs.

## Making a change

```bash
npm install
npm run dev          # http://localhost:3000
npm run typecheck
npm run build
npm run check:scripts   # setup scripts for every repo you've looked up
```

Add a `GITHUB_TOKEN` to `.env.local` if you'll be looking up many repos ([how](docs/self-hosting.md#2-a-github-token)). After a rule change, open the repos it affects: saved analyses are re-made automatically when `VERSION` in `lib/pipeline.ts` is bumped, so bump it when a change alters results.

All commands:

| Command | Does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` | Type check |
| `npm test` | Tests (Node's test runner, against a throwaway database) |
| `npm run check:scripts` | Build and check the setup script of every repo in the local database (`-- --add` also analyzes the test list) |
| `npm run inspect:top` | Deep Inspection reports ahead of time for the most-viewed repos (`-- --top 50`, `-- --dry`) |
| `npm run chat:eval` | Check the repo chat's answers against a fixed set of questions |
| `npm run stripe:setup` | Create the Pro product and prices in your Stripe account, once |
| `npm run db:push` | Copy the local SQLite history into a Turso database |
| `npm run extension:zip` | Package the browser extension for the store |

### Where things live

| To fix… | Look in |
|---|---|
| A stack, version or framework that isn't detected | `lib/detect.ts`, and `lib/os.ts` for how to install it on each system |
| The wrong download picked from a release | `lib/install.ts` (`classifyOs`, `classifyArch`, `KINDS`) |
| An install command missed, or a dependency shown as the app | `lib/install.ts` (`METHODS`, `installsThisProject`) |
| README sections, tools or troubleshooting tips | `lib/readme.ts` (`TOOLS`, `TIPS`) |
| "Start here": setup guides, scripts, docs links | `lib/guides.ts` |
| "Will it work on my device?" | `lib/fit.ts`, and `lib/platforms.ts` for what READMEs say about systems |
| The setup script (`setup.sh` / `setup.ps1`) | `lib/script.ts`; repos it's tested on: `scripts/setup-test-repos.json` |
| The UI | `app/`, following [DESIGN.md](DESIGN.md) |

### Project structure

```
app/                    Pages and API routes (Next.js App Router)
  [owner]/[repo]/       The manual, its Deep Inspection page, share image, poster and setup scripts
  shelf/  lists/  finds/  how-it-works/  developers/  pro/  profile/saved/  admin/
  api/                  analyze, guide, chat, inspection, saved, account, vote, v1 (public API), stripe, github (sign-in)
  mcp/                  The MCP server
lib/
  pipeline.ts           cache → GitHub → analysis → save
  github.ts             GitHub API and raw file downloads
  detect.ts             Stack, versions, services and per-OS steps
  install.ts            Release downloads and README install commands
  readme.ts  guides.ts  README sections, setup guides, scripts, docs links
  fit.ts  platform.ts   "Will it work on my device?", and projects made for one system
  facts.ts  facets.ts   "Before you start", and the tags the shelf and lists filter by
  inspection/           Deep Inspection: collect facts, rules, Claude's wording, labels
  chat.ts  checks.ts    The repo chat and the checks on its answers
  budget.ts  limit.ts   AI spend caps and rate limits
  pro.ts  stripe.ts  session.ts  viewer.ts   Pro, payments and GitHub sign-in
  os.ts                 Per-OS installers and PowerShell rewrites
  db.ts                 Turso / SQLite
  og.tsx                Share images and posters
  facebook.ts  picks.ts Optional Finds (Facebook Page sync)
extension/              The browser extension
```

The visual language (an assembly manual: ink outlines, a wrench-orange box, sticker verdicts) is described in [DESIGN.md](DESIGN.md).

### Rules of thumb

- **A missing step beats a wrong one.** Every command shown must come from the repo's own files or a well-known installer (Homebrew, winget, nvm, uv, rustup…). When unsure, point to the maintainers' guide.
- **A "no" needs the project's own words.** Only say a system isn't supported when the repo says so, and quote it.
- **Test on real repos.** In the PR, name one or two repos that show the before and after.
- Match the surrounding code style. Comments explain *why*, not *what*.

## Known gaps

These are the known gaps. Help is welcome:

- Apps inside subfolders of big repos (monorepos) are listed but not fully set up.
- System support that a README doesn't mention can't be detected (vLLM on Windows, for example).
- Install guides that live only on a project's website are linked, not turned into steps.

## Pull requests

- One change per PR.
- `npm run typecheck`, `npm run build` and `npm run check:scripts -- --add` pass (CI checks all three). The **Setup scripts** workflow also runs the scripts, built from your branch, on real macOS, Windows and Linux machines: on pull requests that touch `lib/`, and weekly. To see one script: `npm run -s setup-script -- owner/repo linux`. The **Accuracy run** workflow runs the scripts for 100 random shelf repos (`scripts/accuracy-sample.json`) and reports the pass rate.
- Be kind in reviews. See the [Code of Conduct](CODE_OF_CONDUCT.md).
