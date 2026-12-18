import type { Analysis } from "./detect";
import type { InstallOptions } from "./install";
import { OS_LABEL, OS_SLUG, type OS } from "./os";

// "<app> on Windows" / "<app> on Linux": what differs from the macOS manual and the problems people run into on that
// system, picked from what this repo needs (its runtimes, tools, downloads and commands). Shown on the Windows and Linux
// manuals, so their pages answer "<repo> windows" with more than the same steps in other commands. Every line is here
// because of something in this repo: a repo with nothing system-specific gets nothing (no padding).
export type OsGuide = {
  shell: string; // where the commands go, one sentence
  differs: string[]; // installs done differently than on macOS (commands)
  problems: { title: string; fix: string }[]; // markdown
};

type Data = {
  meta: { fullName: string; htmlUrl?: string; fileCount?: number };
  analysis: Analysis;
  install: InstallOptions;
  files?: Record<string, unknown>;
};

// Lines that install something on the system, as opposed to building or running the project.
const SYSTEM_INSTALL = /^(winget|scoop|choco|sudo (apt|apt-get|snap|dnf|pacman)|snap|brew|curl .*\|\s*(sh|bash)|powershell -c "irm)\b/;

// What a winget package gives you to type, for "not recognized" after installing it.
const WINGET_COMMAND: [RegExp, string][] = [
  [/CoreyButler\.NVMforWindows/, "nvm"],
  [/Python\.Python/, "python"],
  [/GoLang\.Go/, "go"],
  [/Rustlang\.Rustup/, "cargo"],
  [/astral-sh\.uv/, "uv"],
  [/Git\.Git/, "git"],
  [/Kitware\.CMake/, "cmake"],
  [/DenoLand\.Deno/, "deno"],
  [/Microsoft\.DotNet\.SDK/, "dotnet"],
  [/EclipseAdoptium/, "java"],
  [/jdx\.mise/, "mise"],
  [/Docker\.DockerDesktop/, "docker"],
  [/GnuWin32\.Make/, "make"],
];

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : (xs[0] ?? ""));
const code = (s: string) => `\`${s}\``;

