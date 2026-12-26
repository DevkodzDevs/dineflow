import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { forGood, refusal } from "./eleven";

describe("why the voice service said no (2026-12-25, a night of bare \"400\" in the log)", () => {
  it("reads its detail, as an object or a sentence, short", () => {
    expect(refusal({ detail: { status: "quota_exceeded", message: "This request exceeds your quota." } })).toBe("quota_exceeded: This request exceeds your quota.");
    expect(refusal({ detail: { type: "invalid_request", code: "invalid_audio", message: "The file could not be read." } })).toBe("invalid_audio: The file could not be read.");
    expect(refusal({ detail: "Not found" })).toBe("Not found");
    expect(refusal(null)).toBe(""); expect(refusal("<html>")).toBe(""); expect(refusal({ detail: 42 })).toBe("");
    expect(refusal({ detail: "x".repeat(500) }).length).toBe(200);
  });
  it("never repeats anything that looks like a key", () => {
    expect(refusal({ detail: { status: "invalid_api_key", message: "Key sk_0123456789abcdefABCDEF is not valid" } })).toBe("invalid_api_key: Key sk_… is not valid");
  });
  it("tells a refusal for good (plan, key, account) from one clip it could not read", () => {
    expect(forGood(401, "")).toBe(true); expect(forGood(402, "")).toBe(true); expect(forGood(403, "")).toBe(true);
    expect(forGood(400, "quota_exceeded: over")).toBe(true);
    expect(forGood(400, "invalid_api_key: Invalid API key")).toBe(true);
    expect(forGood(400, "paid_plan_required: Free users cannot use library voices via the API")).toBe(true);
    expect(forGood(400, "detected_unusual_activity: Free Tier usage disabled")).toBe(true);
    expect(forGood(400, "invalid_audio: The file could not be read.")).toBe(false);
    expect(forGood(400, "")).toBe(false); expect(forGood(429, "too many")).toBe(false); expect(forGood(504, "no answer in 12 s")).toBe(false);
  });
});

describe("the free plan refuses Janani: Madz still speaks with a natural voice (2026-12-25)", () => {
  it("knows the refusal", async () => {
    const { planRefusesVoice } = await import("./eleven");
    expect(planRefusesVoice(402, "payment_required: Free users cannot use library voices via the API.")).toBe(true);
    expect(planRefusesVoice(400, "Free users cannot use library voices via the API. Please upgrade your subscription to use this voice.")).toBe(true);
    expect(planRefusesVoice(400, "invalid_api_key")).toBe(false);
    expect(planRefusesVoice(401, "missing_permissions")).toBe(false);
  });
  it("asks again with the voice every plan may use, on the multilingual model, and returns its sound", async () => {
    const { sayAloud, FREE_VOICE } = await import("./eleven");
    process.env.ELEVENLABS_API_KEY = "test-key";
    const calls: { url: string; body: { model_id: string; text: string } }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
      calls.push({ url, body: JSON.parse(init.body) });
      if (!url.includes(FREE_VOICE)) return new Response(JSON.stringify({ detail: { status: "payment_required", message: "Free users cannot use library voices via the API." } }), { status: 402 });
      return new Response(JSON.stringify({ audio_base64: "QUJD", alignment: { character_end_times_seconds: [0.1, 0.2, 0.3] } }), { status: 200 });
    }));
    const r = await sayAloud("Hi!", "ok");
    expect(r.ok).toBe(true);
    expect(calls.length).toBe(2);
    expect(calls[0].url).toContain("RvpbZypoaZErwzD97MFv");   // Jez, the male voice (2026-12-25)
    expect(calls[1].url).toContain(FREE_VOICE);
    expect(calls[1].body.model_id).toBe("eleven_flash_v2_5");
    expect(calls[1].body.text).toBe("Hi!");                 // no acting directions on the plain model: they would be read aloud
    vi.unstubAllGlobals(); delete process.env.ELEVENLABS_API_KEY;
  });
});

describe("the ears hear Tamil and English together, numbers as digits, and the app's own words (2026-12-25)", () => {
  it("asks scribe_v3 for both languages, digits and the keyterms", async () => {
    const { earsForm, KEYTERMS } = await import("./eleven");
    const f = earsForm(new Blob(["x"], { type: "audio/mp4" }), "ta", "scribe_v3");
    expect(f.get("model_id")).toBe("scribe_v3");
    expect(f.get("language_code")).toBe("ta");
    expect(f.getAll("secondary_language_codes")).toEqual(["en"]);
    expect(f.get("numbers_format")).toBe("digits");
    expect(f.getAll("keyterms")).toEqual(KEYTERMS);
    expect(KEYTERMS.length).toBeLessThan(100);                  // over 100 costs at least 20 s a clip
    expect(KEYTERMS.every((k) => k.length <= 50 && k.split(" ").length <= 5)).toBe(true);
    const v2 = earsForm(new Blob(["x"], { type: "audio/mp4" }), "en", "scribe_v2");
    expect(v2.get("secondary_language_codes")).toBeNull(); expect(v2.get("numbers_format")).toBeNull();   // v3 only
  });
  it("falls back to scribe_v2 when v3 is refused, but not when the key or plan is", async () => {
    const { hearWords } = await import("./eleven");
    process.env.ELEVENLABS_API_KEY = "test-key";
    const models: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: FormData }) => {
      const m = String(init.body.get("model_id")); models.push(m);
      return m === "scribe_v3" ? new Response(JSON.stringify({ detail: { status: "invalid_parameters", message: "unknown model" } }), { status: 422 }) : new Response(JSON.stringify({ text: "room 102" }), { status: 200 });
    }));
    expect(await hearWords(new Blob(["x"], { type: "audio/mp4" }), "en")).toEqual({ ok: true, text: "room 102" });
    expect(models).toEqual(["scribe_v3", "scribe_v2"]);
    models.length = 0;
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: { body: FormData }) => { models.push(String(init.body.get("model_id"))); return new Response(JSON.stringify({ detail: { status: "invalid_api_key", message: "bad" } }), { status: 401 }); }));
    expect((await hearWords(new Blob(["x"], { type: "audio/mp4" }), "en")).ok).toBe(false);
    expect(models).toEqual(["scribe_v3"]);
    vi.unstubAllGlobals(); delete process.env.ELEVENLABS_API_KEY;
  });
});

