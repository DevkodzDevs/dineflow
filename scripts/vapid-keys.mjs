#!/usr/bin/env node
/**
 * Make the VAPID key pair for "notifications when the app is closed" (Web Push, 2026-12-17) and write it into
 * apps/web/.env.local. The PRIVATE key is never printed — not here, not in a log, not in chat. Only the public key is shown.
 *
 *   node scripts/vapid-keys.mjs                  writes VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY into apps/web/.env.local
 *   node scripts/vapid-keys.mjs --env <file>     writes into another env file (a scratch copy, to try it)
 *   node scripts/vapid-keys.mjs --force          replaces an existing pair — every phone has to switch notifications on again
 *
 * Then the OWNER adds the same two values to Vercel → Project → Settings → Environment Variables (Production) and redeploys:
 * a key pair that exists only in .env.local works on this computer and nowhere else. Nothing else is needed — the screens that
 * offer the switch appear by themselves once both keys are set and SUPABASE_SERVICE_ROLE_KEY is on the server.
 * No dependencies: node:crypto only.
 */
import { generateKeyPairSync } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const at = args.indexOf("--env");
const file = resolve(at >= 0 && args[at + 1] ? args[at + 1] : join(ROOT, "apps/web/.env.local"));
const force = args.includes("--force");

const text = existsSync(file) ? readFileSync(file, "utf8") : "";
const have = /^\s*VAPID_PRIVATE_KEY\s*=\s*\S+/m.test(text);
if (have && !force) {
  const pub = (text.match(/^\s*VAPID_PUBLIC_KEY\s*=\s*(\S+)/m) || [])[1];
  console.log(`${file} already has a VAPID key pair — left as it is.${pub ? `\nPublic key: ${pub}` : ""}\nTo replace it (every phone must then switch notifications on again): node scripts/vapid-keys.mjs --force`);
  process.exit(0);
}

const b64u = (b) => Buffer.from(b).toString("base64url");
const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
const d = privateKey.export({ format: "jwk" }).d;                 // the 32-byte scalar, base64url
const j = publicKey.export({ format: "jwk" });
const pub = b64u(Buffer.concat([Buffer.from([4]), Buffer.from(j.x, "base64url"), Buffer.from(j.y, "base64url")]));   // the 65-byte point

// drop an old pair (only with --force), keep every other line as it is
const keep = text.split(/\r?\n/).filter((l) => !/^\s*VAPID_(PUBLIC|PRIVATE)_KEY\s*=/.test(l)).join("\n").replace(/\n+$/, "");
const out = `${keep ? `${keep}\n\n` : ""}# Web Push (notifications when the app is closed) — made by scripts/vapid-keys.mjs. The private key stays secret; add both to Vercel.\nVAPID_PUBLIC_KEY=${pub}\nVAPID_PRIVATE_KEY=${d}\n`;
writeFileSync(file, out, { mode: 0o600 });

console.log(`Wrote a new VAPID key pair to ${file}.`);
console.log(`\nPublic key:  ${pub}`);
console.log(`Private key: written to that file as VAPID_PRIVATE_KEY (not shown here, on purpose).`);
console.log(`\nNEXT — the owner's step: in Vercel → DineFlow project → Settings → Environment Variables (Production) add`);
console.log(`  VAPID_PUBLIC_KEY   = the public key above`);
console.log(`  VAPID_PRIVATE_KEY  = the value of VAPID_PRIVATE_KEY in ${file} (copy it from the file; never paste it into a chat)`);
console.log(`then redeploy. SUPABASE_SERVICE_ROLE_KEY must be set there too (it already is). Never commit the env file.`);
