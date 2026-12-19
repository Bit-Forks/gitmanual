import assert from "node:assert/strict";
import { test } from "node:test";
import { checkArchitecture, layerOf, partUrl, toMermaid } from "../lib/architecture.ts";

// "How it fits together" (lib/architecture.ts): what Claude writes is kept only where the files back it up.
const paths = ["apps/web/package.json", "apps/web/app/page.tsx", "apps/workers/index.ts", "packages/db/index.ts", "README.md"];

test("architecture: parts keep only paths that exist (files or folders), and links only between kept parts", () => {
  const a = checkArchitecture(
    {
      summary: " A web app with workers. ",
      parts: [
        { name: "Web app", role: "Next.js UI", paths: ["./apps/web/", "apps/web/made-up.ts"] },
        { name: "Workers", role: "Background jobs", paths: ["apps/workers/index.ts"] },
        { name: "Database", role: "Drizzle", paths: ["packages/db"] },
        { name: "Ghost", role: "Not in the files", paths: ["src/nowhere.ts"] },
        { name: "Workers", role: "A duplicate", paths: ["apps/workers"] },
      ],
      links: [
        { from: "Web app", to: "Database", label: "SQL" },
        { from: "Web app", to: "Ghost", label: "REST" },
        { from: "Workers", to: "Workers", label: "self" },
        { from: "Web app", to: "Database", label: "again" },
      ],
    },
    paths,
  );
  assert.ok(a);
  assert.equal(a.summary, "A web app with workers.");
  assert.deepEqual(
    a.parts.map((p) => [p.name, p.paths]),
    [
      ["Web app", ["apps/web"]],
      ["Workers", ["apps/workers/index.ts"]],
      ["Database", ["packages/db"]],
    ],
  );
  assert.deepEqual(a.links, [{ from: "Web app", to: "Database", label: "SQL" }]);
});

test("architecture: nothing solid (no parts, or none with a real path) is null", () => {
  assert.equal(checkArchitecture(null, paths), null);
  assert.equal(checkArchitecture({ summary: "A library.", parts: [], links: [] }, paths), null);
  assert.equal(checkArchitecture({ summary: "x", parts: [{ name: "A", role: "b", paths: ["nope.ts"] }], links: [] }, paths), null);
});

test("architecture: layers go by the name first, then the role", () => {
  assert.equal(layerOf({ name: "Web app", role: "UI that calls the API" }), 0);
  assert.equal(layerOf({ name: "Workers", role: "Background jobs" }), 1);
  assert.equal(layerOf({ name: "Database", role: "Postgres" }), 2);
  assert.equal(layerOf({ name: "OpenAI", role: "AI tagging" }), 3);
});

test("architecture: a part links to its code on GitHub, folders too", () => {
  assert.equal(partUrl("https://github.com/a/b", "main", "apps/web"), "https://github.com/a/b/blob/main/apps/web");
  assert.equal(partUrl("https://github.com/a/b/", "release/v2", "src/my file.ts"), "https://github.com/a/b/blob/release%2Fv2/src/my%20file.ts");
});

test("architecture: Mermaid has one box per part grouped by layer, labelled links and click links", () => {
  const m = toMermaid(
    {
      summary: "s",
      parts: [
        { name: 'Web "app"', role: "UI", paths: ["apps/web"] },
        { name: "Database", role: "SQL", paths: ["packages/db"] },
      ],
      links: [{ from: 'Web "app"', to: "Database", label: "SQL" }],
    },
    (p) => `https://github.com/a/b/blob/main/${p}`,
  );
  assert.equal(
    m,
    [
      "flowchart LR",
      '  subgraph L1["What people use"]',
      '    p1["Web #quot;app#quot;"]',
      "  end",
      '  subgraph L3["Where data lives"]',
      '    p2["Database"]',
      "  end",
      '  p1 -->|"SQL"| p2',
      '  click p1 "https://github.com/a/b/blob/main/apps/web" _blank',
      '  click p2 "https://github.com/a/b/blob/main/packages/db" _blank',
    ].join("\n"),
  );
});
