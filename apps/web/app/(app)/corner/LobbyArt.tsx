"use client";
import type { CSSProperties } from "react";
import { Art } from "./play/Art";
import type { Piece } from "@/lib/corner/art/svg";
import { BAT_PIVOT, BATTER_BAT_PIVOT, BAT_REST_DEG, batter, bat, ravi, selvi } from "@/lib/corner/art/people";
import { dish } from "@/lib/corner/art/food";
import { ball, carromScene, glow, kitchenScene, popper, quizScene, superOverScene } from "@/lib/corner/art/lobby";
import s from "./Lobby.module.css";

/**
 * The lobby's pictures (look, T4). Its own chunk: `CornerGames` loads it with `next/dynamic`, because the art must never ride in the
 * Corner page's chunk (lib/corner/look.test.ts) — the cards show their world's gradient first, so nothing shifts when it arrives.
 *
 * One component, one chunk, six pictures: a card's `name` gives its scenery (cover-fitted over the whole card) and its characters (on the
 * stage above the card's words); `popper` is the party popper beside the title. Characters are the people and dishes of the art kit, not
 * redrawn: the mascots here illustrate a game, they are never labelled as a person (a colleague's name is the live badge, in DOM).
 */
/** Built once, when the chunk loads: the same strings every render, so `svgDataUrl` keeps one URL for each. */
const P = {
  batter: batter(), bat: bat(), ball: ball(), glow: glow(), popper: popper(),
  so: superOverScene(), kr: kitchenScene(), mm: quizScene(), cb: carromScene(),
  biryani: dish("biryani"), dosa: dish("dosa"), paneer: dish("paneer"), selvi: selvi("idle"), ravi: ravi("idle"),
};

export type LobbyArtName = "super_over" | "kitchen_rush" | "menu_master" | "carrom" | "popper";

/** The scenery, cover-fitted and bottom-anchored over the whole card. */
function Scene({ piece }: { piece: Piece }) {
  return (
    <div className={s.scene} aria-hidden>
      <Art piece={piece} w="100%" h="100%" className={s.sceneImg} />
    </div>
  );
}

/**
 * A figure of a piece on the stage: a box of the piece's own proportions at `top` / `h` (any CSS length — `cqi` is a share of the
 * card's width), standing at `r` or `l`. The stage is the whole card, so a figure runs on down behind the card's words, which fade it.
 */
function Fig({ piece, top, h, r, l, z }: { piece: Piece; top: string; h: string; r?: string; l?: string; z?: number }) {
  const style = { top, height: h, right: r, left: l, aspectRatio: `${piece.w} / ${piece.h}`, zIndex: z } as CSSProperties;
  return <span className={s.fig} style={style}><Art piece={piece} w="100%" h="100%" className={s.fill} /></span>;
}

/** The batter with the bat and the ball. The bat is its own piece, placed in the batter's own units and turned about the grip. */
function Batter({ top, h, r }: { top: string; h: string; r: string }) {
  const bt = P.batter, bt2 = P.bat, bl = P.ball, gl = P.glow;
  const W = bt.w, H = bt.h;                       // 260 × 440
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  const box = (x: number, y: number, w: number, hh: number) => ({ left: pct(x, W), top: pct(y, H), width: pct(w, W), height: pct(hh, H) });
  // the bat's piece starts at (172, -144) of the batter's units (its viewBox); it turns about its grip, BAT_PIVOT of its own box
  const batStyle = {
    ...box(BATTER_BAT_PIVOT.x - BAT_PIVOT.x, BATTER_BAT_PIVOT.y - BAT_PIVOT.y, bt2.w, bt2.h),
    transformOrigin: `${(BAT_PIVOT.x / bt2.w) * 100}% ${(BAT_PIVOT.y / bt2.h) * 100}%`,
    transform: `rotate(${BAT_REST_DEG}deg)`,
  } as CSSProperties;
  return (
    <span className={s.fig} style={{ top, height: h, right: r, aspectRatio: `${W} / ${H}` } as CSSProperties}>
      <span style={box(150 - 70, 68 - 70, 140, 140)}><Art piece={gl} w="100%" h="100%" className={s.fill} /></span>
      <span style={{ left: 0, top: 0, width: "100%", height: "100%" }}><Art piece={bt} w="100%" h="100%" className={s.fill} /></span>
      <span style={batStyle}><Art piece={bt2} w="100%" h="100%" className={s.fill} /></span>
      <span style={box(150 - 20, 70 - 20, 40, 40)}><Art piece={bl} w="100%" h="100%" className={s.fill} /></span>
    </span>
  );
}

export default function LobbyArt({ name }: { name: LobbyArtName }) {
  switch (name) {
    case "popper":
      return <Art piece={P.popper} w="100%" h="100%" />;
    case "super_over":
      return (
        <>
          <Scene piece={P.so} />
          <div className={s.stage}><Batter top="22%" h="min(92%, 130cqi)" r="4%" /></div>
        </>
      );
    case "kitchen_rush":
      return (
        <>
          <Scene piece={P.kr} />
          <div className={s.stage}>
            <Fig piece={P.biryani} top="12%" h="40cqi" l="3cqi" z={1} />
            <Fig piece={P.dosa} top="27%" h="34cqi" l="18cqi" z={2} />
            <Fig piece={P.selvi} top="6%" h="min(112%, 150cqi)" r="2cqi" z={3} />
          </div>
        </>
      );
    case "menu_master":
      return (
        <>
          <Scene piece={P.mm} />
          <div className={s.stage}>
            <span className={s.symbol} translate="no" aria-hidden>₹?</span>
            <Fig piece={P.paneer} top="30%" h="38cqi" l="3cqi" z={1} />
            <Fig piece={P.ravi} top="6%" h="min(112%, 150cqi)" r="2cqi" z={3} />
          </div>
        </>
      );
    case "carrom":
      return <Scene piece={P.cb} />;
  }
}

