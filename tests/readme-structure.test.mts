import assert from "node:assert/strict";
import { test } from "node:test";

// A README's setup section with a subsection per system and collapsed extras (Osmantic/ODS, trimmed). The manual used
// to merge every code block into one step for every system: the Windows PowerShell block on macOS, the curl line on
// Windows with a "use Git Bash" note, and the uninstall command as a setup step. It also called ODS "Linux only",
// because its description names "Linux, Apple Silicon macOS, and Windows" with words between the names.
const ODS_README = `# ODS

**Run a private AI server on Linux, Apple Silicon macOS, or Windows through WSL2.**

ODS sets up a local AI stack with one command.

## Get started

| Platform | Status | Notes |
|---|---|---|
| Windows | Supported | Docker Desktop + WSL2 |
| macOS | Supported | Apple Silicon only |
| Linux + NVIDIA | Supported | CUDA |
| Linux + Intel Arc | Experimental | SYCL |

### Linux or macOS

\`\`\`bash
curl -fsSL https://install.osmantic.com/ods.sh | bash
\`\`\`

### Windows

Open a normal PowerShell window and paste this block.

\`\`\`powershell
& {
    $odsEntry = Join-Path $odsSrc 'ODS-main\\install.ps1'
    & $odsEntry
}
\`\`\`

Do not run the \`curl ... | bash\` command from PowerShell.

### Other install paths

<details>
<summary><b>Manual install (Linux)</b></summary>

\`\`\`bash
git clone https://github.com/Osmantic/ODS.git
cd ODS/ods
./install.sh
\`\`\`

</details>

<details>
<summary><b>Port conflicts</b></summary>

\`\`\`bash
WEBUI_PORT=9090 ./install.sh --with-webui
\`\`\`

</details>

<details>
<summary><b>Uninstall</b></summary>

\`\`\`bash
cd ~/ods
./ods-uninstall.sh --force
\`\`\`

For a legacy native Windows installation only:

\`\`\`powershell
.\\ods.ps1 uninstall --force
\`\`\`

</details>

## License

Apache-2.0.
`;

test("README blocks keep their title, the systems it names, and whether they're asides", async () => {
  const { extractReadmeSection } = await import("../lib/readme.ts");
  const s = extractReadmeSection(ODS_README)!;
  assert.equal(s.heading, "Get started");
  const view = s.blocks.map((b) => [b.title, b.os, b.aside, b.commands[0]]);
  assert.deepEqual(view, [
    ["Linux or macOS", ["mac", "linux"], null, "curl -fsSL https://install.osmantic.com/ods.sh | bash"],
    ["Windows", ["windows"], null, "& {"],
    ["Manual install (Linux)", ["linux"], "option", "git clone https://github.com/Osmantic/ODS.git"],
    ["Port conflicts", null, "option", "WEBUI_PORT=9090 ./install.sh --with-webui"],
    ["Uninstall", null, "undo", "cd ~/ods"],
    ["Uninstall", ["windows"], "undo", ".\\ods.ps1 uninstall --force"], // a PowerShell block is for Windows
  ]);
  // Everything is still there, in order, for whatever reads the whole section.
  assert.equal(s.commands.length, s.blocks.reduce((n, b) => n + b.commands.length, 0));
});

