"use client";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Camera, Check, CheckCircle2, CircleAlert, CloudOff, LoaderCircle, RotateCcw, Send, X } from "lucide-react";
import { cn } from "@/components/ui";
import { shrinkShot, whereAmI } from "@/components/support/shots";
import { getClient } from "@/lib/supabase/lazy";
import { PARTS, sectionsFor, type Lang, type Step } from "@/lib/qa/steps";
import { SEVERITY, sectionMark, type Mark, type Severity, type Status } from "@/lib/qa/score";
import { qaSave, qaShotUrl } from "../actions";

/**
 * A team member's test page (0267 — the owner: "pass must show as pass, a problem must say what it is, with a screenshot").
 * Each step: what to do, what should happen, then Pass or Problem. Pass is one tap. Problem opens a small form — how bad,
 * what happened, screenshots — and goes only on Send, so a slip of the finger reports nothing. An answer is kept on the
 * phone until the server has it (the last steps turn the internet off on purpose): `queue` is sent again every 15 s and
 * when the line is back. A step the owner marked fixed comes back as Retest, and the page opens on those.
 */
type Saved = { step: string; status: Status; severity: Severity | null; note: string | null; shots: string[] };
export type Opened = { name: string; part: number | null; round: { name: string; place: string | null }; results: Saved[] };
type Ans = { status: Status | ""; severity: Severity | null; note: string; shots: string[] };
type Draft = { severity: Severity; note: string; shots: string[] };
type Kept = { queue: Record<string, Ans>; drafts: Record<string, Draft> };

const T = {
  tl: { hi: "Vanakkam", how: "Oru step-a pannunga. Sonna maadhiri vandha *Pass*, illana *Problem*.", place: "Idhula test pannunga", real: "Inga podura order, bill ellaam unmaiyaave save aagum. Vera kadai-la pannaadheenga.",
    want: "Varanum", pass: "Pass", problem: "Problem", all: "Ellaam", left: "Meedhi", retest: "Retest", bad: "Evlo periya problem?", what: "Enna aachu?", ph: "Enna pannineenga, enna vandhuchu-nu ezhudhunga", shot: "Screenshot serkka", send: "Anuppu", cancel: "Vendaam", edit: "Maathu",
    sent: "Problem anuppiyaachu", again: "Sari pannitom. Thirumba paarunga.", done: "mudinjadhu", waiting: "phone-la irukku, internet vandhadhum pogum", finish: "Ellaam mudinjadhu. Romba nandri!", none: "Inga edhuvum illa.", shotFail: "Screenshot pogala. Thirumba try pannunga.", remove: "Eduthudu", saving: "Anuppudhu" },
  en: { hi: "Hello", how: "Do one step at a time. If it happens as written, tap *Pass*. If not, tap *Problem*.", place: "Test in", real: "Orders and bills you make here are really saved. Do not use any other property.",
    want: "Should happen", pass: "Pass", problem: "Problem", all: "All", left: "Left", retest: "Retest", bad: "How bad is it?", what: "What happened?", ph: "Write what you did and what you saw", shot: "Add screenshot", send: "Send", cancel: "Cancel", edit: "Change",
    sent: "Problem sent", again: "Fixed. Please try it again.", done: "done", waiting: "kept on this phone, sent when the internet is back", finish: "All done. Thank you!", none: "Nothing here.", shotFail: "The screenshot did not go. Please try again.", remove: "Remove", saving: "Sending" },
} as const;

const Bold = ({ t }: { t: string }) => <>{t.split("*").map((x, i) => (i % 2 ? <b key={i}>{x}</b> : <Fragment key={i}>{x}</Fragment>))}</>;
const from = (r: Saved): Ans => ({ status: r.status, severity: r.severity, note: r.note ?? "", shots: r.shots });

