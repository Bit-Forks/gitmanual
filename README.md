<h1 align="center">
  <img src="docs/readme-title.png" width="354" height="80" alt="GitManual" />
</h1>

<p align="center">
  <b>Found it on GitHub? Get it running.</b><br />
  Check if a GitHub project will run on your computer and get step-by-step setup instructions for macOS, Windows or Linux.<br />
  Free and open source.
</p>

<p align="center">
  <a href="https://gitmanual.com">Website</a> ·
  <a href="#try-it-yourself">Try it</a> ·
  <a href="#free-chrome-extension">Chrome extension</a> ·
  <a href="docs/self-hosting.md">Self-hosting</a>
</p>

<p align="center">
  <a href="https://gitmanual.com/zainnoori/gitmanual"><img src="https://gitmanual.com/zainnoori/gitmanual/badge.svg" alt="Setup manual" /></a>
  <a href="https://chromewebstore.google.com/detail/gitmanual-setup-manual-fo/pligngoaodepejbdcdanjakbnejbmdkn"><img src="https://img.shields.io/badge/Chrome-extension-15161a?logo=googlechrome&logoColor=white" alt="Chrome extension" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-ff6b2c" alt="MIT license" /></a>
</p>

<a href="https://gitmanual.com/ollama/ollama"><img src="docs/demo.gif" alt="Changing github.com/ollama/ollama to gitmanual.com/ollama/ollama in the address bar opens Ollama's setup manual" /></a>

## Just change one word

Replace **hub** with **manual** in any GitHub repository URL:

<p align="center">
  <code>github.com/ollama/ollama</code> &nbsp;→&nbsp; <code><b>gitmanual.com</b>/ollama/ollama</code>
</p>

You get a setup manual for that repo, made from its own files. No sign-up.

## Try it yourself

