"use client";
import type { CSSProperties } from "react";
import { Art } from "./play/Art";
import type { Piece } from "@/lib/corner/art/svg";
import { ravi, selvi } from "@/lib/corner/art/people";
import { dish } from "@/lib/corner/art/food";
import { doubleUpScene, kitchenScene, popper, quizScene } from "@/lib/corner/art/lobby";
import s from "./Lobby.module.css";

/**
 * The lobby's pictures (look, T4). Its own chunk: `CornerGames` loads it with `next/dynamic`, because the art must never ride in the
 * Corner page's chunk (lib/corner/look.test.ts) — the cards show their world's gradient first, so nothing shifts when it arrives.
 *
 * One component, one chunk, five pictures: a card's `name` gives its scenery (cover-fitted over the whole card) and its characters (on the
 * stage above the card's words); `popper` is the party popper beside the title. Characters are the people and dishes of the art kit, not
 * redrawn: the mascots here illustrate a game, they are never labelled as a person (a colleague's name is the live badge, in DOM).
 */
/** Built once, when the chunk loads: the same strings every render, so `svgDataUrl` keeps one URL for each. */
const P = {
  popper: popper(),
  kr: kitchenScene(), mm: quizScene(), du: doubleUpScene(),
  biryani: dish("biryani"), dosa: dish("dosa"), paneer: dish("paneer"), selvi: selvi("idle"), ravi: ravi("idle"),
};

export type LobbyArtName = "kitchen_rush" | "menu_master" | "double_up" | "popper";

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

export default function LobbyArt({ name }: { name: LobbyArtName }) {
  switch (name) {
    case "popper":
      return <Art piece={P.popper} w="100%" h="100%" />;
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
    case "double_up":
      return <Scene piece={P.du} />;
  }
}