export function TesterClient({ token, open, shotUrls }: { token: string; open: Opened; shotUrls: Record<string, string> }) {
  const KEY = `df-test-${token.slice(0, 12)}`;
  const sections = sectionsFor(open.part), steps = sections.flatMap((s) => s.steps);
  const [ans, setAns] = useState<Record<string, Ans>>(() => Object.fromEntries(open.results.map((r) => [r.step, from(r)])));
  const [kept, setKept] = useState<Kept>({ queue: {}, drafts: {} });
  const [lang, setLang] = useState<Lang>("tl");
  const [view, setView] = useState<"all" | "left" | "retest">(open.results.some((r) => r.status === "retest") ? "retest" : "all");
  const [form, setForm] = useState<string | null>(null);
  const [urls, setUrls] = useState(shotUrls);
  const [err, setErr] = useState<{ step: string | null; text: string } | null>(null);
  const [closed, setClosed] = useState(false);
  const [up, setUp] = useState<string | null>(null);
  const t = T[lang], ref = useRef(kept), busy = useRef(false);

  const keep = useCallback((f: (k: Kept) => Kept) => { const n = f(ref.current); ref.current = n; setKept(n); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* storage full or off: this visit only */ } }, [KEY]);

  /** Sends what is waiting, one step at a time. A step answered again while its first answer was on the way goes again. */
  const flush = useCallback(async () => {
    if (busy.current) return; busy.current = true;
    try {
      for (const step of Object.keys(ref.current.queue)) {
        const a = ref.current.queue[step]; if (!a) continue;
        const w = whereAmI(null);
        const r = await qaSave(token, { step, status: a.status as "pass" | "problem" | "", severity: a.severity, note: a.note, shots: a.shots, device: `${w.device} · ${w.screen}` });
        if ("error" in r && r.closed) { setClosed(true); setErr({ step: null, text: r.error }); return; }
        if (ref.current.queue[step] === a) keep((k) => { const q = { ...k.queue }; delete q[step]; return { ...k, queue: q }; });
        if ("error" in r) setErr({ step, text: r.error }); else setErr((e) => (e?.step === step ? null : e));
      }
    } catch { /* no line: it stays in the queue */ } finally { busy.current = false; }
  }, [keep, token]);

  useEffect(() => {
    try { if (localStorage.getItem("df-test-lang") === "en") setLang("en"); const k = JSON.parse(localStorage.getItem(KEY) ?? "null") as Kept | null; if (k?.queue) { keep(() => ({ queue: k.queue, drafts: k.drafts ?? {} })); setAns((a) => ({ ...a, ...k.queue })); void flush(); } } catch { /* nothing kept */ }
    const again = () => { if (Object.keys(ref.current.queue).length) void flush(); };
    const i = setInterval(again, 15000); addEventListener("online", again);
    return () => { clearInterval(i); removeEventListener("online", again); };
  }, [KEY, keep, flush]);

  const answer = (step: string, a: Ans) => { setAns((x) => ({ ...x, [step]: a })); keep((k) => ({ ...k, queue: { ...k.queue, [step]: a } })); void flush(); };
  const pick = (l: Lang) => { setLang(l); try { localStorage.setItem("df-test-lang", l); } catch { /* fine */ } };
  const draft = (s: string): Draft => kept.drafts[s] ?? { severity: ans[s]?.severity ?? "wrong", note: ans[s]?.status === "problem" ? ans[s].note : "", shots: ans[s]?.status === "problem" ? ans[s].shots : [] };
  const setDraft = (s: string, d: Partial<Draft>) => keep((k) => ({ ...k, drafts: { ...k.drafts, [s]: { ...draft(s), ...k.drafts[s], ...d } } }));
  const shut = (s: string) => { setForm(null); keep((k) => { const d = { ...k.drafts }; delete d[s]; return { ...k, drafts: d }; }); };

  const addShots = async (s: string, files: FileList | null) => {
    setErr(null);
    for (const f of [...(files ?? [])].slice(0, 4 - draft(s).shots.length)) {
      setUp(s);
      try {
        const blob = await shrinkShot(f), a = await qaShotUrl(token);
        if ("error" in a) { setErr({ step: s, text: a.error }); break; }
        const r = await (await getClient()).storage.from("qa-shots").uploadToSignedUrl(a.path, a.upload, blob, { contentType: "image/jpeg" });
        if (r.error) throw r.error;
        setUrls((u) => ({ ...u, [a.path]: URL.createObjectURL(blob) })); setDraft(s, { shots: [...draftNow(s).shots, a.path] });
      } catch { setErr({ step: s, text: t.shotFail }); break; }
    }
    setUp(null);
  };
  const draftNow = (s: string) => ref.current.drafts[s] ?? draft(s);

  const mark = (s: Step): Mark => ans[s.id]?.status || "left";
  const n = (m: Mark) => steps.filter((s) => mark(s) === m).length, done = n("pass") + n("problem"), waiting = Object.keys(kept.queue).length;
  const shows = (s: Step) => view === "all" || form === s.id || mark(s) === view;
  const Chip = ({ k, label }: { k: typeof view; label: string }) => (
    <button type="button" aria-pressed={view === k} onClick={() => setView(k)} data-view={k} className={cn("h-11 rounded-full px-4 text-[15px] font-bold", view === k ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "bg-[var(--color-fill)]")}>{label}</button>);

  return (
    <>
      <header className="bg-[var(--color-bezel)] text-white">
        <div className="mx-auto max-w-3xl px-4 pb-5 pt-[max(16px,env(safe-area-inset-top))]">
          <div className="flex items-center justify-between gap-3">
            <b className="text-[17px]">DineFlow testing</b>
            <div role="group" aria-label="Language" className="flex gap-1.5">{(["tl", "en"] as const).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} onClick={() => pick(l)} data-lang-pick={l} className={cn("h-11 rounded-full px-4 text-[14px] font-bold", lang === l ? "bg-white text-black" : "bg-white/15")}>{l === "tl" ? "Tanglish" : "English"}</button>))}</div>
          </div>
          <h1 className="mt-4 text-[32px] leading-tight text-white">{t.hi}, {open.name}</h1>
          <p className="mt-1 text-[15px] text-white/80">{open.part ? `Part ${open.part} · ${PARTS[open.part]}` : open.round.name}</p>
          <p className="mt-3 text-[16px]"><Bold t={t.how} /></p>
          {open.round.place && <p className="mt-3 rounded-2xl bg-white/10 px-4 py-3 text-[15px]">{t.place}: <b>{open.round.place}</b>. {t.real}</p>}
        </div>
      </header>

      <div className="sticky top-0 z-10 border-b border-[var(--color-separator)] bg-[var(--color-bg)]">
        <div className="mx-auto max-w-3xl px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-x-4 text-[15px] font-bold" aria-live="polite" data-test-count>
            <span className="num">{done} / {steps.length} {t.done}</span><span className="num text-[var(--color-green)]">{n("pass")} {t.pass}</span>{n("problem") > 0 && <span className="num text-[var(--color-red)]">{n("problem")} {t.problem}</span>}
            {waiting > 0 && <span className="flex items-center gap-1.5 text-[13px] text-[var(--color-orange)]" data-test-waiting={waiting}><CloudOff size={15} aria-hidden />{waiting} {t.waiting}</span>}
          </div>
          <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-[var(--color-fill-2)]" aria-hidden><i style={{ width: `${(n("pass") / steps.length) * 100}%`, background: "var(--color-green)" }} /><i style={{ width: `${(n("problem") / steps.length) * 100}%`, background: "var(--color-red)" }} /></div>
          <div className="mt-2.5 flex gap-2"><Chip k="all" label={t.all} /><Chip k="left" label={`${t.left} ${n("left")}`} />{n("retest") > 0 && <Chip k="retest" label={`${t.retest} ${n("retest")}`} />}</div>
        </div>
      </div>

      <main className="mx-auto max-w-3xl px-4 pb-24">
        {err && err.step === null && <p role="alert" className="mt-4 rounded-2xl bg-[var(--color-red-2)] px-4 py-3 font-semibold text-[var(--color-red)]">{err.text}</p>}
        {done === steps.length && <p className="mt-4 flex items-center gap-2 rounded-2xl bg-[var(--color-green-2)] px-4 py-4 text-[17px] font-bold text-[var(--color-green)]" data-test-finish><CheckCircle2 aria-hidden />{t.finish}</p>}
        {!steps.some(shows) && <p className="py-16 text-center text-[16px] text-[var(--color-label-2)]">{t.none}</p>}
        {sections.map((sec) => { const list = sec.steps.filter(shows); if (!list.length) return null; const sm = sectionMark(sec.steps.map(mark)); return (
          <section key={sec.title.en} className="mt-8" data-test-section={sm}>
            <div className="flex items-center justify-between gap-3"><h2 className="text-[24px]">{sec.title[lang]}</h2>
              {sm !== "left" && <span className={cn("rounded-full px-3 py-1 text-[13px] font-extrabold", sm === "pass" ? "bg-[var(--color-green-2)] text-[var(--color-green)]" : sm === "problem" ? "bg-[var(--color-red-2)] text-[var(--color-red)]" : "bg-[var(--color-orange-2)] text-[var(--color-orange)]")}>{sm === "pass" ? "PASS" : sm === "problem" ? "PROBLEM" : "RETEST"}</span>}</div>
            {list.map((s) => { const m = mark(s), a = ans[s.id], d = draft(s.id), editing = form === s.id; return (
              <article key={s.id} className="mt-3 rounded-[22px] bg-[var(--color-bg-2)] p-4 sm:p-5" data-test-step={s.id} data-mark={m}>
                <h3 className="flex items-start gap-3 text-[19px] leading-snug"><span className={cn("num mt-0.5 grid h-7 min-w-7 place-items-center rounded-full text-[14px] font-bold", m === "pass" ? "bg-[var(--color-green)] text-white" : m === "problem" ? "bg-[var(--color-red)] text-white" : "bg-[var(--color-fill-2)]")}>{m === "pass" ? <Check size={16} aria-label="Pass" /> : Number(s.id.slice(2))}</span>{s.title[lang]}</h3>
                {m === "retest" && <p className="mt-2 flex items-center gap-2 rounded-xl bg-[var(--color-orange-2)] px-3 py-2 text-[15px] font-bold text-[var(--color-orange)]"><RotateCcw size={16} aria-hidden />{t.again}</p>}
                {m === "retest" && a.note && <p className="mt-2 whitespace-pre-wrap break-words text-[15px] text-[var(--color-label-2)]">“{a.note}”</p>}
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-[16px]">{s[lang].map((x, i) => <li key={i}><Bold t={x} /></li>)}</ol>
                <p className="mt-3 rounded-xl bg-[var(--color-fill)] px-3 py-2 text-[16px]"><b>{t.want}:</b> <Bold t={s.want[lang]} /></p>
                {m === "problem" && !editing && <div className="mt-3 rounded-xl bg-[var(--color-red-2)] px-3 py-2.5 text-[15px]" data-test-sent>
                  <b className="flex items-center gap-1.5 text-[var(--color-red)]"><CircleAlert size={16} aria-hidden />{kept.queue[s.id] ? t.saving : t.sent} · {SEVERITY[a.severity ?? "wrong"][lang]}</b>
                  <p className="mt-1 whitespace-pre-wrap break-words">{a.note}</p><Shots list={a.shots} urls={urls} /></div>}
                {err?.step === s.id && <p role="alert" className="mt-3 font-semibold text-[var(--color-red)]">{err.text}</p>}
                {editing ? (
                  <form className="mt-4 space-y-3" data-test-form onSubmit={(e) => { e.preventDefault(); if (!d.note.trim() || up) return; answer(s.id, { status: "problem", severity: d.severity, note: d.note.trim(), shots: d.shots }); shut(s.id); }}>
                    <fieldset><legend className="text-[15px] font-bold">{t.bad}</legend><div className="mt-1.5 grid grid-cols-3 gap-2">{(Object.keys(SEVERITY) as Severity[]).map((k) => (
                      <button key={k} type="button" aria-pressed={d.severity === k} onClick={() => setDraft(s.id, { severity: k })} data-sev={k} className={cn("!min-h-12 rounded-xl px-2 text-[14px] font-bold leading-tight", d.severity === k ? "bg-[var(--color-red)] text-white" : "bg-[var(--color-fill)]")}>{SEVERITY[k][lang]}</button>))}</div></fieldset>
                    <label className="block text-[15px] font-bold">{t.what}<textarea id={`note-${s.id}`} className="mt-1.5 !text-[16px] font-normal" rows={3} maxLength={2000} placeholder={t.ph} value={d.note} onChange={(e) => setDraft(s.id, { note: e.target.value })} required autoFocus /></label>
                    <Shots list={d.shots} urls={urls} remove={t.remove} onRemove={(p) => setDraft(s.id, { shots: d.shots.filter((x) => x !== p) })} />
                    {d.shots.length < 4 && <label className={cn("svc-btn quiet sm w-full cursor-pointer", up && "opacity-60")}><input type="file" accept="image/*" multiple className="sr-only" disabled={!!up} data-test-shot onChange={(e) => { void addShots(s.id, e.target.files); e.target.value = ""; }} />{up === s.id ? <LoaderCircle size={18} className="animate-spin" aria-hidden /> : <Camera size={18} aria-hidden />}<span>{t.shot}</span></label>}
                    <div className="grid grid-cols-2 gap-2"><button type="button" className="svc-btn quiet sm" onClick={() => shut(s.id)}>{t.cancel}</button><button className="svc-btn go sm" disabled={!d.note.trim() || !!up || closed} data-test-send><Send size={17} aria-hidden /><span>{t.send}</span></button></div>
                  </form>
                ) : (
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button type="button" aria-pressed={m === "pass"} disabled={closed} data-test-pass className={cn("svc-btn sm !min-h-12", m === "pass" ? "go" : "quiet")} onClick={() => answer(s.id, { status: m === "pass" && !a?.note ? "" : "pass", severity: null, note: a?.note ?? "", shots: [] })}><Check size={18} aria-hidden /><span>{t.pass}</span></button>
                    <button type="button" disabled={closed} data-test-problem className={cn("svc-btn sm !min-h-12", m === "problem" ? "no" : "quiet")} onClick={() => { setErr(null); setForm(s.id); }}><CircleAlert size={18} aria-hidden /><span>{m === "problem" ? t.edit : t.problem}</span></button>
                  </div>)}
              </article>); })}
          </section>); })}
      </main>
    </>
  );
}

function Shots({ list, urls, remove, onRemove }: { list: string[]; urls: Record<string, string>; remove?: string; onRemove?: (p: string) => void }) {
  if (!list.length) return null;
  return <div className="mt-2 flex flex-wrap gap-2">{list.map((p, i) => (
    <span key={p} className="relative">
      {/* added before a reload and not sent yet: it is in the bucket, but this page has no address for it until the next load */}
      {urls[p]
        // eslint-disable-next-line @next/next/no-img-element -- a private, signed picture
        ? <img src={urls[p]} alt={`Screenshot ${i + 1}`} className="h-24 w-24 rounded-xl bg-[var(--color-fill-2)] object-cover" />
        : <span role="img" aria-label={`Screenshot ${i + 1}`} className="grid h-24 w-24 place-items-center rounded-xl bg-[var(--color-fill-2)]" data-shot-kept><Camera size={22} aria-hidden /></span>}
      {onRemove && <button type="button" aria-label={`${remove} ${i + 1}`} onClick={() => onRemove(p)} className="absolute -right-2 -top-2 grid h-11 w-11 place-items-center"><span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--color-label)] text-[var(--color-on-label)]"><X size={15} aria-hidden /></span></button>}
    </span>))}</div>;
}