| Repo | What you'll see |
|---|---|
| [ollama/ollama](https://gitmanual.com/ollama/ollama) | Available for macOS, Windows and Linux: the right download for your system and chip |
| [exelban/stats](https://gitmanual.com/exelban/stats) | A macOS-only app: on Windows or Linux, you get similar apps that do run there |
| [louislam/uptime-kuma](https://gitmanual.com/louislam/uptime-kuma) | A self-hosted app: Docker or Node setup, step by step |

If GitManual saves you an afternoon, a ⭐ on this repo helps other people find it.

<!-- sponsor:start -->

<p align="center"><sub><b>Your product here</b> · <a href="https://gitmanual.com/advertise">Sponsor GitManual and reach developers setting up new tools</a></sub></p>

<!-- sponsor:end -->

## Why GitManual?

You find a great project, open the README, and it starts with `npm install`. Which Node version? Do you need Docker? Does it even run on Windows? An hour later, you're still troubleshooting installation errors.

GitManual answers those questions **before you clone anything**, and gives you steps written for your system.

## What you get

<a href="https://gitmanual.com/ollama/ollama"><img src="docs/manual.png" alt="The setup manual for ollama/ollama: the license, maintenance and usage checks, 'Yes, it installs on your macOS' for an Apple Silicon Mac, and where to start: the ready-made app, the maintainers' guide, 5 steps or the project's site" /></a>

- **Will it work on my device?** A yes, maybe or no for your system and chip, with the reasons. If it won't, you get alternatives that support your system.
- **Start here:** the best way in: a download, the maintainers' own guide, a setup script or GitHub Codespaces.
- **Parts list and steps:** what to install, then copy-paste commands for macOS, Windows or Linux, with fixes for common errors.
- **Setup script:** the same steps as one `setup.sh` or `setup.ps1`. It stops at the first error and skips what's already installed.
- **Ask about this repo:** answers to setup questions from the repo's own files.
- **Before you start:** the license, maintenance activity, and how widely it's used.

Explore [the shelf](https://gitmanual.com/shelf) to discover public repositories people are setting up, or browse [lists](https://gitmanual.com/lists) by operating system and use case, like self-hosted apps or AI tools that run on Windows.

### How it fits together

A free diagram on every manual: the app's parts, how they talk, and what happens when you use it. Click a part to open its code.

<a href="https://gitmanual.com/mastodon/mastodon#diagram"><img src="docs/diagram.png" alt="How Mastodon fits together: the web page and command line tool, the web server, live updates and background jobs, and the database and Redis cache, with numbered lines for what happens when you open your timeline or post" /></a>

## Free Chrome extension

**Setup manual**, **Ask AI** and **Diagram** buttons on every GitHub repo, next to Star and Fork. [Add it to Chrome](https://chromewebstore.google.com/detail/gitmanual-setup-manual-fo/pligngoaodepejbdcdanjakbnejbmdkn) (works in Edge and Brave too).

<a href="https://chromewebstore.google.com/detail/gitmanual-setup-manual-fo/pligngoaodepejbdcdanjakbnejbmdkn"><img src="docs/extension-demo.gif" alt="Clicking Ask AI on a GitHub repo opens a side panel, where GitManual AI Agent explains how to install the repo on macOS and flags a risky command" /></a>

## For AI assistants and developers

**MCP server**, no login needed. In Claude Code:

```bash
claude mcp add --transport http gitmanual https://gitmanual.com/mcp
```

In Claude, Cursor and other clients, add `https://gitmanual.com/mcp` as a custom connector.

**JSON API**

```
GET https://gitmanual.com/api/v1/manual?repo=ollama/ollama&os=mac
```

[Documentation and free API keys →](https://gitmanual.com/developers)

## Add GitManual to your README

Maintainers: help newcomers get your project running. Add this badge and swap in your `owner/repo`:

[![Setup manual](https://gitmanual.com/ollama/ollama/badge.svg)](https://gitmanual.com/ollama/ollama)

```markdown
[![Setup manual](https://gitmanual.com/owner/repo/badge.svg)](https://gitmanual.com/owner/repo)
```

## How it works

- **No cloning, no running code.** GitManual reads the repo's setup files through the GitHub API: the README, package manifests, version pins, Docker and CI files, and `.env` examples.
- **Rule-based detection.** The stack, versions, system support and steps come from rules you can read in [`lib/`](lib/). AI is used only for the repo chat, written guides and Deep Inspection.
- **Local compatibility checks.** GitManual detects your operating system and processor in your browser and compares them with the project's requirements.
- **Private repos stay private.** With Connect GitHub (read-only) or your own token, a private repo's manual is made for that request only, never saved, listed or sent to an AI service.

Verdicts can be wrong when a README doesn't say what a project supports. [How it works](https://gitmanual.com/how-it-works) explains the verdicts and their limits.

## Self-host it

Requires **Node.js 20.9+**.

```bash
git clone https://github.com/zainnoori/gitmanual.git
cd gitmanual
npm install
npm run dev
```

Then open <http://localhost:3000> in your browser.

It works out of the box with a local SQLite file. Settings, a database and deploying are in the [self-hosting guide](docs/self-hosting.md).

<a href="https://vercel.com/new/clone?repository-url=https://github.com/zainnoori/gitmanual&env=GITHUB_TOKEN,TURSO_DATABASE_URL,TURSO_AUTH_TOKEN,NEXT_PUBLIC_SITE_URL&envDescription=See%20docs%2Fself-hosting.md&project-name=gitmanual"><img src="https://vercel.com/button" alt="Deploy with Vercel" height="20" /></a>

## Contributing

Wrong steps for a repo? That's the most useful bug report there is. [Open an issue](../../issues/new/choose) with the repo link, or fix a rule yourself: [CONTRIBUTING.md](CONTRIBUTING.md) explains where things live.

Known gaps: apps in subfolders of big repos (monorepos), system support a README doesn't mention, and install guides that live only on a project's website.

## GitManual Pro

The core setup experience is free. [Pro](https://gitmanual.com/pro) adds:

- **Deep Inspection:** a report on a repo before you rely on it: setup steps the README leaves out, license terms, exposed secrets, vulnerable dependencies, and maintenance activity.
- **The AI helper without a daily limit**, on the site and in the extension.
- **PDF manuals** and **no ads**.

## Support GitManual

GitManual is free and built by one person. If it helps you:

- ⭐ Star this repo
- ❤️ [Sponsor on GitHub](https://github.com/sponsors/zainnoori) or [buy me a coffee on Ko-fi](https://ko-fi.com/zainnoori)
- 📣 [Advertise](https://gitmanual.com/advertise) to developers who are setting up new tools

## Star History

<a href="https://star-history.com/#zainnoori/gitmanual&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=zainnoori/gitmanual&type=Date&theme=dark" />
    <img alt="Star history of zainnoori/gitmanual" src="https://api.star-history.com/svg?repos=zainnoori/gitmanual&type=Date" />
  </picture>
</a>

## License

[MIT](LICENSE). The repos GitManual describes keep their own licenses. The PDF manual design (Pro) lives in a separate private package; without it everything builds and runs, and PDF downloads show as unavailable.
