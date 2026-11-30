#!/usr/bin/env node
/**
 * Send a new DineFlow version to Vercel *staged* — built and ready, but not live — so it waits in Master control → Updates
 * until the owner presses "Back up and update" (2026-11-30; lib/release, docs/sections/admin-and-membership.md).
 *
 *   node scripts/release.mjs            checks, then `vercel deploy --prod --skip-domain` (CLAUDE.md rule 4: only a clean,
 *                                       pushed commit; run it from a clean `git worktree` of that commit)
 *   node scripts/release.mjs --dry-run  every check, and the command it would run — sends nothing
 *   node scripts/release.mjs --setup    once: connects Master control → Updates to Vercel. Asks for a Vercel token (typing
 *                                       hidden), checks it, and stores VERCEL_TOKEN, VERCEL_PROJECT_ID and VERCEL_TEAM_ID as
 *                                       Production environment variables on Vercel. The ids come from .vercel/repo.json.
 *                                       The token is never printed, logged or written to a file.
 */
import { spawnSync, spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
const say = (s = "") => console.log(s);
const fail = (s) => { console.error(`\n✗ ${s}\n`); process.exit(1); };
const run = (cmd, a, opts = {}) => spawnSync(cmd, a, { cwd: ROOT, encoding: "utf8", shell: process.platform === "win32", ...opts });

function link() {
  const f = join(ROOT, ".vercel", "repo.json");
  if (!existsSync(f)) fail("This folder is not linked to Vercel (.vercel/repo.json is missing) — run `vercel link --repo` once.");
  const p = JSON.parse(readFileSync(f, "utf8")).projects?.find((x) => x.directory === "apps/web") ?? JSON.parse(readFileSync(f, "utf8")).projects?.[0];
  if (!p?.id) fail(".vercel/repo.json names no project.");
  return { project: p.id, team: p.orgId?.startsWith("team_") ? p.orgId : null, name: p.name };
}

async function hidden(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const write = rl._writeToOutput.bind(rl);
  rl._writeToOutput = (s) => { if (s.includes(question)) write(s); else write(""); };   // echo nothing of what is typed
  const answer = await new Promise((r) => rl.question(question, r));
  rl.close(); say();
  return answer.trim();
}

async function setup() {
  const { project, team, name } = link();
  say(`Connecting Master control → Updates to the Vercel project "${name}".`);
  say("Make a token first: Vercel → Account Settings → Tokens → Create (scope: the DineFlow team).");
  const token = await hidden("Paste the token (it will not show): ");
  if (!/^[A-Za-z0-9_-]{20,}$/.test(token)) fail("That does not look like a Vercel token.");
  const q = team ? `?teamId=${team}` : "";
  const r = await fetch(`https://api.vercel.com/v9/projects/${project}${q}`, { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) fail(`Vercel refused that token for this project (${r.status}). Check its scope is the DineFlow team.`);
  const put = (key, value) => {
    run("vercel", ["env", "rm", key, "production", "--yes"], { stdio: "ignore" });   // replace, never add twice
    const p = run("vercel", ["env", "add", key, "production"], { input: value + "\n", stdio: ["pipe", "ignore", "pipe"] });
    if (p.status !== 0) fail(`Could not store ${key} on Vercel: ${(p.stderr || "").split("\n").filter(Boolean).slice(-1)[0] ?? "vercel env add failed"}`);
    say(`  ✓ ${key}`);
  };
  put("VERCEL_TOKEN", token);
  put("VERCEL_PROJECT_ID", project);
  if (team) put("VERCEL_TEAM_ID", team);
  say("\nConnected. The next version you send (node scripts/release.mjs) carries these, and Master control → Updates turns on.");
}

function checks() {
  const v = run("vercel", ["--version"]);
  if (v.status !== 0) fail("The Vercel CLI is not installed (npm i -g vercel@latest).");
  const dirty = run("git", ["status", "--porcelain"]).stdout.trim();
  if (dirty) fail(`The folder has changes that are not committed — a release is only ever a commit (CLAUDE.md rule 4):\n${dirty.split("\n").slice(0, 12).join("\n")}`);
  const head = run("git", ["rev-parse", "--short", "HEAD"]).stdout.trim();
  const pushed = run("git", ["branch", "-r", "--contains", "HEAD"]).stdout.trim();
  if (!pushed) fail(`Commit ${head} is not pushed — push it first, so the live version is always one that is in Git (CLAUDE.md rule 4).`);
  const msg = run("git", ["log", "-1", "--format=%s"]).stdout.trim();
  link();
  return { head, msg };
}

async function release(dry) {
  const { head, msg } = checks();
  const cmd = ["deploy", "--prod", "--skip-domain", "--yes"];
  say(`Version ${head} — ${msg}`);
  say(`Will run: vercel ${cmd.join(" ")}   (built and staged; NOT live until Update now)`);
  if (dry) { say("\nDry run — nothing sent."); return; }
  const p = spawn("vercel", cmd, { cwd: ROOT, shell: process.platform === "win32", stdio: ["inherit", "pipe", "inherit"] });
  let out = ""; p.stdout.on("data", (d) => { out += d; process.stdout.write(d); });
  const code = await new Promise((r) => p.on("close", r));
  if (code !== 0) fail("The deploy failed — nothing changed on the live site.");
  const url = (out.match(/https:\/\/[^\s]+\.vercel\.app/g) ?? []).pop();
  say(`\n✓ Staged${url ? `: ${url}` : ""}. Open Master control → Updates and press "Back up and update" when you are ready.`);
}

if (args.has("--setup")) await setup();
else await release(args.has("--dry-run"));
