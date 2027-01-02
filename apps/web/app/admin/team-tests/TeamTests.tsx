"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Check, Copy, ExternalLink, FileSpreadsheet, FileText, Link2Off, MessageCircle, Plus, RotateCcw, Trash2, Undo2, UserPlus } from "lucide-react";
import { Button, Sheet, ask, cn } from "@/components/ui";
import { copyText } from "@/lib/clipboard";
import { PARTS, READY_PARTS, STEP, sectionsFor } from "@/lib/qa/steps";
import { SEVERITY, fixedProblems, openProblems, summarise, type Mark, type Result, type Round, type Tester } from "@/lib/qa/score";
import { askRetest, roundAdd, roundRemove, roundSet, testerAdd, testerSet } from "./actions";

/**
 * Master control → Team tests (0267). Top to bottom: the round and its result, each section's PASS or PROBLEM, what is wrong
 * (worst first, with the screenshots and a Retest key for a fix), what was fixed, and the people with their links.
 * While an open round is on the screen the page asks for news every 30 s, and not at all in a hidden tab.
 */
const WORD: Record<Mark, string> = { pass: "PASS", problem: "PROBLEM", retest: "RETEST", left: "Not finished" };
const TONE: Record<Mark, string> = { pass: "bg-[var(--color-green-2)] text-[var(--color-green)]", problem: "bg-[var(--color-red-2)] text-[var(--color-red)]", retest: "bg-[var(--color-orange-2)] text-[var(--color-orange)]", left: "bg-[var(--color-fill)] text-[var(--color-label-2)]" };
const Chip = ({ m }: { m: Mark }) => <span className={cn("inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-[12.5px] font-extrabold", TONE[m])} data-mark={m}>{WORD[m]}</span>;
const at = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function TeamTests({ rounds, round, testers, results, urls, base, error }: { rounds: Round[]; round: Round | null; testers: Tester[]; results: Result[]; urls: Record<string, string>; base: string; error: string | null }) {
  const router = useRouter(); const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(error), [sheet, setSheet] = useState<"round" | "person" | null>(null), [copied, setCopied] = useState<string | null>(null), [making, setMaking] = useState<"pdf" | "xlsx" | null>(null), [big, setBig] = useState<string | null>(null);
  const live = !!round?.is_open && testers.length > 0;
  useEffect(() => { if (!live) return; const go = () => { if (document.visibilityState === "visible") router.refresh(); }; const i = setInterval(go, 30000); return () => clearInterval(i); }, [live, router]);

  const run = (f: () => Promise<{ ok: true; id?: string } | { error: string }>, then?: (id?: string) => void) => start(async () => { const r = await f(); if ("error" in r) setMsg(r.error); else { setMsg(null); then?.(r.id); } });
  const sum = summarise(testers, results), open = openProblems(results), fixed = fixedProblems(results), who = new Map(testers.map((t) => [t.id, t]));
  const link = (t: Tester) => `${base || (typeof location === "undefined" ? "" : location.origin)}/test/${t.token}`;
  const invite = (t: Tester) => `Vanakkam ${t.name}, DineFlow app-a test panna indha link-a open pannunga. Sonna maadhiri vandha Pass, illana Problem podunga. Screenshot-um serkkalaam.\n${link(t)}`;
  const report = (kind: "pdf" | "xlsx") => { if (!round) return; setMaking(kind); void import("./report").then((m) => (kind === "pdf" ? m.exportPdf : m.exportExcel)({ round, testers, results, urls })).catch((e) => setMsg(`The report could not be made: ${(e as Error).message}`)).finally(() => setMaking(null)); };

  const Problem = ({ r, done }: { r: Result; done?: boolean }) => { const s = STEP.get(r.step), t = who.get(r.tester_id); return (
    <li className="py-4" data-qa-problem={r.step}>
      <div className="flex flex-wrap items-center gap-2"><Chip m={done ? "pass" : r.status} /><b className="text-[13px] text-[var(--color-label-2)]">{SEVERITY[r.severity ?? "wrong"].en}</b></div>
      <h3 className="mt-2 text-[18px]">{s ? `${s.section.part}.${s.no} ${s.title.en}` : r.step}</h3>
      <p className="mt-1 whitespace-pre-wrap break-words text-[16px]">{r.note}</p>
      {s && <p className="mt-1 text-[14px] text-[var(--color-label-2)]">Should happen: {s.want.en.replace(/\*/g, "")}</p>}
      {r.shots.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{r.shots.map((p, i) => <button key={p} type="button" onClick={() => setBig(urls[p])} aria-label={`Open screenshot ${i + 1}`} data-qa-shot>
        {/* eslint-disable-next-line @next/next/no-img-element -- a private, signed picture */}
        <img src={urls[p]} alt="" className="h-28 w-28 rounded-xl bg-[var(--color-fill)] object-cover" /></button>)}</div>}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-[13px] text-[var(--color-label-2)]">{[t?.name, r.device, at(r.updated_at)].filter(Boolean).join(" · ")}</span>
        {r.status === "problem" && !done && <Button size="sm" variant="gray" className="!h-11" disabled={pending} onClick={() => run(() => askRetest(r.tester_id, r.step))} data-qa-retest><RotateCcw size={15} aria-hidden /> Fixed, ask to retest</Button>}</div>
    </li>); };

  return (
    <div className="space-y-6" data-team-tests>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-4xl">Team tests</h1><p className="mt-1 text-[15px] text-[var(--color-label-2)]">People test from a link. No login needed.</p></div>
        <div className="flex flex-wrap gap-2">
          {round && testers.length > 0 && <><Button variant="gray" className="!h-11" loading={making === "pdf"} disabled={!!making} onClick={() => report("pdf")} data-qa-pdf><FileText size={17} aria-hidden /> PDF report</Button><Button variant="gray" className="!h-11" disabled={!!making} onClick={() => report("xlsx")} data-qa-xlsx><FileSpreadsheet size={17} aria-hidden /> Excel</Button></>}
          <Button className="!h-11" disabled={!!error} onClick={() => setSheet("round")} data-qa-new-round><Plus size={17} aria-hidden /> New round</Button>
        </div>
      </div>
      {msg && <p role="alert" className="rounded-xl bg-[var(--color-red-2)] px-4 py-3 text-[15px] text-[var(--color-red)]">{msg}</p>}
      {rounds.length > 1 && <nav aria-label="Rounds" className="flex flex-wrap gap-2">{rounds.map((r) => <Link key={r.id} href={`/admin/team-tests?round=${r.id}`} aria-current={r.id === round?.id ? "page" : undefined} className={cn("inline-flex h-11 items-center rounded-full px-4 text-[14px] font-bold", r.id === round?.id ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "bg-[var(--color-fill)]")}>{r.name}</Link>)}</nav>}

      {!round ? !error && <div className="feather !rounded-[22px] p-10 text-center"><h2 className="text-2xl">No rounds yet</h2><p className="mt-2 text-[15px] text-[var(--color-label-2)]">Start a round, add your people, send each one their link.</p><Button className="mt-5" onClick={() => setSheet("round")}><Plus size={17} aria-hidden /> New round</Button></div> : <>
        <section className="feather !rounded-[22px] p-5" data-qa-result={sum.mark}>
          <div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><h2 className="break-words text-2xl">{round.name}</h2><p className="text-[14px] text-[var(--color-label-2)]">{[round.place, at(round.created_at), round.is_open ? "" : "closed"].filter(Boolean).join(" · ")}</p></div><Chip m={sum.mark} /></div>
          <div className="mt-4 grid grid-cols-4 gap-2 text-center">{(["pass", "problem", "retest", "left"] as const).map((m) => <div key={m} data-qa-count={m}><b className="num block text-3xl" style={{ color: m === "pass" ? "var(--color-green)" : m === "problem" ? "var(--color-red)" : m === "retest" ? "var(--color-orange)" : undefined }}>{sum.count[m]}</b><span className="text-[13px] text-[var(--color-label-2)]">{{ pass: "Pass", problem: "Problem", retest: "Retest", left: "Not done" }[m]}</span></div>)}</div>
          <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-[var(--color-fill-2)]" aria-hidden>{(["pass", "problem", "retest"] as const).map((m) => <i key={m} style={{ width: `${(sum.count[m] / sum.total) * 100}%`, background: `var(--color-${m === "pass" ? "green" : m === "problem" ? "red" : "orange"})` }} />)}</div>
          <ul className="mt-4 divide-y divide-[var(--color-separator)]">{sum.sections.map((s) => <li key={`${s.section.part}${s.section.title.en}`} className="flex items-center justify-between gap-3 py-2.5" data-qa-section={s.mark}><span className="min-w-0"><b className="text-[15.5px]">{s.section.title.en}</b><span className="num block text-[13px] text-[var(--color-label-2)]">{s.steps.filter((x) => x.mark === "pass").length} of {s.steps.length} pass</span></span><Chip m={s.mark} /></li>)}</ul>
        </section>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-start">
          <div className="min-w-0 space-y-6">
            <section className="feather !rounded-[22px] p-5"><h2 className="text-2xl">Problems <span className="num">{open.length}</span></h2>{open.length ? <ul className="divide-y divide-[var(--color-separator)]">{open.map((r) => <Problem key={r.tester_id + r.step} r={r} />)}</ul> : <p className="mt-2 text-[15px] text-[var(--color-label-2)]">None so far.</p>}</section>
            {fixed.length > 0 && <section className="feather !rounded-[22px] p-5"><h2 className="text-2xl">Found and fixed <span className="num">{fixed.length}</span></h2><ul className="divide-y divide-[var(--color-separator)]">{fixed.map((r) => <Problem key={r.tester_id + r.step} r={r} done />)}</ul></section>}
          </div>
          <section className="feather !rounded-[22px] min-w-0 p-5">
            <div className="flex items-center justify-between gap-2"><h2 className="text-2xl">People <span className="num">{testers.length}</span></h2><Button size="sm" className="!h-11" onClick={() => setSheet("person")} data-qa-new-person><UserPlus size={16} aria-hidden /> Add</Button></div>
            {!testers.length && <p className="mt-2 text-[15px] text-[var(--color-label-2)]">Add someone to get their link.</p>}
            <ul className="divide-y divide-[var(--color-separator)]">{testers.map((t) => { const mine = results.filter((r) => r.tester_id === t.id && r.status !== "retest").length, total = sectionsFor(t.part).reduce((n, s) => n + s.steps.length, 0), on = t.is_active && round.is_open; return (
              <li key={t.id} className="py-3.5" data-qa-person={t.name}>
                <div className="flex items-baseline justify-between gap-2"><b className="min-w-0 break-words text-[16.5px]">{t.name}</b><span className="num shrink-0 text-[14px] font-bold">{mine} / {total}</span></div>
                <p className="text-[13px] text-[var(--color-label-2)]">{t.part ? `Part ${t.part}, ${PARTS[t.part]}` : "Every part"} · {t.last_seen_at ? `opened ${at(t.last_seen_at)}` : "not opened yet"}{!on && " · link closed"}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {on && <><a className="btn btn-gray !h-11 !px-3.5" href={`https://wa.me/?text=${encodeURIComponent(invite(t))}`} target="_blank" rel="noreferrer" onClick={(e) => { e.currentTarget.href = `https://wa.me/?text=${encodeURIComponent(invite(t))}`; }} suppressHydrationWarning data-qa-wa><MessageCircle size={16} aria-hidden /> WhatsApp</a>
                    <Button variant="gray" size="sm" className="!h-11" onClick={async () => { if (await copyText(link(t))) { setCopied(t.id); setTimeout(() => setCopied(null), 2000); } }} data-qa-copy>{copied === t.id ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied === t.id ? "Copied" : "Copy link"}</Button>
                    <a className="btn btn-gray !h-11 !w-11 !px-0" href={`/test/${t.token}`} target="_blank" rel="noreferrer" aria-label={`Open ${t.name}'s page`} title="Open" data-qa-open><ExternalLink size={16} aria-hidden /></a></>}
                  {round.is_open && <Button variant="gray" size="sm" className="!h-11" disabled={pending} onClick={() => run(() => testerSet(t.id, !t.is_active))} data-qa-close>{t.is_active ? <><Link2Off size={16} aria-hidden /> Close link</> : <><Undo2 size={16} aria-hidden /> Open link</>}</Button>}
                </div>
              </li>); })}</ul>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--color-separator)] pt-4">
              <Button variant="gray" size="sm" className="!h-11" disabled={pending} onClick={() => run(() => roundSet(round.id, !round.is_open))} data-qa-round-close>{round.is_open ? "Close the round" : "Open the round again"}</Button>
              <Button variant="danger" size="sm" className="!h-11" disabled={pending} onClick={async () => { if (await ask({ title: `Delete ${round.name}?`, body: "Its answers and screenshots go too. Save the report first.", ok: "Delete", tone: "danger", icon: "trash" })) run(() => roundRemove(round.id), () => router.replace("/admin/team-tests")); }} data-qa-delete><Trash2 size={15} aria-hidden /> Delete</Button>
            </div>
          </section>
        </div>
      </>}

      <Sheet open={sheet === "round"} onClose={() => setSheet(null)} title="New round">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => roundAdd(String(f.get("name")), String(f.get("place") ?? "")), (id) => { setSheet(null); router.push(`/admin/team-tests?round=${id}`); }); }}>
          <label className="block text-[15px] font-bold">Name<input name="name" required maxLength={80} className="mt-1.5 font-normal" placeholder="Launch check" autoFocus /></label>
          <label className="block text-[15px] font-bold">Property to test in<input name="place" maxLength={120} className="mt-1.5 font-normal" placeholder="One with sample data" /></label>
          <Button className="w-full" size="lg" loading={pending} data-qa-round-save>Start</Button>
        </form>
      </Sheet>
      <Sheet open={sheet === "person"} onClose={() => setSheet(null)} title="Add a person">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!round) return; const f = new FormData(e.currentTarget); run(() => testerAdd(round.id, String(f.get("name")), Number(f.get("part")) || null), () => setSheet(null)); }}>
          <label className="block text-[15px] font-bold">Name<input name="name" required maxLength={60} className="mt-1.5 font-normal" autoFocus /></label>
          <label className="block text-[15px] font-bold">Part<select name="part" className="mt-1.5 font-normal" defaultValue={READY_PARTS[0]}>{READY_PARTS.map((p) => <option key={p} value={p}>{p}. {PARTS[p]}</option>)}<option value="">Every part</option></select></label>
          <Button className="w-full" size="lg" loading={pending} data-qa-person-save>Make the link</Button>
        </form>
      </Sheet>
      <Sheet open={!!big} onClose={() => setBig(null)} title="Screenshot" wide>
        {/* eslint-disable-next-line @next/next/no-img-element -- a private, signed picture */}
        {big && <img src={big} alt="Screenshot from the tester" className="mx-auto max-h-[75vh] w-auto max-w-full rounded-xl" />}
      </Sheet>
    </div>
  );
}
