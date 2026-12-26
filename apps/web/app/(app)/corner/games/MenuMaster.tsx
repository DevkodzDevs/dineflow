"use client";

/**
 * Menu Master — "know your own menu". Ten dishes from this property's menu, four prices each, ten seconds a question.
 * The dish lies on a big plate on the table, its ten seconds run round the rim, the prices are four china cards (look, 2026-12-26). The server re-marks `stats.answers` (corner_session_end, 0233), so the score shown is `scoreOf` — the same formula.
 * After the tenth answer the dishes that were missed are listed for 2.5 s (the training value), and the round never ends in
 * under ten seconds of wall time (the server's floor).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, X } from "lucide-react";
import { formatINR } from "@/lib/format";
import { buzz, sfx, type GameProps } from "@/lib/corner/kit";
import { buildQuestions, pointsFor, scoreOf, tooFewDishes, QUESTION_MS, type Answer } from "@/lib/corner/menuMaster";
import { cornerPhoto, loadBigPhoto } from "@/lib/corner/photos";
import { DishPlate, DishThumb } from "../play/DishPlate";
import { GameButton, Sheet } from "../play/hud";
import g from "../play/Game.module.css";
import m from "./MenuMaster.module.css";

const TICK = 100;
const FEEDBACK_MS = 1000;
const LEARN_MS = 2500;
const MIN_WALL_MS = 10000;

type Phase = "ask" | "feedback" | "learn";
type Picked = { price: number | null; right: boolean };

export default function MenuMaster(props: GameProps) {
  const { seed, paused, timeUp, menu, onScore, onStat, onEnd } = props;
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
  useEffect(() => { if (total) onStat?.(`${Math.min(idx + 1, total)}/${total}`); }, [idx, total, onStat]);

  /* the next dish's photo while this one is being answered, so a plate never arrives empty */
  useEffect(() => {
    const next = questions[idx + 1]?.dish.photo;
    if (next) { void cornerPhoto(next); void loadBigPhoto(next); }
  }, [idx, questions]);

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
    if (right) sfx("great"); else { sfx("bad"); buzz(); }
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
      <div data-game-root="menu_master" className={g.scrim}>
        <Sheet picture="menu">
          <p className={g.strong}>Needs at least 8 dishes with prices on the menu.</p>
          <div className={g.acts}>
            <GameButton onClick={() => { if (!ended.current) { ended.current = true; onEnd({ score: 0, stats: { answers: [] } }); } }}>Close</GameButton>
          </div>
        </Sheet>
      </div>
    );
  }

  if (phase === "learn") {
    const learnt = answers
      .map((a, i) => ({ a, q: questions[i] }))
      .filter(({ a, q }) => q && a.price !== Number(q.dish.price))
      .map(({ q }) => q.dish);
    return (
      <div data-game-root="menu_master" data-phase="learn" className={g.scrim}>
        <Sheet picture={learnt.length ? undefined : "menu"}>
          <h2 className={g.title}>{learnt.length ? "Dishes to learn" : "Clean sweep, you know your menu"}</h2>
          {learnt.length > 0 && (
            <ul className={m.learnList}>
              {learnt.map((d, i) => (
                <li key={i} className={m.learnRow}>
                  <DishThumb name={d.name} veg={d.veg} photo={d.photo} />
                  <span className={m.learnName}>{d.name}</span>
                  <span translate="no" className={m.learnPrice}>{formatINR(Number(d.price), { whole: true })}</span>
                </li>
              ))}
            </ul>
          )}
        </Sheet>
      </div>
    );
  }

  const q = questions[idx];
  const left = Math.max(0, QUESTION_MS - elapsed);
  const frac = Math.max(0, Math.min(1, left / QUESTION_MS));
  const hurry = left <= 3000;
  const last = answers[answers.length - 1];
  const showing = phase === "feedback";
  const lastPoints = showing && last && picked ? pointsFor(picked.right, last.ms) : 0;
  const rightCount = answers.filter((a, i) => questions[i] && a.price === Number(questions[i].dish.price)).length;

  return (
    <div data-game-root="menu_master" data-question={idx} data-paused={paused ? "true" : "false"} className={m.root}>
      <div className={m.hero}>
        <div className={m.serve} key={idx}><DishPlate name={q.dish.name} veg={q.dish.veg} photo={q.dish.photo} view="flat" /></div>
        <svg className={`${m.ring} ${hurry ? m.ringLow : ""}`} viewBox="0 0 64 64" role="progressbar" aria-valuemin={0} aria-valuemax={10} aria-valuenow={Math.ceil(left / 1000)} aria-label="Time left for this question">
          <circle cx="32" cy="32" r="31" />
          <circle key={idx} cx="32" cy="32" r="31" pathLength={100} strokeDasharray={`${frac * 100} 100`} />
        </svg>
      </div>

      <div className={m.ask}>
        <p className={m.lead}>What is the menu price of</p>
        <h2 className={m.name}>{q.dish.name}</h2>
        <p className={m.kind}>
          <span className={`${m.veg} ${q.dish.veg ? "" : m.nonveg}`} role="img" aria-label={q.dish.veg ? "Vegetarian" : "Non-vegetarian"} />
          {q.dish.category ? <span>{q.dish.category}</span> : null}
        </p>
        <div className={m.answers}>
          {q.options.map((p) => {
            const isRight = p === Number(q.dish.price);
            const isPick = picked?.price === p;
            return (
              <button
                key={p}
                type="button"
                data-option={p}
                data-answer={showing && isPick ? (picked?.right ? "right" : "wrong") : undefined}
                disabled={showing || paused}
                onClick={() => answer(p)}
                className={`${m.answer} ${showing ? (isRight ? m.isRight : isPick ? m.isWrong : m.dim) : ""}`}
              >
                <span translate="no">{formatINR(p, { whole: true })}</span>
                {showing && isRight && <Check size={22} strokeWidth={3.6} className={m.mark} aria-label="Right answer" />}
                {showing && isPick && !isRight && <X size={22} strokeWidth={3.6} className={m.mark} aria-label="Your answer, wrong" />}
              </button>
            );
          })}
        </div>
        <div className={m.pips} role="img" aria-label={`${rightCount} right out of ${answers.length} answered`}>
          {Array.from({ length: total }, (_, i) => {
            const a = answers[i];
            const right = a && questions[i] && a.price === Number(questions[i].dish.price);
            return <span key={i} className={`${m.pip} ${a ? (right ? m.pipRight : m.pipWrong) : i === idx ? m.pipNow : ""}`} />;
          })}
        </div>
        <p className={m.say} aria-live="polite">
          {showing && picked && (picked.right
            ? <>Right <span translate="no">+{lastPoints}</span></>
            : <>{picked.price === null ? "Time is up. " : ""}It&apos;s <span translate="no">{formatINR(Number(q.dish.price), { whole: true })}</span></>)}
        </p>
      </div>
    </div>
  );
}
