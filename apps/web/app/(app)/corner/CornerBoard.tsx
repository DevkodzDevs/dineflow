"use client";
import { useMemo, useState } from "react";
import { Trophy, Settings2, Star, Timer, ShoppingBag, Sparkles, Medal } from "lucide-react";
import { Button, Card, Empty, ask, cn } from "@/components/ui";
import { formatINR, fmtDate } from "@/lib/format";
import { hueOf } from "@/app/(app)/me/MeClient";
import { GAMES, gameLabel, type Board } from "@/lib/corner";
import {
  PERIODS, TOP_GAME, badgesOf, minutesWord, ratingWord,
  type Period, type Person, type ScoreBlock, type Scores,
} from "@/lib/corner/scores";

const score = (n: number) => n.toLocaleString("en-IN");
const plural = (n: number, one: string, many = `${one}s`) => `${score(n)} ${n === 1 ? one : many}`;
const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
const FALLBACK_HUES = ["var(--color-blue)", "var(--color-violet)", "var(--color-cyan)", "var(--color-green)", "var(--color-orange)", "var(--color-red)"];
const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };

/** A person's circle in their own colour — the one they chose in My profile, else one picked from their name. */
function Dot({ who, size = 36 }: { who: Person; size?: number }) {
  const hue = who.tone ? hueOf(who.tone, null) : FALLBACK_HUES[hash(who.name) % FALLBACK_HUES.length];
  return (
    <span aria-hidden className="shrink-0 rounded-full grid place-items-center font-semibold tracking-tight"
      style={{ width: size, height: size, fontSize: size * 0.36, background: `color-mix(in srgb, ${hue} 24%, var(--color-bg-2))`, color: hue,
        boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${hue} 30%, transparent)` }}>
      {initials(who.name)}
    </span>
  );
}

/** 1 gold-ish, 2 silver-ish, 3 bronze-ish — made from theme tokens, so every theme keeps its own feel. */
const MEDAL: Record<number, string> = {
  1: "var(--color-orange)",
  2: "var(--color-label-2)",
  3: "color-mix(in srgb, var(--color-orange) 55%, var(--color-label-2))",
};
function Rank({ n }: { n: number }) {
  const c = MEDAL[n] ?? "var(--color-label-2)";
  return (
    <span aria-label={`Number ${n}`} className="num shrink-0 h-7 w-7 rounded-full grid place-items-center text-[13px] font-bold"
      style={{ background: `color-mix(in srgb, ${c} 20%, transparent)`, color: c, boxShadow: `inset 0 0 0 1.5px color-mix(in srgb, ${c} 45%, transparent)` }}>
      {n}
    </span>
  );
}

const periodSub = (b: ScoreBlock, p: Period): string => {
  if (p === "today" || !b.from || !b.to) return "";
  return `${fmtDate(`${b.from}T12:00:00+05:30`)} – ${fmtDate(`${b.to}T12:00:00+05:30`)}`;
};

export function CornerBoard({ board, scores, canSetup, canVoid, meId, toSetup, onVoid }: {
  board: Board;
  scores: Scores | null;
  canSetup: boolean;
  canVoid: boolean;
  meId: string;
  toSetup: () => void;
  onVoid: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const { settings, bests } = board;
  const [period, setPeriod] = useState<Period>("today");
  const [gone, setGone] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});

  const block = scores?.[period] ?? null;
  const word = PERIODS.find((p) => p.key === period)?.word ?? "today";

  const gameKeys = useMemo(() => {
    if (!block) return [];
    const wanted = GAMES.map((g) => g.key as string).filter((k) => settings.games.includes(k as never) || block.games[k]);
    return wanted.filter((k) => block.games[k]?.length);
  }, [block, settings.games]);
  const anyGameOn = settings.games_on && settings.games.length > 0;
  const badges = useMemo(() => (scores && period === "week" ? badgesOf(scores.week, gameLabel, GAMES.map((g) => g.key)) : []), [scores, period]);

  async function takeOff(session: string, who: string, game: string) {
    if (busy) return;
    const yes = await ask({
      title: "Take this score off the board?",
      body: `${who}'s ${gameLabel(game)} score is removed from the board. It does not come back.`,
      ok: "Take off", tone: "danger", icon: "trash",
    });
    if (!yes) return;
    setBusy(session);
    setErrs((e) => { const n = { ...e }; delete n[session]; return n; });
    try {
      const r = await onVoid(session);
      if (r.ok) setGone((g) => new Set(g).add(session));
      else setErrs((e) => ({ ...e, [session]: r.error || "Could not take it off." }));
    } catch {
      setErrs((e) => ({ ...e, [session]: "Could not take it off. Try again." }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5" data-corner-board data-period={period}>
      {settings.prize && (
        <Card className="flex items-start gap-3" data-corner-prize>
          <span className="h-9 w-9 rounded-xl bg-[var(--color-fill)] grid place-items-center shrink-0 text-[var(--color-orange)]"><Trophy size={16} /></span>
          <div className="min-w-0 pt-1">
            <div className="text-[13px] font-semibold text-[var(--color-label-2)]">The prize</div>
            <p className="text-base font-semibold break-words">{settings.prize}</p>
          </div>
        </Card>
      )}

      {!scores || !block ? (
        <Empty icon="chart" title="The scoreboard is switched off"
          hint={canSetup ? "Switch it on in Setup to show the team's scores here." : "The owner has switched the scoreboard off."}
          action={canSetup ? <Button type="button" onClick={toSetup} data-corner-to-setup><Settings2 size={16} /> Open Setup</Button> : undefined} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div role="tablist" aria-label="Scoreboard period" className="flex gap-1 p-1 bg-[var(--color-fill)] rounded-2xl w-fit max-w-full overflow-x-auto">
              {PERIODS.map((p) => (
                <button key={p.key} type="button" role="tab" aria-selected={period === p.key} data-period-tab={p.key} onClick={() => setPeriod(p.key)}
                  className={cn("shrink-0 h-11 px-4 rounded-xl text-sm font-semibold transition-colors",
                    period === p.key ? "bg-[var(--color-label)] text-[var(--color-on-label)]" : "text-[var(--color-label-2)] hover:text-[var(--color-label)]")}>
                  {p.label}
                </button>
              ))}
            </div>
            {periodSub(block, period) && <span className="footnote num" data-period-range>{periodSub(block, period)}</span>}
          </div>

          <div className="grid gap-3 grid-cols-[repeat(1,minmax(0,1fr))] md:grid-cols-[repeat(3,minmax(0,1fr))]">
            <SellerTile block={block} word={word} />
            <TurnTile block={block} word={word} />
            <ReviewTile block={block} word={word} />
          </div>

          {block.resets.length > 0 && (
            <Card className="flex items-center gap-3 !py-3" data-corner-reset>
              <span className="h-9 w-9 rounded-xl bg-[var(--color-fill)] grid place-items-center shrink-0 text-[var(--color-tint)]"><Sparkles size={16} /></span>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-semibold text-[var(--color-label-2)]">Quickest reset</div>
                <div className="font-semibold truncate">{block.resets[0].name}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="num text-lg font-semibold">{minutesWord(block.resets[0].minutes)}</div>
                <div className="footnote">{`over ${plural(block.resets[0].n, "table")}`}</div>
              </div>
            </Card>
          )}

          {period === "week" && badges.length > 0 && (
            <div className="space-y-2" data-corner-badges>
              <h3 className="text-base font-semibold">This week&apos;s badges</h3>
              <ul className="flex flex-wrap gap-2">
                {badges.map((b) => (
                  <li key={b.key} data-badge={b.key}
                    className={cn("min-w-0 max-w-full rounded-2xl bg-[var(--color-fill)] px-3 py-2 flex items-center gap-2", b.id === meId && "ring-2 ring-[var(--color-tint)]")}>
                    <Medal size={15} className="shrink-0 text-[var(--color-orange)]" />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">{b.label}</div>
                      <div className="footnote break-words">{b.name}{b.id === meId ? " (you)" : ""} · <span className="num">{b.detail}</span></div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Card className="space-y-3 !p-0 overflow-hidden" data-corner-games-board>
            <div className="px-5 pt-4"><h3 className="text-base font-semibold">Games</h3></div>
            {gameKeys.length === 0 ? (
              <p className="px-5 pb-5 text-sm text-[var(--color-label-2)]" data-corner-games-empty>
                {anyGameOn ? `No game scores ${word}. Play in your break and the top three show here.` : "The break games are switched off, so there are no scores to show."}
              </p>
            ) : (
              <div className="border-t border-[var(--color-separator)] grid gap-px bg-[var(--color-separator)] grid-cols-[repeat(1,minmax(0,1fr))] lg:grid-cols-[repeat(2,minmax(0,1fr))]">
                {gameKeys.map((k) => {
                  const list = (block.games[k] ?? []).filter((r) => !gone.has(r.session)).slice(0, TOP_GAME);
                  return (
                    <div key={k} className="bg-[var(--color-bg-2)] min-w-0" data-game-rank={k}>
                      <div className="px-5 pt-3 pb-1 text-[13px] font-semibold text-[var(--color-label-2)]">{gameLabel(k)}</div>
                      {list.length === 0 ? (
                        <p className="px-5 pb-4 text-sm text-[var(--color-label-2)]">No scores left.</p>
                      ) : (
                        <ol>
                          {list.map((r, i) => (
                            <li key={r.session} data-row-id={r.id} data-mine={r.id === meId ? "1" : undefined}
                              className={cn("px-5 py-2 min-h-[56px]", r.id === meId && "bg-[color-mix(in_srgb,var(--color-tint)_12%,transparent)]")}>
                              <div className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-center gap-x-3">
                                <Rank n={i + 1} />
                                <Dot who={r} size={32} />
                                <div className="min-w-0 font-semibold truncate">{r.name}{r.id === meId && <span className="text-[var(--color-tint)] font-semibold"> (you)</span>}</div>
                                <div className="num text-lg font-semibold text-right">{score(r.score)}</div>
                                {canVoid ? (
                                  <Button type="button" variant="gray" size="sm" className="!h-11 !min-w-[44px]" disabled={busy === r.session}
                                    onClick={() => takeOff(r.session, r.name, k)} data-void={r.session}>
                                    Take off
                                  </Button>
                                ) : <span />}
                              </div>
                              {errs[r.session] && <p role="alert" className="text-[13px] text-[var(--color-red)] mt-1 break-words" data-void-error>{errs[r.session]}</p>}
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </>
      )}

      <Card className="space-y-3 !p-0 overflow-hidden" data-corner-bests>
        <div className="px-5 pt-4"><h3 className="text-base font-semibold">Your best scores</h3></div>
        {bests.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-[var(--color-label-2)]" data-corner-bests-empty>No scores yet. Play a game in your break and your best lands here.</p>
        ) : (
          <ul className="divide-y divide-[var(--color-separator)] border-t border-[var(--color-separator)]">
            {bests.map((b) => (
              <li key={b.game} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-5 min-h-[56px] py-2" data-best={b.game}>
                <div className="min-w-0">
                  <div className="font-semibold truncate">{gameLabel(b.game)}</div>
                  {b.today !== null && <div className="footnote">{`Today ${score(b.today)}`}</div>}
                </div>
                <div className="num text-[22px] font-semibold text-right">{score(b.best)}</div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {scores && (
        <p className="footnote" data-corner-credit>
          A sale counts for whoever opened the order. A review counts for whoever opened the table&apos;s last order in the 6 hours before it.
        </p>
      )}
    </div>
  );
}

/* ───────── the three headline tiles ───────── */

function TileFrame({ tile, icon, title, children }: { tile: string; icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <Card className="min-w-0 space-y-2" data-tile={tile}>
      <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--color-label-2)]">
        <span className="h-7 w-7 rounded-lg bg-[var(--color-fill)] grid place-items-center shrink-0 text-[var(--color-tint)]">{icon}</span>
        <span className="truncate">{title}</span>
      </div>
      {children}
    </Card>
  );
}
const TileEmpty = ({ text }: { text: string }) => <p className="text-sm text-[var(--color-label-2)]" data-tile-empty>{text}</p>;
const Who = ({ who }: { who: Person }) => (
  <div className="flex items-center gap-2.5 min-w-0">
    <Dot who={who} size={36} />
    <div className="text-base font-semibold truncate min-w-0">{who.name}</div>
  </div>
);

function SellerTile({ block, word }: { block: ScoreBlock; word: string }) {
  const s = block.sellers[0];
  return (
    <TileFrame tile="seller" icon={<ShoppingBag size={14} />} title="Top seller">
      {!s ? <TileEmpty text={`No paid bills ${word}.`} /> : (
        <>
          <Who who={s} />
          <div className="num text-[28px] leading-none font-semibold">{typeof s.amount === "number" ? formatINR(s.amount, { whole: true }) : plural(s.n, "bill")}</div>
          {typeof s.amount === "number" && <div className="footnote num">{plural(s.n, "bill")}</div>}
        </>
      )}
    </TileFrame>
  );
}

function TurnTile({ block, word }: { block: ScoreBlock; word: string }) {
  const t = block.turns[0];
  return (
    <TileFrame tile="turn" icon={<Timer size={14} />} title="Fastest table turn">
      {!t ? <TileEmpty text={`No table turns to rank ${word} yet.`} /> : (
        <>
          <Who who={t} />
          <div className="num text-[28px] leading-none font-semibold">{minutesWord(t.minutes)}</div>
          <div className="footnote">{`median over ${plural(t.n, "table")}`}</div>
        </>
      )}
    </TileFrame>
  );
}

function ReviewTile({ block, word }: { block: ScoreBlock; word: string }) {
  const r = block.best_review;
  return (
    <TileFrame tile="review" icon={<Star size={14} />} title="Best guest review">
      {!r ? <TileEmpty text={`No guest reviews ${word}.`} /> : (
        <>
          <div className="num text-[28px] leading-none font-semibold flex items-center gap-1.5">
            <Star size={22} className="text-[var(--color-orange)] shrink-0" fill="currentColor" aria-hidden />
            <span>{ratingWord(r.rating)}</span>
          </div>
          {r.comment && <p className="text-sm break-words">&ldquo;{r.comment}&rdquo;</p>}
          <div className="flex items-center gap-2 min-w-0"><Dot who={r} size={24} /><span className="footnote truncate">{r.name}</span></div>
        </>
      )}
    </TileFrame>
  );
}
