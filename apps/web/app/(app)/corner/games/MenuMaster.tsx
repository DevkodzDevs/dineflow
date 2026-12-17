"use client";

/**
 * Menu Master — "know your own menu". Ten dishes from this property's menu, four prices each, ten seconds a question.
 * DOM only. The server re-marks `stats.answers` (corner_session_end, 0233), so the score shown is `scoreOf` — the same formula.
 * After the tenth answer the dishes that were missed are listed for 2.5 s (the training value), and the round never ends in
 * under ten seconds of wall time (the server's floor).
 */
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Check, X } from "lucide-react";
import { formatINR } from "@/lib/format";
import type { CornerDish } from "@/lib/corner";
import { buzz, sfx, type GameProps } from "@/lib/corner/kit";
import { buildQuestions, pointsFor, scoreOf, tooFewDishes, QUESTION_MS, type Answer } from "@/lib/corner/menuMaster";
import { drawnDishUrl, useDishPicture } from "@/lib/corner/kitchenRushPicture";
import { svgDataUrl, type Piece } from "@/lib/corner/art/svg";
import { RIM_COUNT, rim } from "@/lib/corner/art/kitchen";
import { beam, burst, confetti, curtain, podium } from "@/lib/corner/art/menu";
import { ravi, raviBust, type Mood } from "@/lib/corner/art/people";
import { Art } from "../play/Art";
import { BigWord, Bubble, GameButton, PaperCard } from "../play/hud";
import m from "./MenuMaster.module.css";

const TICK = 100;
const FEEDBACK_MS = 1000;
const LEARN_MS = 2500;
const MIN_WALL_MS = 10000;

type Phase = "ask" | "feedback" | "learn";
type Picked = { price: number | null; right: boolean };

const MOODS: readonly Mood[] = ["idle", "cheer", "oops"];
/** The art, made once when the game loads. */
const ART = {
  beam: beam(), curtain: curtain(), podium: podium(), confetti: confetti(), burst: burst(),
  rims: Array.from({ length: RIM_COUNT }, (_, i) => rim(i)),
  ravi: { idle: ravi("idle"), cheer: ravi("cheer"), oops: ravi("oops") } satisfies Record<Mood, Piece>,
  bust: { idle: raviBust("idle"), cheer: raviBust("cheer"), oops: raviBust("oops") } satisfies Record<Mood, Piece>,
};

/** A piece of art sized by its CSS class (the shared `Art` sets an inline size, which a class could not override). */
function Pic({ piece, className, style }: { piece: Piece; className?: string; style?: CSSProperties }) {
  // eslint-disable-next-line @next/next/no-img-element -- a data: URL of our own art; next/image has nothing to optimise
  return <img src={svgDataUrl(piece.svg)} alt="" aria-hidden="true" draggable={false} decoding="async" className={`${m.pic} ${className ?? ""}`} style={style} />;
}

const rimOf = (id: string) => { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return h % RIM_COUNT; };

/** The dish's plate: a coloured rim and the property's photo (or the drawn dish) in its well. */
const Plate = memo(function Plate({ dish, small }: { dish: Pick<CornerDish, "id" | "name" | "category" | "photo">; small?: boolean }) {
  const { src, onError } = useDishPicture(dish.photo);
  return (
    <span className={`${m.plate} ${small ? m.plateSm : ""}`} aria-hidden>
      <Pic piece={ART.rims[rimOf(dish.id)]} className={m.rim} />
      {src
        // eslint-disable-next-line @next/next/no-img-element -- a kept thumbnail (object URL) or a small network one; next/image cannot take a blob
        ? <img src={src} alt="" draggable={false} decoding="async" onError={onError} className={m.well} />
        // eslint-disable-next-line @next/next/no-img-element -- our own drawn dish (a data: URL)
        : <img src={drawnDishUrl(dish.name, dish.category)} alt="" draggable={false} decoding="async" className={m.drawn} />}
    </span>
  );
});

