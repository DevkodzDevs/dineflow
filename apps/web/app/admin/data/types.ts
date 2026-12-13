/** Master control → Data: the shapes the pages hand their clients (0172 / 0173). */
export type Overview = {
  at: string; version: string; db_bytes: number; public_bytes: number; files_bytes: number; files: number; rows: number; users: number;
  schemas: { name: string; bytes: number }[];
  tables: { name: string; bytes: number; rows: number; rid: boolean; pk: boolean }[];
  buckets: { id: string; public: boolean; limit: number | null; files: number; bytes: number }[];
  largest: { bucket: string; name: string; bytes: number | null; at: string }[];
  properties: { id: string; name: string; type: string; demo: boolean; rows: number; bytes: number }[];
  history: { day: string; db_bytes: number; files_bytes: number; rows_total: number }[];
};
export type Server = {
  version: string; started_at: string; now: string; timezone: string; statement_timeout: string; max_connections: number; connections: number; active: number; idle_tx: number;
  by_app: { app: string; n: number }[]; longest_s: number; cache_heap: number | null; cache_index: number | null;
  db: { commits: number; rollbacks: number; deadlocks: number; temp_bytes: number; conflicts: number; stats_reset: string | null };
  xid_age: number; vacuum: { name: string; live: number; dead: number; last_autovacuum: string | null; last_vacuum: string | null }[];
  unused_indexes: { count: number; bytes: number }; slow: { query: string; calls: number; mean_ms: number; total_s: number }[];
};
export type Settings = {
  keep_count: number; nightly: boolean; include_files: boolean; files_cap_mb: number;
  offsite_on: boolean; offsite_kind: "none" | "r2" | "b2" | "s3" | "other"; offsite_endpoint: string | null; offsite_region: string | null; offsite_bucket: string | null; offsite_prefix: string | null; offsite_key_id: string | null;
  offsite_secret_set: boolean; offsite_secret_hint: string | null; supabase_token_set: boolean; supabase_token_hint: string | null;
  /* 0230 — the InstaBox key: only whether it is set and its last four ever reach the browser */
  instabox_api_key_set?: boolean; instabox_api_key_hint?: string | null;
  cleanup: Record<string, { on?: boolean; days?: number }>; last_download_at: string | null; updated_at: string; active_server: string;
};
export type Backup = {
  id: string; kind: "manual" | "nightly" | "property"; status: "running" | "done" | "failed"; label: string | null; restaurant_id: string | null;
  started_at: string; finished_at: string | null; file_path: string | null; size_bytes: number | null; raw_bytes: number | null; tables: number | null; rows_total: number | null;
  files: number | null; files_bytes: number | null; verified_at: string | null; verify_ok: boolean | null; verify_note: string | null;
  offsite_at: string | null; offsite_ok: boolean | null; offsite_note: string | null; error: string | null; server_id?: string | null; sha256?: string | null;
  manifest?: { tables?: Record<string, { rows: number; sha256: string }> } | null;
};
export type Env = { cron: boolean; serviceRole: boolean; region: string | null; ref: string | null; roundTrip: number; anonKey: string; url: string };

