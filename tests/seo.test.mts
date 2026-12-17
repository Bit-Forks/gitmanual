import assert from "node:assert/strict";
import { test } from "node:test";
import { analyze } from "../lib/detect.ts";
import { facetsOf, isBait, ownOsPage } from "../lib/facets.ts";

// What search engines are told (lib/facets.ts): which system pages are their own page, and which repos are kept out.
const noInstall = { release: null, commands: [], declared: null, platforms: [], downloadPage: null } as never;
const meta = { fullName: "acme/tool", description: "A tool", topics: [], archived: false };
const manual = (readme: string, files: string[] = ["README.md"]) => ({
  meta,
  install: noInstall,
  analysis: analyze({ owner: "acme", repo: "tool" }, { "README.md": readme }, new Set(files), files, null, "A tool"),
});

test("system pages: /macos is never its own page (the manual opens on macOS)", () => {
  const d = manual("# Tool\n\n## Install\n\n```\nnpm install -g tool\n```");
  assert.equal(ownOsPage(d, "mac"), false);
});

test("system pages: the same commands, notes, fit and no download point at the manual", () => {
  const d = manual("# Tool\n\nDocs only.");
  const same = { ...d, analysis: { ...d.analysis, steps: { mac: d.analysis.steps.mac, windows: d.analysis.steps.mac, linux: d.analysis.steps.mac }, osNotes: { mac: [], windows: [], linux: [] } } };
  assert.equal(ownOsPage(same, "windows"), false);
  assert.equal(ownOsPage(same, "linux"), false);
});

test("system pages: other commands or a download for that system make it its own page", () => {
  const d = manual("# Tool\n\nDocs only.");
  const base = { mac: [{ title: "Run it", commands: ["./run.sh"] }], windows: [{ title: "Run it", commands: [".\\run.ps1"] }], linux: [{ title: "Run it", commands: ["./run.sh"] }] };
  const other = { ...d, analysis: { ...d.analysis, steps: base, osNotes: { mac: [], windows: [], linux: [] } } };
  assert.equal(ownOsPage(other, "windows"), true);
  assert.equal(ownOsPage(other, "linux"), false);
  const dl = { ...other, install: { ...(noInstall as object), release: { assets: [{ os: "linux" }] } } as never };
  assert.equal(ownOsPage(dl, "linux"), true);
  assert.match(facetsOf(other), / page:windows /);
  assert.doesNotMatch(facetsOf(other), / page:(mac|linux) /);
});

test("bait: scams, freebies, cracks, adult and gambling", () => {
  for (const [name, desc] of [
    ["worldonlyu/Google_AI_Pro_2Year_ZeroCost_Auto", null],
    ["mmdoctor/google-pro-helper", "Automates Google AI Pro subscription steps"],
    ["someone/robux-gen", "Free Robux generator"],
    ["x/game-tool", "Undetected aimbot and spoofer"],
    ["x/photoshop-2026", "Photoshop cracked, keygen included"],
    ["x/tv", "Get 12 months free of every streaming service"],
    ["x/slots", "Online casino bot"],
    ["x/drops", "Crypto airdrop farming bot for 50 wallets"],
  ] as const)
    assert.equal(isBait(name, desc), true, name);
  assert.match(facetsOf({ ...manual("# T"), meta: { ...meta, fullName: "x/slots", description: "Online casino bot" } }), / bait /);
});

test("bait: honest repos that only share a word", () => {
  for (const [name, desc] of [
    ["NationalSecurityAgency/ghidra", "A software reverse engineering framework"],
    ["Alishahryar1/free-claude-code", "Use Claude Code with free models"],
    ["sindresorhus/awesome", "Awesome lists about all kinds of interesting topics"],
    ["louislam/uptime-kuma", "A fancy self-hosted monitoring tool"],
    ["freeCodeCamp/freeCodeCamp", "Learn to code for free"],
    ["x/hackathon-starter", "A boilerplate for Node.js web applications"],
    ["google/gemini-cli", "An open-source AI agent that brings Gemini into your terminal"],
    ["localsend/localsend", "An open-source cross-platform alternative to AirDrop"],
  ] as const)
    assert.equal(isBait(name, desc), false, name);
  assert.doesNotMatch(facetsOf(manual("# T")), / bait /);
});
