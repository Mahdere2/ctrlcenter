// That each commit of a series builds on its own, before it's pushed (#1114):
// the nightly, a release of fixes and a bisect can land on any of them.
//
//   node scripts/check-commits.mjs [<base>]      (origin/develop by default)
//
// In a worktree of its own, from the first commit after <base> to HEAD:
// type-checks each that changes code, and builds the last and each that adds,
// deletes or renames a file, or changes the packages, Next's config or a
// stylesheet. One line a commit, stopping at the first that fails, with the
// lines that say why. The worktree goes at the end. Commits only: what isn't
// committed isn't looked at.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { whyFailed } from "./wait-ci.mjs";

const CODE = /\.(ts|tsx|mts|js|mjs|jsx|json|css)$/;
const NOT_THE_APP = /^(docs|site|\.claude|\.github)\//;

// What a commit asks for, from its files as `git show --name-status` gives
// them: [status, path] pairs, a rename with both its paths.
export function checksFor(files, last = false) {
  const app = files.filter(([, ...paths]) => paths.some((p) => !NOT_THE_APP.test(p)));
  const code = app.filter(([, ...paths]) => paths.some((p) => CODE.test(p)));
  const moved = app.some(([status, ...paths]) => /^[ADRC]/.test(status) && !paths.every((p) => p.endsWith(".md")));
  const config = app.some(([, p]) => /^package(-lock)?\.json$|^next\.config\.|^postcss\.config\.|\.css$/.test(p));
  return {
    install: files.some(([, p]) => p === "package-lock.json"),
    types: code.length > 0,
    build: last || moved || config,
  };
}

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
const filesOf = (sha) =>
  git("show", "--format=", "--name-status", "-M", "-m", "--first-parent", sha)
    .split("\n")
    .filter(Boolean)
    .map((l) => l.split("\t"));

function main([base = "origin/develop"]) {
  const commits = git("rev-list", "--reverse", "--first-parent", `${base}..HEAD`).split("\n").filter(Boolean);
  if (!commits.length) {
    console.log(`ok    nothing after ${base}`);
    return 0;
  }
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "check-commits-")), "tree");
  const run = (cmd, ...args) => {
    const started = Date.now();
    const r = spawnSync(cmd, args, { cwd: dir, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
    return { failed: r.status !== 0, out: `${r.stdout ?? ""}\n${r.stderr ?? ""}`, took: `${Math.round((Date.now() - started) / 1000)}s` };
  };
  const drop = () => {
    spawnSync("git", ["worktree", "remove", "--force", dir]);
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
  };
  process.on("SIGINT", () => {
    drop();
    process.exit(130);
  });
  try {
    git("worktree", "add", "--detach", "-q", dir, commits[0]);
    let installed = false;
    for (const [i, sha] of commits.entries()) {
      git("-C", dir, "checkout", "-q", "--detach", sha);
      const todo = checksFor(filesOf(sha), i === commits.length - 1);
      const name = `${sha.slice(0, 8)} ${git("log", "-1", "--format=%s", sha).slice(0, 60)}`;
      const steps = [];
      // The hooks of this clone are its own: none run for a worktree's install.
      if ((todo.types || todo.build) && (!installed || todo.install)) steps.push(["install", "npm", "ci", "--ignore-scripts", "--no-audit", "--no-fund"]);
      if (todo.types) steps.push(["types", "npx", "tsc", "--noEmit", "--incremental", "--tsBuildInfoFile", path.join(path.dirname(dir), "types.tsbuildinfo")]);
      if (todo.build) steps.push(["build", "npm", "run", "build"]);
      const done = [];
      for (const [step, ...cmd] of steps) {
        const r = run(...cmd);
        if (r.failed) {
          console.log(`FAIL  ${name}: ${step}`);
          for (const l of whyFailed(r.out)) console.log(`      ${l}`);
          return 1;
        }
        if (step === "install") installed = true;
        done.push(`${step} ${r.took}`);
      }
      console.log(`ok    ${name}: ${done.join(", ") || "nothing to check"}`);
    }
    return 0;
  } finally {
    drop();
  }
}

if (import.meta.filename === process.argv[1]) process.exit(main(process.argv.slice(2)));