export type ServerKind = "cloud" | "own" | "laptop" | "nas" | "instabox";
/** 0230: what InstaBox last said about a Cloud Box (lib/instabox.ts reportFrom) — saved by data_cloudbox_note, never the key. */
export type BoxState = "running" | "asleep" | "paused_by_hand" | "stopped" | "cooldown" | "starting" | "missing" | "unknown";
export type BoxWake = "ok" | "busy" | "cooldown" | "by_hand" | "rate_limited" | "bad_key" | "missing" | "error";
export type BoxReport = {
  state: BoxState; label: string; detail: string; canWake: boolean; canStart: boolean; nodeSilent: boolean; at: string;
  cooldownUntil?: string; wake?: BoxWake; retryAfterSeconds?: number; problem?: "bad_key" | "missing" | "timeout" | "unreachable" | "rate_limited" | "error";
};
/** What the cloudbox-state / -wake / -start ops return (the same words as BoxReport, without the time). */
export type BoxView = Omit<BoxReport, "at" | "wake" | "retryAfterSeconds" | "problem">;
export type BoxResult = { view: BoxView; wake?: { wake: BoxWake; retryAfterSeconds?: number; cooldownUntil?: string; already?: boolean }; problem?: BoxReport["problem"] };
/** 0189: where a NAS node lives — a Docker brand runs the compose file, a box beside the NAS runs the installer with the NAS share as its folder. */
export type NasBrand = "synology" | "qnap" | "docker" | "linux" | "windows";
export type Report = {
  host?: string; platform?: string; os?: string; arch?: string; node?: string; cpus?: number; load?: number[]; mem_total?: number; mem_free?: number;
  uptime_s?: number; dir?: string; started_at?: string; poll_seconds?: number; nightly_hour?: number; last_error?: string | null; disk_total?: number; disk_free?: number;
  /* 0189, node 1.2: the files folder, what it holds, and the nightly mirror's last result (a manual Copy now lands in mirror_report instead) */
  files_dir?: string; mirrored?: { files: number; bytes: number }; mirror_last?: MirrorReport | null;
};
export type MirrorReport = { at?: string; copied?: number; copied_bytes?: number; bytes?: number; files?: number; skipped_private?: number; failed?: number; note?: string | null };
export type DataServer = {
  id: string; kind: ServerKind; name: string; token_hint: string | null; keep_count: number; nightly: boolean; paused: boolean; note: string | null; version: string | null;
  created_at: string; last_seen_at: string | null; last_report: Report | null; online: boolean; files: number; files_bytes: number; queued: number; failed_24h: number;
  backups: number; last_backup: { id: string; at: string; size_bytes: number | null; rows_total: number | null; verify_ok: boolean | null; kind: string } | null; active: boolean;
  // 0189 — a NAS: its brand and the two switches; the mirror report is the node's last word on the copied files
  brand?: NasBrand | null; mirror_files?: boolean; mirror_buckets?: string[]; mirror_at?: string | null;
  mirror_report?: { files?: number; bytes?: number; copied?: number; skipped_private?: number; failed?: number; note?: string | null } | null;
  // 0230 — a Cloud Box: its InstaBox machine id, what InstaBox last said, and when
  box_machine_id?: string | null; box_report?: BoxReport | null; box_at?: string | null;
};
export type NodeFile = {
  name: string; size_bytes: number | null; sha256: string | null; stored_at: string | null; verified_at: string | null; verify_ok: boolean | null; verify_note: string | null;
  seen_at: string; backup_id: string | null; kind: string | null; rows_total: number | null; tables: number | null; label: string | null; restaurant_id: string | null;
};
export type Command = {
  id: string; server_id: string; op: "backup" | "verify" | "delete" | "prune" | "restore" | "restore_preview" | "report" | "mirror"; args: Record<string, unknown>;
  status: "queued" | "taken" | "done" | "failed"; created_at: string; taken_at: string | null; done_at: string | null; result: Record<string, unknown> | null; error: string | null;
};
export type RecordRow = Backup & { restaurant: string | null; server: string; server_kind: ServerKind; on_disk: boolean | null };
export type Activity = { id: string; at: string; action: string; target: string | null; meta: Record<string, unknown> | null; by: string | null };

export const CLOUD_ID = "00000000-0000-4000-8000-000000000001";
export const KIND_LABEL: Record<ServerKind, string> = { cloud: "Outside · Supabase", own: "Own server", laptop: "Laptop", nas: "NAS", instabox: "Cloud Box" };
export const KIND_SHORT: Record<ServerKind, string> = { cloud: "Cloud", own: "Own server", laptop: "Laptop", nas: "NAS", instabox: "Cloud Box" };
