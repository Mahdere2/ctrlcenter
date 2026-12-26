// What outside contributors hold, checked rather than remembered (#1078).
//
//   node scripts/claims.mjs 751 881 916
//       before an issue is taken (assigned to boostctrl, put in a milestone,
//       handed to an agent): which of these issues someone outside the
//       project holds, by being assigned to it or by an open pull request
//       of theirs that closes it. GitHub assigns only someone who opened the
//       issue or has commented on it, so a pull request alone often holds
//       one with nobody assigned. Exits 1 when any is held.
//   node scripts/claims.mjs --pulls [<ref>] [<base>]
//       before a push: the open outside pull requests that <ref> (HEAD by
//       default) would make conflict, where <base> (develop as it is on
//       GitHub, by default) doesn't. Exits 1 when any would.
//   node scripts/claims.mjs --waiting [reply|review]
//       what outside contributors wait on us for, longest first: an answer
//       to what they wrote or pushed last, whatever its age, word that
//       their pull request conflicts, and the thorough review of its
//       latest commit. Past 4 hours is LATE. A comment that needs no
//       answer (a thank-you) gets a thumbs up from us, which counts as
//       one. Exits 1 when anything waits.
//
// CLAUDE.md (Outside contributors) says what follows from each: a held
// issue is theirs, a pull request a push makes conflict is brought up to
// date, or its author asked to, and nobody waits past 4 hours.
import { execFileSync } from "node:child_process";

export const REPO = "repos/boostctrl/ctrlcenter";
const OURS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const KEYWORD = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):?\s+#(\d+)/gi;

// The issues a pull request's title and description close, as GitHub
// reads its keywords: each names one.
export function closingRefs(text) {
  return [...new Set([...(text ?? "").matchAll(KEYWORD)].map((m) => Number(m[1])))];
}

// Who holds `issue`: its assignees other than us, and the authors of the
// open outside pull requests that close it.
export function holders(issue, pulls) {
  const out = (issue.assignees ?? []).filter((a) => a !== "boostctrl").map((a) => ({ who: a, by: "assigned" }));
  for (const p of pulls) if (p.closes.includes(issue.number)) out.push({ who: p.author, by: `#${p.number}` });
  return out;
}

// The hours a contributor may wait on us, for an answer or a review.
const TARGET = 4;
const HOUR = 3_600_000;

