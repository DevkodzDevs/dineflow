/**
 * The answers that need nothing from the server (2026-12-25, the owner: "it must answer faster"): open a screen, press a button,
 * hello, thank you. The page says these itself, at once; the server says the same words when the ask reaches it another way
 * (run.ts). Each comes in English, Mix (Tamil with the English words left in) and Tamil.
 */
import type { Cmd, Lang } from "./commands";
import type { Act } from "./press";
import type { PantryAsk } from "@/lib/pantry/open";

export type Tone = "ok" | "info" | "err";
export type Quick = { say: string; en: string; tone: Tone; go?: string; act?: Act; pantry?: PantryAsk };

/** a screen with the same job, for a person whose menu has that one instead */
const ALT: Record<string, string> = { "/housekeeping": "/cleaning", "/settings": "/me", "/dashboard": "/home", "/tables": "/orders", "/cleaning": "/housekeeping" };
export const openable = (path: string, may: readonly string[]) => may.includes(path) ? path : ALT[path] && may.includes(ALT[path]) ? ALT[path] : null;

const tname = (t: string) => t.replace(/^(\d)/, "T$1");

/** the answer, or null: the server has to look something up */
export function quick(cmd: Cmd, lang: Lang, may: readonly string[]): Quick | null {
  const A = (tone: Tone, en: string, mix: string, ta: string, more: Partial<Quick> = {}): Quick => ({ say: lang === "ta" ? ta : lang === "mix" ? mix : en, en, tone, ...more });
  const no = (en: string, mix: string, ta: string) => A("err", `Oh! ${en} isn't open to your role.`, `அச்சோ! ${mix} உங்க role-க்கு open இல்லையே.`, `அச்சோ! ${ta} உங்களுக்கு அனுமதி இல்லையே.`);
  switch (cmd.k) {
    case "go": {
      const to = openable(cmd.path, may);
      return to ? A("ok", `Here you go, opening ${cmd.name}!`, `இதோ, ${cmd.name} open பண்றேன்!`, `இதோ, ${cmd.name} திறக்கிறேன்!`, { go: to }) : no(cmd.name, cmd.name, `${cmd.name} பார்க்க`);
    }
    case "press": {
      const act: Act = { what: cmd.what, table: cmd.table, order: cmd.order, label: cmd.label, items: cmd.items }, floor = may.includes("/orders");
      switch (cmd.what) {
        case "send": return floor ? A("info", "Okay okay, off to the kitchen it goes!", "சரி சரி! இதோ kitchen-க்கு அனுப்புறேன்!", "சரி சரி! இதோ சமையலறைக்கு அனுப்புறேன்!", { act })
          : A("err", "Sending orders isn't open to your role.", "Order அனுப்புறது உங்க role-க்கு இல்ல.", "ஆர்டர் அனுப்ப உங்களுக்கு அனுமதி இல்ல.");
        case "order": {
          if (!floor) return no("Taking orders", "Order எடுக்க", "ஆர்டர் எடுக்க");
          const t = cmd.table ? tname(cmd.table) : "";
          return t ? A("info", `Okay, taking the order at ${t}!`, `சரி! ${t}-ல order எடுக்கலாம்!`, `சரி! ${t}-ல ஆர்டர் எடுக்கலாம்!`, { act }) : A("info", "Okay, a new order!", "சரி! புது order!", "சரி! புது ஆர்டர்!", { act });
        }
        case "parcel": return floor ? A("info", "Okay, a parcel order!", "சரி! Parcel order!", "சரி! பார்சல் ஆர்டர்!", { act }) : no("Taking orders", "Order எடுக்க", "ஆர்டர் எடுக்க");
        case "dish": return A("info", "Okay, adding it!", "சரி! Add பண்றேன்!", "சரி! சேர்க்கிறேன்!", { act });
        case "tap": return A("info", "Okay, pressing it!", "சரி! இதோ அழுத்துறேன்!", "சரி! இதோ அழுத்துறேன்!", { act });
        case "back": case "down": case "up": return A("info", "Okay!", "சரி!", "சரி!", { act });
        default: {
          if (!floor && !may.includes("/kitchen")) return no("The kitchen board", "Kitchen board", "சமையலறைப் பலகை பார்க்க");
          const who = cmd.table ? tname(cmd.table) : cmd.order ? `order ${cmd.order}` : "the ticket";
          const mix = who === "the ticket" ? "ticket" : who, ta = cmd.table ? who : cmd.order ? `ஆர்டர் ${cmd.order}` : "டிக்கெட்டை";
          return cmd.what === "start" ? A("info", `Okay, starting ${who}!`, `சரி சரி! ${mix} cooking start பண்றேன்!`, `சரி சரி! ${ta} சமைக்கத் தொடங்குறேன்!`, { act })
            : cmd.what === "ready" ? A("info", `Okay, ${who} is ready, moving it on!`, `சரி சரி! ${mix} ready-னு மாத்திடுறேன்!`, `சரி சரி! ${ta} தயார்னு மாத்திடுறேன்!`, { act })
            : A("info", `Okay, marking ${who} served!`, `சரி சரி! ${mix} served-னு மாத்திடுறேன்!`, `சரி சரி! ${ta} பரிமாறியாச்சுன்னு மாத்திடுறேன்!`, { act });
        }
      }
    }
    case "pantry": {
      if (!may.includes("/inventory")) return no("The pantry", "Pantry", "சரக்கு அறை பார்க்க");
      const open = (en: string, mix: string, ta: string) => A("ok", en, mix, ta, { go: "/inventory", pantry: { what: cmd.what as PantryAsk["what"], text: cmd.text } });
      switch (cmd.what) {
        case "add": return open("I wrote it down. Check it, then tap Add all!", "எழுதிட்டேன்! பார்த்துட்டு Add all தட்டுங்க.", "எழுதிட்டேன்! பார்த்துட்டு Add all தட்டுங்க.");
        case "came": return open("I wrote down what came. Check it, then tap Save!", "வந்ததை எழுதிட்டேன்! பார்த்துட்டு Save தட்டுங்க.", "வந்ததை எழுதிட்டேன்! பார்த்துட்டு Save தட்டுங்க.");
        case "arrived": return open("Lovely! Tap All came on the card.", "சூப்பர்! Card-ல All came தட்டுங்க.", "சூப்பர்! அட்டையில All came தட்டுங்க.");
        case "order": return open("Here is tomorrow's order. Check it, then you tap Send.", "இதோ நாளைக்கு order! பார்த்துட்டு நீங்களே Send தட்டுங்க.", "இதோ நாளைக்கு ஆர்டர்! பார்த்துட்டு நீங்களே Send தட்டுங்க.");
        case "check": return open("Okay, a few quick questions!", "சரி! சின்ன சின்ன கேள்வி கேக்குறேன்!", "சரி! சின்ன சின்ன கேள்வி கேக்குறேன்!");
        case "notes": return open("Here is what the pantry noticed.", "Pantry கவனிச்சது இதோ!", "சரக்கு அறையில கவனிச்சது இதோ!");
        default: return null;
      }
    }
    case "thanks":
      return A("ok", "You're welcome! Double-tap me any time.", "பரவாயில்லைங்க! எப்போ வேணும்னாலும் double-tap பண்ணுங்க.", "பரவாயில்லைங்க! எப்போ வேணும்னாலும் என்னைத் தட்டுங்க.");
    case "help":
      return A("info", `Hi, I'm Madz! Try "open billing", "take an order at table 4", "is bill 23 paid?" or "send to kitchen".`,
        `வணக்கம், நான் Madz! "billing open பண்ணு", "table 4-ல order எடு", "bill 23 paid ஆச்சா?", "kitchen-க்கு அனுப்பு", இப்படி எதுவேணா கேளுங்க!`,
        `வணக்கம், நான் Madz! "பில்லிங் திற", "மேசை 4-ல ஆர்டர் எடு", "பில் 23 செலுத்தியாச்சா?", "சமையலறைக்கு அனுப்பு", இப்படி எதுவேணா கேளுங்க!`);
    default: return null;
  }
}