export function osGuide(d: Data, os: OS): OsGuide | null {
  if (os === "mac") return null;
  const a = d.analysis;
  const app = d.meta.fullName.split("/")[1];
  const cmds = (o: OS) => (a.steps?.[o] ?? []).flatMap((s) => s.commands).map((c) => c.trim());
  const here = cmds(os);
  const runtimes = new Set(a.runtimes.map((r) => r.name));
  const tools = new Set([...a.tools.map(String), ...a.services.map((s) => s.name)]);
  const docker = tools.has("Docker") || here.some((c) => /^docker( compose|-compose)?\b/.test(c));
  const python = runtimes.has("Python") && !a.packageManagers.some((p) => p.name === "uv");
  const node = runtimes.has("Node.js");
  const compiles = runtimes.has("Rust") || runtimes.has("C/C++ compiler");
  const assets = d.install.release?.assets.filter((x) => x.os === os) ?? [];
  const venv = here.some((c) => /\bvenv\b/.test(c));
  const notes = (a.osNotes?.[os] ?? []).join("\n");
  const scripts = [...cmds("mac"), ...cmds("linux"), ...here].some((c) => /\.sh\b/.test(c)) || Object.keys(d.files ?? {}).some((f) => /\.sh$/.test(f));

  const mac = new Set(cmds("mac"));
  const differs = [...new Set(here.filter((c) => SYSTEM_INSTALL.test(c) && !mac.has(c)).map((c) => c.replace(/\s+#.*$/, "")))].slice(0, 6);

  const problems: OsGuide["problems"] = [];
  const add = (when: unknown, title: string, fix: string) => when && problems.push({ title, fix });
  const steps = here.length > 0;

  if (os === "windows") {
    add(
      steps,
      "“Running scripts is disabled on this system”",
      `PowerShell blocks scripts until you allow them. Run the setup with ${code("powershell -ExecutionPolicy Bypass -File .\\setup.ps1")}, or allow your own scripts once with ${code("Set-ExecutionPolicy -Scope CurrentUser RemoteSigned")}.${node ? " The same error stops `npm` and `npx`, which are PowerShell scripts on Windows; the second command fixes both." : ""}`,
    );
    const installed = [...new Set(here.filter((c) => /^winget install\b/.test(c)).flatMap((c) => WINGET_COMMAND.filter(([re]) => re.test(c)).map(([, name]) => name)))];
    add(
      installed.length,
      `${code(installed[0] ?? "")} “is not recognized” right after installing it`,
      `winget adds ${list(installed.map(code))} to your PATH, but only new windows see it. Close PowerShell, open a new one, and carry on from the same step.`,
    );
    add(
      node && here.some((c) => /NVMforWindows/.test(c)),
      "`nvm use` fails with “Access is denied”",
      "nvm for Windows switches Node versions with a link that needs administrator rights. Run that one command in PowerShell opened with “Run as administrator”, or turn on Developer Mode in Settings. If Node is already installed from nodejs.org, uninstall it first: nvm can’t switch over it.",
    );
    add(
      python,
      "Typing `python` opens the Microsoft Store",
      `Windows ships a shortcut named python that only opens the Store. Turn it off in Settings › Apps › Advanced app settings › App execution aliases (python.exe and python3.exe), then open a new PowerShell. ${code("py")} also works: it starts the Python you installed.${venv ? ` To turn on the project’s environment later, use ${code(".venv\\Scripts\\Activate.ps1")} (not \`source .venv/bin/activate\`).` : ""}`,
    );
    add(
      compiles,
      "“linker `link.exe` not found” or “cl.exe not found”",
      `${runtimes.has("Rust") ? "Rust" : "Building this"} on Windows needs Microsoft’s C++ build tools. Install them with ${code("winget install Microsoft.VisualStudio.2022.BuildTools")}, choose “Desktop development with C++” in the installer that opens, then open a new PowerShell.`,
    );
    add(
      docker,
      "Docker Desktop asks for WSL 2, or `docker` can’t connect",
      `Docker Desktop runs on WSL 2. Run ${code("wsl --install")} in PowerShell as administrator, restart, then start Docker Desktop and wait until it says it’s running before the docker steps. “error during connect” means Docker Desktop isn’t running yet.`,
    );
    add(
      docker && scripts,
      "Scripts fail inside the container with “\\r: command not found”",
      `Git for Windows changes line endings when it checks files out, and Linux can’t run the changed .sh files. Clone with ${code(`git clone --config core.autocrlf=input ${d.meta.htmlUrl ?? `https://github.com/${d.meta.fullName}`}`)} so they stay as they are.`,
    );
    add(
      (d.meta.fileCount ?? 0) > 5000,
      "git clone fails with “Filename too long”",
      `${app} has ${(d.meta.fileCount ?? 0).toLocaleString("en-US")} files, and some paths are longer than Windows allows by default. Run ${code("git config --global core.longpaths true")}, delete the half-cloned folder and clone again.`,
    );
    add(
      /\bWSL/.test(notes) || runtimes.has("Ruby"),
      "When to use WSL instead",
      `If the steps keep failing on Windows tools, WSL runs a real Linux inside Windows: run ${code("wsl --install")}, restart, open Ubuntu and follow the [Linux manual](/${d.meta.fullName}/${OS_SLUG.linux}). Keep the project in your Linux home folder (\`~\`), not under \`/mnt/c\`: files there are much slower to read.`,
    );
  } else {
    add(
      here.some((c) => /\bsudo (apt|apt-get) /.test(c)) || differs.some((c) => /\bapt\b/.test(c)),
      "Not on Ubuntu or Debian?",
      "The `apt` lines are for Ubuntu, Debian, Mint and Pop!_OS. On Fedora use `sudo dnf install`, on Arch `sudo pacman -S`; the package names are often the same, and the distro’s package search finds the rest.",
    );
    add(
      python,
      "pip fails with “externally-managed-environment”",
      `Newer Ubuntu and Debian don’t let pip install into the system Python. Make the project’s own environment first: ${code("python3 -m venv .venv && . .venv/bin/activate")}, then install. If that says “ensurepip is not available”, run ${code("sudo apt install python3-venv")}.`,
    );
    add(
      node && here.some((c) => /\bnvm\b/.test(c)),
      "`nvm: command not found` after installing nvm",
      `The nvm installer adds itself to your shell’s startup file, which only new terminals read. Open a new terminal, or run ${code("source ~/.bashrc")} (${code("~/.zshrc")} on zsh). Don’t use \`sudo\` with npm: with nvm, Node lives in your home folder.`,
    );
    add(
      docker,
      "“permission denied” on /var/run/docker.sock",
      `Docker on Linux only lets root and the docker group use it. Run ${code("sudo usermod -aG docker $USER")}, then log out and back in. Docker Engine is enough on Linux; Docker Desktop isn’t needed.`,
    );
    add(
      compiles,
      "“linker `cc` not found” while building",
      `The build needs a C compiler: ${code("sudo apt install build-essential")}. If it then asks for OpenSSL, add ${code("sudo apt install pkg-config libssl-dev")}.`,
    );
    const appImage = assets.find((x) => x.kind === "AppImage");
    add(
      appImage,
      "The AppImage doesn’t open",
      `Make it runnable with ${code(`chmod +x ${appImage?.name ?? ""}`)}. If it still says “dlopen(): error loading libfuse.so.2”, Ubuntu 22.04 and later need ${code("sudo apt install libfuse2")} (${code("libfuse2t64")} on 24.04).`,
    );
  }

  const shell =
    os === "windows"
      ? "The commands are for PowerShell (Windows Terminal opens it by default), not the old Command Prompt."
      : "The commands are for a bash terminal. Lines with `sudo` ask for your password.";
  if (!differs.length && !problems.length) return null;
  return { shell, differs, problems };
}

export const osGuideTitle = (fullName: string, os: OS) => `${fullName.split("/")[1]} on ${OS_LABEL[os]}`;