// What we wrote that answers nobody: a run's report, posted where the work
// is tracked, and a try-out's. A question above one is still a question.
const REPORT = /^\s*(\*\*Tried\*\*|#*\s*\**(Daily run|Daily review|Review run|Security pass)\b)/i;
export const answers = (s) => s.ours && !REPORT.test(s.body);

// What a pull request waits on us for, and since when. `said` is everything
// people wrote on it, `{ who, ours, at, body, commit, review }`: a comment,
// or a review with the commit it's on. An answer of ours that names the head
// commit is what says a push has been looked at (the triage skill), but it
// doesn't answer what they write after it: #1288 waited six hours that way.
export function pullWaits(pull, said) {
  const ours = said.filter(answers).sort((a, b) => a.at - b.at);
  const last = ours.at(-1)?.at ?? -Infinity;
  const seen = ours.some((s) => s.commit === pull.head || s.body.includes(pull.head.slice(0, 7)));
  const out = [];
  const unanswered = said.filter((s) => !s.ours && s.at > last && !s.seen).map((s) => s.at);
  if (ours.length === 0) unanswered.push(pull.opened);
  // A push after our last word. One before it is seen where we named it.
  if (!seen && pull.pushed > last) unanswered.push(pull.pushed);
  if (unanswered.length) out.push({ kind: "reply", since: Math.min(...unanswered), why: ours.length ? "wrote or pushed since our last word" : "has had no first look" });
  // Told once for each commit: a later push may well have cleared it.
  if (pull.conflicts && !ours.some((s) => s.at > pull.pushed && /conflict/i.test(s.body)))
    out.push({ kind: "reply", since: null, why: "conflicts with develop, and hasn't been told" });
  if (!pull.labels.includes("claim limit") && !ours.some((s) => s.review && s.commit === pull.head))
    out.push({ kind: "review", since: Math.max(pull.pushed, pull.opened), why: "no thorough review of its latest commit" });
  return out;
}

// The comments nobody of ours has answered since, on an issue, or on a pull
// request that isn't an open one from outside (above): its last words, when they're from outside, and since when. An order to the Assign
// workflow, which answers it itself, isn't one, unless it asks something.
const ORDER = /^\s*\/(un)?assign\b[^?]*$/;
export function issueWait(comments) {
  const last = comments.findLastIndex(answers);
  const open = comments.slice(last + 1).filter((c) => !c.ours && !c.seen && !ORDER.test(c.body));
  return open.length ? { who: open.at(-1).who, since: open[0].at } : null;
}

export const gh = (path) => JSON.parse(execFileSync("gh", ["api", path], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
const git = (...args) => execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

// The open pull requests from outside the project, page by page.
export function outsidePulls() {
  const out = [];
  for (let page = 1; ; page++) {
    const batch = gh(`${REPO}/pulls?state=open&per_page=100&page=${page}`);
    for (const p of batch)
      if (p.user?.type !== "Bot" && !OURS.has(p.author_association))
        out.push({
          number: p.number,
          title: p.title,
          author: p.user.login,
          head: p.head.sha,
          opened: Date.parse(p.created_at),
          labels: p.labels.map((l) => l.name),
          closes: closingRefs(`${p.title}\n${p.body ?? ""}`),
        });
    if (batch.length < 100) return out;
  }
}

// The files `a` and `b` conflict in when merged, or [] when they merge.
// Every file is merged as GitHub merges it, three ways: a union driver a
// clone may set for CHANGELOG.md, to land its own work, would hide the
// conflicts GitHub reports.
function conflicts(a, b) {
  try {
    git("-c", "merge.union.driver=git merge-file %A %O %B", "merge-tree", "--write-tree", "--name-only", a, b);
    return [];
  } catch (e) {
    const lines = String(e.stdout ?? "").split("\n");
    const end = lines.indexOf("", 1);
    return lines.slice(1, end < 0 ? undefined : end).filter(Boolean);
  }
}

function issuesHeld(numbers) {
  const pulls = outsidePulls();
  let held = 0;
  for (const n of numbers) {
    const issue = gh(`${REPO}/issues/${n}`);
    const who = holders({ number: n, assignees: issue.assignees.map((a) => a.login) }, pulls);
    if (who.length === 0) console.log(`free  #${n} ${issue.title}`);
    else {
      held = 1;
      console.log(`HELD  #${n} ${issue.title}: ${who.map((h) => `${h.who} (${h.by})`).join(", ")}`);
    }
  }
  return held;
}

function pullsConflicting(ref, base) {
  git("fetch", "-q", "origin", "develop");
  let bad = 0;
  for (const p of outsidePulls()) {
    git("fetch", "-q", "origin", `pull/${p.number}/head`);
    const before = new Set(conflicts(base, p.head));
    const now = conflicts(ref, p.head);
    const added = now.filter((f) => !before.has(f));
    if (added.length === 0) continue;
    bad = 1;
    const only = added.every((f) => f === "CHANGELOG.md") ? " (the changelog alone)" : "";
    console.log(`CONFLICT  #${p.number} (${p.author}) would conflict in ${added.join(", ")}${only}`);
  }
  if (!bad) console.log(`ok    no open outside pull request conflicts with ${ref} that doesn't with ${base}`);
  return bad;
}

// Whether we gave a comment a thumbs up: read, and no answer needed.
const thumbed = (c, kind) =>
  (c.reactions?.["+1"] ?? 0) > 0 && gh(`${REPO}/${kind}/comments/${c.id}/reactions?content=%2B1&per_page=100`).some((r) => r.user?.login === "boostctrl");

const person = (c) => c.user?.type !== "Bot";
function said(c, kind) {
  const ours = OURS.has(c.author_association);
  return { who: c.user?.login, ours, at: Date.parse(c.created_at), body: c.body ?? "", seen: !ours && thumbed(c, kind) };
}

export function saidOn(n) {
  return [
    ...gh(`${REPO}/issues/${n}/comments?per_page=100`).filter(person).map((c) => said(c, "issues")),
    ...gh(`${REPO}/pulls/${n}/comments?per_page=100`).filter(person).map((c) => said(c, "pulls")),
    ...gh(`${REPO}/pulls/${n}/reviews?per_page=100`)
      .filter((r) => person(r) && (r.body || r.state !== "COMMENTED"))
      .map((r) => ({ who: r.user?.login, ours: OURS.has(r.author_association), at: Date.parse(r.submitted_at), body: r.body ?? "", commit: r.commit_id, review: true, state: r.state })),
  ];
}

// When a commit was pushed: when GitHub first made a run for it, since a
// commit's own date is when it was made, which can be days before.
export function pushedAt(sha) {
  const runs = gh(`${REPO}/actions/runs?head_sha=${sha}&per_page=100`).workflow_runs.map((r) => Date.parse(r.created_at));
  return runs.length ? Math.min(...runs) : Date.parse(gh(`${REPO}/commits/${sha}`).commit.committer.date);
}

// The last two weeks' comments, by the issue or pull request they're on,
// those in a pull request's review threads included, oldest first.
function lastComments(now) {
  const since = new Date(now - 14 * 24 * HOUR).toISOString().slice(0, 19) + "Z";
  const by = new Map();
  for (const kind of ["issues", "pulls"])
    for (let page = 1; ; page++) {
      const batch = gh(`${REPO}/${kind}/comments?since=${since}&sort=created&direction=asc&per_page=100&page=${page}`);
      for (const c of batch.filter(person)) {
        const n = Number((c.issue_url ?? c.pull_request_url).split("/").at(-1));
        by.set(n, [...(by.get(n) ?? []), said(c, kind)]);
      }
      if (batch.length < 100) break;
    }
  for (const list of by.values()) list.sort((a, b) => a.at - b.at);
  return by;
}

function waitingOnUs(only, now = Date.now()) {
  const rows = [];
  const pulls = outsidePulls();
  for (const p of pulls) {
    const head = gh(`${REPO}/pulls/${p.number}`);
    const pushed = pushedAt(p.head);
    for (const w of pullWaits({ ...p, pushed, conflicts: head.mergeable_state === "dirty" }, saidOn(p.number)))
      rows.push({ ...w, what: `#${p.number} (${p.author}, at ${p.head.slice(0, 7)})${p.labels.length ? ` [${p.labels.join(", ")}]` : ""} ${w.why}` });
  }
  for (const [n, comments] of lastComments(now)) {
    if (pulls.some((p) => p.number === n)) continue;
    const w = issueWait(comments);
    // Closing it since is our answer, the pull request's or the reply's.
    if (w && (Date.parse(gh(`${REPO}/issues/${n}`).closed_at ?? "") || 0) < w.since) rows.push({ kind: "reply", since: w.since, what: `#${n} (${w.who}) wrote there since our last word` });
  }
  const shown = rows.filter((r) => !only || r.kind === only).sort((a, b) => (a.since ?? Infinity) - (b.since ?? Infinity));
  for (const r of shown) {
    const hours = r.since === null ? null : (now - r.since) / HOUR;
    console.log(`${hours > TARGET ? "LATE" : "WAIT"}  ${r.kind.padEnd(6)}  ${hours === null ? "" : `${hours.toFixed(1)}h  `}${r.what}`);
  }
  if (!shown.length) console.log(`ok    nobody outside waits on us for ${only === "review" ? "a review" : only === "reply" ? "an answer" : "anything"}`);
  return shown.length ? 1 : 0;
}

function main(args) {
  if (args[0] === "--waiting") {
    if (args[1] === undefined || args[1] === "reply" || args[1] === "review") return waitingOnUs(args[1]);
    console.error("Usage: claims.mjs --waiting [reply|review]");
    return 2;
  }
  if (args[0] === "--pulls") return pullsConflicting(args[1] ?? "HEAD", args[2] ?? "origin/develop");
  const numbers = args.map((a) => Number(String(a).replace(/^#/, ""))).filter((n) => Number.isInteger(n) && n > 0);
  if (numbers.length === 0) {
    console.error("Usage: claims.mjs <issue>… | --pulls [<ref>] | --waiting [reply|review]");
    return 2;
  }
  return issuesHeld(numbers);
}

if (import.meta.filename === process.argv[1]) process.exit(main(process.argv.slice(2)));
