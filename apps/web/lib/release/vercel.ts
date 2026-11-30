import "server-only";
import type { Deployment } from "./plan";

/**
 * Vercel's REST API for Master control → Updates (2026-11-30). Server only: the token is VERCEL_TOKEN, an environment
 * variable on Vercel, and never reaches the browser. Endpoints as Vercel documents them (checked 2026-11-30):
 *   list     GET  /v7/deployments?projectId&target=production&limit
 *   promote  POST /v10/projects/{projectId}/promote/{deploymentId}   — puts a staged version live, no rebuild
 *   rollback POST /v1/projects/{projectId}/rollback/{deploymentId}?description — Hobby: only the immediately previous one
 *   status   GET  /v9/projects/{projectId}?rollbackInfo=true → lastAliasRequest { type, jobStatus, toDeploymentId }
 * `teamId` rides on every call for a team-owned project. Off (null) until VERCEL_TOKEN and VERCEL_PROJECT_ID are set —
 * `scripts/release.mjs --setup` sets all three from the project link (.vercel/repo.json) and the token the owner pastes.
 */
export type VercelConfig = { token: string; project: string; team: string | null };
export const vercelConfig = (): VercelConfig | null => {
  const token = process.env.VERCEL_TOKEN?.trim(), project = process.env.VERCEL_PROJECT_ID?.trim();
  return token && project ? { token, project, team: process.env.VERCEL_TEAM_ID?.trim() || null } : null;
};

async function call<T>(cfg: VercelConfig, path: string, init: RequestInit & { query?: Record<string, string> } = {}): Promise<T> {
  const u = new URL(`https://api.vercel.com${path}`);
  for (const [k, v] of Object.entries(init.query ?? {})) u.searchParams.set(k, v);
  if (cfg.team) u.searchParams.set("teamId", cfg.team);
  const r = await fetch(u, { method: init.method ?? "GET", headers: { authorization: `Bearer ${cfg.token}`, "content-type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
  const text = await r.text();
  let body: unknown = null; try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!r.ok) {
    const msg = (body as { error?: { message?: string } } | null)?.error?.message ?? `Vercel answered ${r.status}`;
    // a refused token is the commonest failure — say what to do, never echo the token
    throw new Error(r.status === 401 || r.status === 403 ? `Vercel refused the token (${msg}). Make a new one and run scripts/release.mjs --setup.` : msg);
  }
  return body as T;
}

export async function listProduction(cfg: VercelConfig): Promise<Deployment[]> {
  const r = await call<{ deployments: (Deployment & { meta?: Record<string, string> })[] }>(cfg, "/v7/deployments", { query: { projectId: cfg.project, target: "production", limit: "30" } });
  return r.deployments ?? [];
}
export const promote = (cfg: VercelConfig, deploymentId: string) =>
  call<unknown>(cfg, `/v10/projects/${encodeURIComponent(cfg.project)}/promote/${encodeURIComponent(deploymentId)}`, { method: "POST" });
export const rollback = (cfg: VercelConfig, deploymentId: string, description: string) =>
  call<unknown>(cfg, `/v1/projects/${encodeURIComponent(cfg.project)}/rollback/${encodeURIComponent(deploymentId)}`, { method: "POST", query: { description: description.slice(0, 200) } });
export type AliasJob = { type?: "promote" | "rollback"; jobStatus?: "pending" | "in-progress" | "succeeded" | "failed" | "skipped"; toDeploymentId?: string; fromDeploymentId?: string; requestedAt?: number } | null;
export async function lastJob(cfg: VercelConfig): Promise<AliasJob> {
  const r = await call<{ lastAliasRequest?: AliasJob }>(cfg, `/v9/projects/${encodeURIComponent(cfg.project)}`, { query: { rollbackInfo: "true" } });
  return r.lastAliasRequest ?? null;
}