test("each system gets its own README commands; options and uninstall are labelled steps, never setup", async () => {
  const { analyze } = await import("../lib/detect.ts");
  const { buildScript } = await import("../lib/script.ts");
  const files = { "README.md": ODS_README };
  const a = analyze({ owner: "Osmantic", repo: "ODS" }, files, new Set(Object.keys(files)), Object.keys(files), null, null);
  const step = (os: "mac" | "windows" | "linux", start: string) => a.steps[os].find((s) => s.title.startsWith(start));

  const mac = step("mac", "Follow the README")!;
  assert.deepEqual(mac.commands, ["curl -fsSL https://install.osmantic.com/ods.sh | bash"]);
  const win = step("windows", "Follow the README")!;
  assert.ok(win.commands.includes("& {") && !win.commands.some((c) => c.startsWith("curl")));
  assert.ok(!/Git Bash/.test(win.note ?? "")); // the README says PowerShell, so we don't say otherwise
  assert.ok(!a.osNotes.windows.some((n) => /Git Bash/.test(n)));

  // The Linux-only alternative is offered on Linux, labelled; the port fix everywhere, labelled.
  assert.ok(step("linux", "Optional: Manual install (Linux)")?.commands.includes("./install.sh"));
  assert.equal(step("mac", "Optional: Manual install"), undefined);
  assert.ok(step("mac", "Optional: Port conflicts"));

  // Uninstall is only ever "to undo it later", and the Windows-only one only on Windows.
  for (const os of ["mac", "windows", "linux"] as const) {
    const setup = a.steps[os].filter((s) => !s.title.startsWith("To undo it later"));
    assert.ok(!setup.some((s) => s.commands.some((c) => /uninstall/.test(c))), os);
  }
  assert.ok(step("windows", "To undo it later")!.commands.includes(".\\ods.ps1 uninstall --force"));
  assert.ok(!step("mac", "To undo it later")!.commands.some((c) => c.includes("ods.ps1")));

  // The setup scripts run the install only: no PowerShell in the bash script, no options or uninstall run.
  const sh = buildScript(a.steps.mac, "mac", "Osmantic/ODS", "https://gitmanual.com").text;
  const runs = sh.split("\n").filter((l) => !/^\s*#/.test(l));
  assert.ok(runs.some((l) => l.includes("install.osmantic.com/ods.sh")));
  assert.ok(!runs.some((l) => /ods\.ps1|\$odsEntry|uninstall|WEBUI_PORT/.test(l)));
});

test("a README without per-system sections or asides reads exactly as before", async () => {
  const { analyze } = await import("../lib/detect.ts");
  const readme = "# T\n\n## Quick start\n\n```bash\nnpm install -g t\nt init\n```\n";
  const files = { "README.md": readme };
  const a = analyze({ owner: "a", repo: "t" }, files, new Set(["README.md"]), ["README.md"], null, null);
  for (const os of ["mac", "windows", "linux"] as const)
    assert.deepEqual(a.steps[os].find((s) => s.title.startsWith("Follow the README"))?.commands, ["npm install -g t", "t init"]);
});

test("a README whose only commands are for one system still shows them on the others, saying so", async () => {
  const { analyze } = await import("../lib/detect.ts");
  const readme = "# T\n\n## Installation\n\n### Linux\n\n```bash\nmake && sudo make install\n```\n";
  const files = { "README.md": readme };
  const a = analyze({ owner: "a", repo: "t" }, files, new Set(["README.md"]), ["README.md"], null, null);
  const mac = a.steps.mac.find((s) => s.title.startsWith("Follow the README"))!;
  assert.deepEqual(mac.commands, ["make && sudo make install"]);
  assert.match(mac.note ?? "", /The README gives these for: Linux/);
});

test("not single-system when the README names or supports several systems", async () => {
  const { platformOnly, readmeSupports } = await import("../lib/platform.ts");
  const base = { paths: [] as string[], files: {} as Record<string, string>, release: null, language: "Python" };
  const ods = platformOnly({
    ...base,
    description: "Local AI on your own hardware: models, chat, agents, and workflows for Linux, Apple Silicon macOS, and Windows",
    readme: ODS_README,
  });
  assert.equal(ods, null);
  assert.deepEqual(readmeSupports(ODS_README).sort(), ["linux", "mac", "windows"]);
  // Only "for Linux" said, but the README has a section of commands for another system.
  const said = { ...base, description: "A local AI server for Linux", readme: "# X" };
  assert.equal(platformOnly(said)?.os, "linux");
  assert.equal(platformOnly({ ...said, readme: "# X\n\n## Windows\n\n```powershell\nirm x | iex\n```\n" }), null);
  // tw93/Mole: its releases are Mac downloads, but it says "native Mac and Windows apps" and has Windows and Linux CLIs.
  const rel = { tag: "v1", assets: [{ os: "mac" }] } as never;
  assert.equal(platformOnly({ ...base, description: "Open-source Mac and PC cleaner. Fast CLI, plus native Mac and Windows apps.", readme: "# Mole", release: rel }), null);
  assert.equal(platformOnly({ ...base, description: "A menu bar app. Windows and Linux are unsupported.", readme: "# X", release: rel })?.os, "mac");
  // openai/tart, quickemu: systems listed as the virtual machines it makes, not where it runs.
  assert.equal(platformOnly({ ...base, description: "macOS and Linux VMs on Apple Silicon to use in CI", readme: "# Tart", release: rel })?.os, "mac");
  assert.equal(platformOnly({ ...base, description: "Quickly create and run optimised Windows, macOS and Linux virtual machines", readme: "# Quickemu", release: rel })?.os, "mac");
  // Not support: a row that says no, or a heading about a system with nothing to run under it.
  assert.equal(platformOnly({ ...said, readme: "# X\n\n| System | Status |\n|---|---|\n| Windows | Not supported |\n\n## macOS\n\nComing later.\n" })?.os, "linux");
});
