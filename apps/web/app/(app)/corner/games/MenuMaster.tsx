"use client";

/**
 * Menu Master — "know your own menu". Ten dishes from this property's menu, four prices each, ten seconds a question.
 * DOM only. The server re-marks `stats.answers` (corner_session_end, 0233), so the score shown is `scoreOf` — the same formula.
 * After the tenth answer the dishes that were missed are listed for 2.5 s (the training value), and the round never ends in
 * under ten seconds of wall time (the server's floor).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { UtensilsCrossed } from "lucide-react";
import { formatINR } from "@/lib/format";
import { buzz, sfx, type GameProps } from "@/lib/corner/kit";
import { buildQuestions, pointsFor, scoreOf, tooFewDishes, QUESTION_MS, type Answer } from "@/lib/corner/menuMaster";

const TICK = 100;
const FEEDBACK_MS = 1000;
const LEARN_MS = 2500;
const MIN_WALL_MS = 10000;

type Phase = "ask" | "feedback" | "learn";
type Picked = { price: number | null; right: boolean };

function Photo({ src }: { src: string }) {
  const [bad, setBad] = useState(false);
  if (bad) {
    return (
      <div className="flex size-14 shrink-0 items-center justify-center rounded-xl text-[var(--color-label-3)]" style={{ background: "var(--color-fill)" }} aria-hidden>
        <UtensilsCrossed className="size-6" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" onError={() => setBad(true)} className="size-14 shrink-0 rounded-xl object-cover" />;
}

export default function MenuMaster(props: GameProps) {
  const { seed, paused, timeUp, menu, onScore, onEnd } = props;
  const questions = useMemo(() => buildQuestions(menu, seed), [menu, seed]);
  const total = questions.length;

  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<Phase>("ask");
  const [elapsed, setElapsed] = useState(0);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const answersRef = useRef<Answer[]>([]);
  const msRef = useRef(0);      // time spent on the current question, counted only while running
  const fbRef = useRef(0);      // time spent on the feedback / learn panel
  const startedAt = useRef(Date.now());
  const ended = useRef(false);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const score = useMemo(() => scoreOf(answers, menu), [answers, menu]);
  useEffect(() => { onScore(score); }, [score, onScore]);

  const missed = useMemo(
    () => answers
      .map((a, i) => ({ a, q: questions[i] }))
      .filter(({ a, q }) => q && a.price !== Number(q.dish.price))
      .map(({ q }) => ({ name: q.dish.name, price: Number(q.dish.price) })),
    [answers, questions],
  );

  const finish = (list: Answer[], learnt: { name: string; price: number }[]) => {
    if (ended.current) return;
    ended.current = true;
    onEndRef.current({ score: scoreOf(list, menu), stats: { answers: list, missed: learnt } });
  };

  const answer = (price: number | null) => {
    if (phase !== "ask" || paused || timeUp || ended.current) return;
    const q = questions[idx];
    if (!q) return;
    const ms = price === null ? QUESTION_MS : Math.min(QUESTION_MS, Math.round(msRef.current));
    const right = price !== null && price === Number(q.dish.price);
    const entry: Answer = { item: q.dish.id, price: price ?? 0, ms };
    const next = [...answersRef.current, entry];
    answersRef.current = next;
    setAnswers(next);
    setPicked({ price, right });
    if (right) sfx("good"); else { sfx("bad"); buzz(); }
    fbRef.current = 0;
    setPhase("feedback");
  };

  // one clock for everything: counts only while the round runs
  useEffect(() => {
    if (!total || paused || timeUp || ended.current) return;
    const id = window.setInterval(() => {
      if (ended.current) return;
      if (phase === "ask") {
        msRef.current += TICK;
        setElapsed(msRef.current);
        if (msRef.current >= QUESTION_MS) answer(null);
      } else if (phase === "feedback") {
        fbRef.current += TICK;
        if (fbRef.current >= FEEDBACK_MS) {
          fbRef.current = 0;
          if (idx + 1 >= total) setPhase("learn");
          else { setIdx(idx + 1); setPicked(null); msRef.current = 0; setElapsed(0); setPhase("ask"); }
        }
      } else {
        fbRef.current += TICK;
        if (fbRef.current >= LEARN_MS && Date.now() - startedAt.current >= MIN_WALL_MS) {
          finish(answersRef.current, missed);
        }
      }
    }, TICK);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, paused, timeUp, phase, idx, missed]);

  // the time is up: end at once with what stands
  useEffect(() => {
    if (!timeUp) return;
    finish(answersRef.current, missed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp]);

  if (total === 0 || tooFewDishes(menu)) {
    return (
      <div data-game-root="menu_master" className="flex h-full min-h-0 w-full items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-2xl p-6 text-center" style={{ background: "var(--color-card)", border: "1px solid var(--color-separator)" }}>
          <UtensilsCrossed className="mx-auto mb-3 size-8 text-[var(--color-label-3)]" aria-hidden />
          <p className="text-[15px] text-[var(--color-label)]">Needs at least 8 dishes with prices on the menu.</p>
          <button
            type="button"
            onClick={() => { if (!ended.current) { ended.current = true; onEnd({ score: 0, stats: { answers: [] } }); } }}
            className="mt-4 inline-flex min-h-11 min-w-28 items-center justify-center rounded-xl px-5 text-[15px] font-semibold"
            style={{ background: "var(--color-tint)", color: "var(--color-on-tint)" }}
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  if (phase === "learn") {
    return (
      <div data-game-root="menu_master" data-phase="learn" className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-3 overflow-y-auto p-4">
        <h2 className="text-[17px] font-semibold text-[var(--color-label)]">{missed.length ? "Dishes to learn" : "Clean sweep, you know your menu"}</h2>
        {missed.length > 0 && (
          <ul className="w-full max-w-md space-y-2">
            {missed.map((m, i) => (
              <li key={i} className="flex min-w-0 items-center justify-between gap-3 rounded-xl px-4 py-2.5" style={{ background: "var(--color-card)", border: "1px solid var(--color-separator)" }}>
                <span className="min-w-0 truncate text-[15px] text-[var(--color-label)]">{m.name}</span>
                <span translate="no" className="shrink-0 text-[15px] font-semibold tabular-nums text-[var(--color-tint)]">{formatINR(m.price, { whole: true })}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const q = questions[idx];
  const left = Math.max(0, QUESTION_MS - elapsed);
  const pct = Math.max(0, Math.min(100, (left / QUESTION_MS) * 100));
  const hurry = left <= 3000;
  const last = answers[answers.length - 1];
  const lastPoints = phase === "feedback" && last && picked ? pointsFor(picked.right, last.ms) : 0;

  return (
    <div data-game-root="menu_master" data-question={idx} className="flex h-full min-h-0 w-full flex-col gap-3 overflow-y-auto p-3 sm:p-4">
      <div className="flex shrink-0 items-center justify-between gap-3 text-[13px] text-[var(--color-label-2)]">
        <span translate="no" className="tabular-nums">Question {idx + 1} of {total}</span>
        <span translate="no" className="tabular-nums">{Math.ceil(left / 1000)} s</span>
      </div>
      <div className="h-2 w-full shrink-0 overflow-hidden rounded-full" style={{ background: "var(--color-fill)" }} role="progressbar" aria-valuemin={0} aria-valuemax={10} aria-valuenow={Math.ceil(left / 1000)} aria-label="Time left for this question">
        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: hurry ? "var(--color-red)" : "var(--color-tint)", transition: "width 100ms linear, background-color 200ms" }} />
      </div>

      <div className="flex shrink-0 items-center gap-3 rounded-2xl p-3" style={{ background: "var(--color-card)", border: "1px solid var(--color-separator)" }}>
        {q.dish.photo ? <Photo src={q.dish.photo} /> : null}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="inline-block size-3 shrink-0 rounded-sm border-2"
              style={{ borderColor: q.dish.veg ? "var(--color-green)" : "var(--color-red)", background: q.dish.veg ? "var(--color-green)" : "var(--color-red)" }}
              role="img"
              aria-label={q.dish.veg ? "Vegetarian" : "Non-vegetarian"}
            />
            <h2 className="min-w-0 break-words text-[19px] font-semibold leading-tight text-[var(--color-label)] sm:text-[22px]">{q.dish.name}</h2>
          </div>
          {q.dish.category ? <p className="mt-0.5 truncate text-[12px] text-[var(--color-label-2)]">{q.dish.category}</p> : null}
        </div>
      </div>

      <p className="shrink-0 text-center text-[14px] text-[var(--color-label-2)]">What does it cost?</p>

      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2.5 sm:gap-3">
        {q.options.map((p) => {
          const isRight = p === Number(q.dish.price);
          const isPick = picked?.price === p;
          const showing = phase === "feedback";
          const color = showing && isRight ? "var(--color-green)" : showing && isPick ? "var(--color-red)" : "var(--color-separator)";
          return (
            <button
              key={p}
              type="button"
              data-option={p}
              data-answer={showing && isPick ? (picked?.right ? "right" : "wrong") : undefined}
              disabled={showing || paused}
              onClick={() => answer(p)}
              className="flex min-h-14 min-w-0 items-center justify-center rounded-2xl px-2 py-3 text-[20px] font-semibold tabular-nums text-[var(--color-label)] transition-colors active:scale-[0.98] disabled:cursor-default sm:min-h-16 sm:text-[24px]"
              style={{ background: showing && (isRight || isPick) ? "var(--color-fill)" : "var(--color-card)", border: `2px solid ${color}` }}
            >
              <span translate="no">{formatINR(p, { whole: true })}</span>
            </button>
          );
        })}
      </div>

      <div className="min-h-9 shrink-0 text-center" aria-live="polite">
        {phase === "feedback" && picked ? (
          picked.right ? (
            <p className="text-[17px] font-semibold" style={{ color: "var(--color-green)" }}>
              Right <span translate="no" className="tabular-nums">+{lastPoints}</span>
            </p>
          ) : (
            <p className="text-[17px] font-semibold" style={{ color: "var(--color-red)" }}>
              {picked.price === null ? "Time is up. " : ""}It&apos;s <span translate="no" className="tabular-nums">{formatINR(Number(q.dish.price), { whole: true })}</span>
            </p>
          )
        ) : null}
      </div>
    </div>
  );
}
