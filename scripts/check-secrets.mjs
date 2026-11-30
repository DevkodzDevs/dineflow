#!/usr/bin/env node
/**
 * Secret check (2026-11-30, CLAUDE.md working rule 5). Finds keys, passwords and private keys in files before they are
 * committed — and, with --history, in every commit ever made. Matches are printed MASKED: the point is never to show a
 * secret again, only where it is.
 *
 *   node scripts/check-secrets.mjs            the files staged for commit (the pre-commit hook runs this)
 *   node scripts/check-secrets.mjs --all      every tracked file as it is now
 *   node scripts/check-secrets.mjs --history  every commit on every branch (slow; a one-off audit)
 *
 * Exits 1 when it finds something. A deliberate example (a test fixture, a docs sample) is let through by putting
 * `secret-check: allow` on the same line.
 *
 * Supabase's anon key is public by design (it ships in every page) — a JWT whose role is "anon" is not reported; one
 * whose role is "service_role" always is.
 */
import { execFileSync } from "node:child_process";

const RULES = [
  { name: "private key block", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/g },
  { name: "Supabase / JWT token", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, jwt: true },
  { name: "Supabase secret key", re: /\bsb_secret_[A-Za-z0-9_-]{20,}/g },
  { name: "database URL with a password", re: /\bpostgres(?:ql)?:\/\/[^:\s"'`/]+:[^@\s"'`]{6,}@[^\s"'`]+/g, skipPlaceholder: true },
  { name: "Razorpay key", re: /\brzp_(?:live|test)_[A-Za-z0-9]{10,}/g },
  { name: "Razorpay secret / webhook secret value", re: /RAZORPAY_(?:KEY_SECRET|WEBHOOK_SECRET)\s*[=:]\s*["']?[A-Za-z0-9]{12,}/g },
  { name: "Gmail app password value", re: /GMAIL_APP_PASSWORD\s*[=:]\s*["']?[a-z]{4}\s?[a-z]{4}\s?[a-z]{4}\s?[a-z]{4}/g },
  { name: "Resend API key", re: /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{16,}/g },
  { name: "Anthropic API key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/g },
  { name: "OpenAI-style API key", re: /\bsk-(?:proj-)?[A-Za-z0-9]{32,}/g },
  { name: "Google API key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { name: "AWS access key", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "GitHub token", re: /\b(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{30,}/g },
  { name: "Vercel token", re: /\bvercel_[A-Za-z0-9]{20,}/g },
  { name: "CRON / service secret value", re: /\b(?:CRON_SECRET|SUPABASE_SERVICE_ROLE_KEY|RATE_LIMIT_SECRET|WHATSAPP_TOKEN)\s*=\s*["']?[A-Za-z0-9._-]{20,}/g },
];
// files that are never scanned: lockfiles, images, fonts, built output
const SKIP = /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$|\.(png|jpe?g|gif|webp|ico|svg|woff2?|ttf|otf|pdf|zip|apk|exe|mp4|webm|mp3)$|(^|\/)(\.next[^/]*|node_modules|dist|build)\//;
const PLACEHOLDER = /(user(name)?|password|pass|pw|xxx+|your[-_]|<[^>]+>|\$\{|\*\*\*|example|localhost:54322\/postgres$)/i;
/* values that are known stand-ins, not secrets: AWS's published sample key, the guides' "some-long-random-words", the
   .env example's dummies and the unit tests' made-up keys (checked by hand 2026-11-30 — none is real) */
const KNOWN_FAKE = /EXAMPLE|dummy|some-long-random-words|abcd efgh ijkl mnop|AbCdEf123456|ABCdef123456/;

const git = (args, input) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 30, input, stdio: ["pipe", "pipe", "ignore"] });
const mask = (s) => (s.length <= 12 ? s.slice(0, 3) + "…" : s.slice(0, 8) + "…" + s.slice(-3) + ` (${s.length} chars)`);
const jwtRole = (tok) => { try { return JSON.parse(Buffer.from(tok.split(".")[1], "base64url").toString("utf8")).role ?? null; } catch { return null; } };

function scanText(text, where, found) {
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (line.includes("secret-check: allow")) return;
    for (const r of RULES) {
      for (const m of line.matchAll(r.re)) {
        const hit = m[0];
        if (KNOWN_FAKE.test(hit)) continue;
        if (r.jwt) { const role = jwtRole(hit); if (role === "anon" || role === null) continue; }
        if (r.skipPlaceholder && PLACEHOLDER.test(hit.split("@")[0])) continue;
        found.push({ where: `${where}:${i + 1}`, rule: r.name + (r.jwt ? ` (role ${jwtRole(hit)})` : ""), sample: mask(hit) });
      }
    }
  });
}

const mode = process.argv.includes("--history") ? "history" : process.argv.includes("--all") ? "all" : "staged";
const found = [];
if (mode === "staged") {
  const files = git(["diff", "--cached", "--name-only", "--diff-filter=ACM"]).split("\n").filter((f) => f && !SKIP.test(f));
  for (const f of files) { let t = ""; try { t = git(["show", `:${f}`]); } catch { continue; } scanText(t, f, found); }
} else if (mode === "all") {
  const files = git(["ls-files"]).split("\n").filter((f) => f && !SKIP.test(f));
  for (const f of files) { let t = ""; try { t = git(["show", `HEAD:${f}`]); } catch { continue; } scanText(t, f, found); }
} else {
  // every blob that ever existed, once each, named by the first commit and path it was seen at
  const seen = new Map();
  for (const line of git(["rev-list", "--all", "--objects"]).split("\n")) {
    const sp = line.indexOf(" "); if (sp < 0) continue;
    const sha = line.slice(0, sp), path = line.slice(sp + 1);
    if (!path || SKIP.test(path) || seen.has(sha)) continue;
    seen.set(sha, path);
  }
  const shas = [...seen.keys()];
  const types = git(["cat-file", "--batch-check=%(objectname) %(objecttype) %(objectsize)"], shas.join("\n") + "\n").split("\n");
  for (const t of types) {
    const [sha, type, size] = t.split(" "); if (type !== "blob" || Number(size) > 2_000_000) continue;
    let text = ""; try { text = git(["cat-file", "blob", sha]); } catch { continue; }
    if (text.includes("\u0000")) continue;   // binary
    scanText(text, `${seen.get(sha)} @blob ${sha.slice(0, 8)}`, found);
  }
}

if (!found.length) { console.log(`secret check (${mode}): nothing found`); process.exit(0); }
console.log(`secret check (${mode}): ${found.length} finding(s) — values masked`);
for (const f of found) console.log(`  ${f.rule}  ${f.where}  ${f.sample}`);
if (mode === "staged") console.log("\nTake the secret out (keep it in .env.local / Vercel), or mark a deliberate example with `secret-check: allow`.");
process.exit(1);