/** Ravi's three faces, stacked: only the current one is visible, so a change never waits for an image to decode. */
function Faces({ set, mood }: { set: Record<Mood, Piece>; mood: Mood }) {
  return <>{MOODS.map((k) => <Pic key={k} piece={set[k]} className={`${m.mood} ${mood === k ? m.moodOn : ""}`} />)}</>;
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
      <div data-game-root="menu_master" className={m.center}>
        <div className={m.cardOnly}>
          <PaperCard mascot={<Art piece={ART.bust.oops} h={120} />}>
            <p className={m.sayText}>Needs at least 8 dishes with prices on the menu.</p>
            <GameButton size="lg" block onClick={() => { if (!ended.current) { ended.current = true; onEnd({ score: 0, stats: { answers: [] } }); } }}>Close</GameButton>
          </PaperCard>
        </div>
      </div>
    );
  }

  if (phase === "learn") {
    const learnt = answers
      .map((a, i) => ({ a, q: questions[i] }))
      .filter(({ a, q }) => q && a.price !== Number(q.dish.price))
      .map(({ q }) => q.dish);
    return (
      <div data-game-root="menu_master" data-phase="learn" className={m.center}>
        <div className={m.cardOnly}>
          <PaperCard mascot={<Art piece={missed.length ? ART.bust.idle : ART.bust.cheer} h={120} />}>
            <h2 className={m.learnTitle}>{missed.length ? "Dishes to learn" : "Clean sweep, you know your menu"}</h2>
            {missed.length > 0 && (
              <ul className={m.learnList}>
                {missed.map((x, i) => (
                  <li key={i} className={m.learnRow}>
                    {learnt[i] ? <Plate dish={learnt[i]} small /> : null}
                    <span className={m.learnName}>{x.name}</span>
                    <span translate="no" className={m.learnPrice}>{formatINR(x.price, { whole: true })}</span>
                  </li>
                ))}
              </ul>
            )}
          </PaperCard>
        </div>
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
  const mood: Mood = showing && picked ? (picked.right ? "cheer" : "oops") : "idle";
  const rightCount = answers.filter((a, i) => questions[i] && a.price === Number(questions[i].dish.price)).length;

  const saying = showing && picked ? (
    picked.right ? (
      <>Right <span translate="no">+{lastPoints}</span></>
    ) : (
      <>{picked.price === null ? "Time is up. " : ""}It&apos;s <span translate="no">{formatINR(Number(q.dish.price), { whole: true })}</span></>
    )
  ) : "What does it cost?";

  return (
    <div data-game-root="menu_master" data-question={idx} data-paused={paused ? "true" : "false"} className={m.root}>
      <div className={m.scenery} aria-hidden>
        <Pic piece={ART.confetti} className={m.confetti} />
        <div className={m.hill} />
        <Pic piece={ART.curtain} className={`${m.curtain} ${m.curtainL}`} />
        <Pic piece={ART.curtain} className={`${m.curtain} ${m.curtainR}`} />
        <Pic piece={ART.beam} className={`${m.beam} ${m.beamL}`} />
        <Pic piece={ART.beam} className={`${m.beam} ${m.beamR}`} />
      </div>

      {/* Ravi on his podium, at the left (landscape with room) */}
      <div className={m.host} aria-hidden>
        <Pic piece={ART.podium} className={m.podium} />
        <div className={m.ravi}><Faces set={ART.ravi} mood={mood} /></div>
        <BigWord className={m.cost}>₹?</BigWord>
        <Bubble className={m.hostBubble}>{saying}</Bubble>
      </div>

      <div className={m.main}>
        <div className={m.card}>
          <div className={m.cardTop}>
            <div className={m.pips} role="img" aria-label={`${rightCount} right out of ${answers.length} answered`}>
              {Array.from({ length: total }, (_, i) => {
                const a = answers[i];
                const right = a && questions[i] && a.price === Number(questions[i].dish.price);
                return <span key={i} className={`${m.pip} ${a ? (right ? m.pipRight : m.pipWrong) : i === idx ? m.pipNow : ""}`} />;
              })}
            </div>
            <span translate="no" className={m.qOf}>Question {idx + 1} of {total}</span>
          </div>
          <div className={m.dish}>
            <Plate dish={q.dish} />
            <div className={m.dishText}>
              <div className={m.nameRow}>
                <span className={`${m.veg} ${q.dish.veg ? "" : m.nonveg}`} role="img" aria-label={q.dish.veg ? "Vegetarian" : "Non-vegetarian"} />
                <h2 className={m.name}>{q.dish.name}</h2>
              </div>
              {q.dish.category ? <p className={m.cat}>{q.dish.category}</p> : null}
            </div>
          </div>
          {showing && picked?.right && <Pic piece={ART.burst} className={m.burst} />}
        </div>

        <div className={m.timer}>
          <span translate="no" className={`${m.num} ${hurry ? m.numHurry : ""}`}>{Math.ceil(left / 1000)}</span>
          <div className={m.track} role="progressbar" aria-valuemin={0} aria-valuemax={10} aria-valuenow={Math.ceil(left / 1000)} aria-label="Time left for this question">
            <span className={`${m.fill} ${hurry ? m.fillHurry : ""}`} style={{ transform: `scaleX(${frac})` }} />
          </div>
        </div>

        <div className={m.say} aria-live="polite">
          <div className={m.bust} aria-hidden><Faces set={ART.bust} mood={mood} /></div>
          <Bubble className={m.sayBubble}>{saying}</Bubble>
        </div>

        <div className={m.answers}>
          {q.options.map((p, i) => {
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
                className={`${m.answer} ${m[`a${i % 4}`]} ${showing ? (isRight ? m.isRight : isPick ? m.isWrong : m.dim) : ""}`}
              >
                <span aria-hidden className={m.letter}>{"ABCD"[i % 4]}</span>
                <span translate="no" className={m.price}>{formatINR(p, { whole: true })}</span>
                {showing && isRight && <span className={`${m.mark} ${m.markRight}`} aria-label="Right answer"><Check size={18} strokeWidth={4} aria-hidden /></span>}
                {showing && isPick && !isRight && <span className={`${m.mark} ${m.markWrong}`} aria-label="Your answer, wrong"><X size={18} strokeWidth={4} aria-hidden /></span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
