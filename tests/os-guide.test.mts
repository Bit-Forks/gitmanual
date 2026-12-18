import assert from "node:assert/strict";
import { test } from "node:test";
import { osGuide } from "../lib/os-guide.ts";

// "<app> on Windows / Linux" (lib/os-guide.ts): only what this repo needs, nothing for a repo with nothing to say.
const noInstall = { release: null, commands: [], declared: null, platforms: [], downloadPage: null } as never;
const steps = (mac: string[], windows: string[], linux: string[]) => ({
  mac: [{ title: "Set up", commands: mac }],
  windows: [{ title: "Set up", commands: windows }],
  linux: [{ title: "Set up", commands: linux }],
});
const data = (over: Record<string, unknown>, install = noInstall) =>
  ({
    meta: { fullName: "acme/tool", htmlUrl: "https://github.com/acme/tool", fileCount: 40 },
    install,
    analysis: { runtimes: [], tools: [], services: [], packageManagers: [], osNotes: { mac: [], windows: [], linux: [] }, steps: steps([], [], []), ...over },
  }) as never;
const titles = (g: ReturnType<typeof osGuide>) => g?.problems.map((p) => p.title) ?? [];

test("os guide: none on macOS, none for a repo with nothing system-specific", () => {
  assert.equal(osGuide(data({}), "mac"), null);
  assert.equal(osGuide(data({}), "windows"), null);
  assert.equal(osGuide(data({}), "linux"), null);
});

test("os guide: a Node repo on Windows gets the script policy, PATH and nvm problems", () => {
  const d = data({
    runtimes: [{ name: "Node.js", source: "package.json" }],
    steps: steps(["brew install nvm", "nvm install --lts", "npm install"], ["winget install CoreyButler.NVMforWindows", "nvm install lts", "nvm use lts", "npm install"], ["nvm install --lts", "npm install"]),
  });
  const g = osGuide(d, "windows");
  assert.deepEqual(g?.differs, ["winget install CoreyButler.NVMforWindows"]);
  const t = titles(g);
  assert.ok(t.some((x) => /Running scripts is disabled/.test(x)));
  assert.ok(t.some((x) => /`nvm` “is not recognized”/.test(x)));
  assert.ok(t.some((x) => /nvm use/.test(x)));
  assert.ok(!t.some((x) => /python|Docker|linker/i.test(x)));
});

test("os guide: Python and Docker on Linux; uv repos skip the pip problem", () => {
  const d = data({ runtimes: [{ name: "Python", source: "pyproject.toml" }], tools: ["Docker"], steps: steps(["pip install ."], ["pip install ."], ["sudo apt install python3 python3-venv", "pip install ."]) });
  const t = titles(osGuide(d, "linux"));
  assert.ok(t.some((x) => /externally-managed-environment/.test(x)));
  assert.ok(t.some((x) => /docker\.sock/.test(x)));
  assert.ok(t.some((x) => /Not on Ubuntu/.test(x)));
  const uv = data({ runtimes: [{ name: "Python", source: "pyproject.toml" }], packageManagers: [{ name: "uv", source: "uv.lock" }], steps: steps(["uv sync"], ["uv sync"], ["uv sync"]) });
  assert.ok(!titles(osGuide(uv, "linux")).some((x) => /externally/.test(x)));
});

test("os guide: the repo's own AppImage, clone URL and size show up in the fixes", () => {
  const asset = { name: "Tool-1.0.AppImage", url: "", size: 1, downloads: 0, os: "linux", arch: null, kind: "AppImage", recommended: true, commands: [] };
  const g = osGuide(data({}, { ...(noInstall as object), release: { assets: [asset] } } as never), "linux");
  assert.match(g?.problems[0].fix ?? "", /chmod \+x Tool-1\.0\.AppImage/);
  const big = data({ tools: ["Docker"], steps: steps(["./scripts/start.sh"], ["docker compose up"], ["./scripts/start.sh"]) });
  (big as { meta: { fileCount: number } }).meta.fileCount = 12000;
  const w = osGuide(big, "windows");
  assert.ok(w?.problems.some((p) => p.fix.includes("git clone --config core.autocrlf=input https://github.com/acme/tool")));
  assert.ok(w?.problems.some((p) => p.fix.includes("12,000 files")));
});
