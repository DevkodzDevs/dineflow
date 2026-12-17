import { describe, expect, it } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { isApple, keyBytes, mutedKinds, sameKey, stateOf } from "./pushClient";

const base = { serverOn: true, hasApi: true, permission: "default" as const, subscribed: false, ua: "Mozilla/5.0 (Windows NT 10.0) Chrome/130", standalone: false };
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1";

describe("push switch — what state a device is in (2026-12-17)", () => {
  it("hidden when this DineFlow has no VAPID keys or no service key, whatever the browser can do", () => {
    expect(stateOf({ ...base, serverOn: false })).toBe("off-server");
    expect(stateOf({ ...base, serverOn: false, permission: "denied" })).toBe("off-server");
  });
  it("a browser that can, and has not been asked: off. Allowed and subscribed: on. Allowed but not subscribed here: off", () => {
    expect(stateOf(base)).toBe("off");
    expect(stateOf({ ...base, permission: "granted", subscribed: true })).toBe("on");
    expect(stateOf({ ...base, permission: "granted", subscribed: false })).toBe("off");
  });
  it("said No in the browser: blocked, with the way out spelled on screen", () => {
    expect(stateOf({ ...base, permission: "denied" })).toBe("blocked");
    expect(stateOf({ ...base, permission: "denied", subscribed: true })).toBe("blocked");
  });
  it("an iPhone or iPad in Safari has no push until DineFlow is on the Home Screen (iOS 16.4+); installed, a missing API is just unsupported", () => {
    expect(stateOf({ ...base, hasApi: false, permission: "unsupported", ua: IPHONE, standalone: false })).toBe("needs-install");
    expect(stateOf({ ...base, hasApi: false, permission: "unsupported", ua: IPHONE, standalone: true })).toBe("unsupported");
    expect(stateOf({ ...base, hasApi: false, permission: "unsupported" })).toBe("unsupported");
    expect(isApple(IPHONE)).toBe(true);
    expect(isApple("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605")).toBe(false);
    expect(isApple("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit Mobile/15E148")).toBe(true);   // iPad asking for a desktop page
  });
  it("only the kinds switched off are sent to the server, in a stable order", () => {
    expect(mutedKinds({ online: true, chat: false, booking: false, kot: true })).toEqual(["booking", "chat"]);
    expect(mutedKinds({ online: true })).toEqual([]);
  });
  it("a subscription made with other keys is not reused (the owner rotated them)", () => {
    const k = Uint8Array.from([4, 1, 2, 3]);
    expect(sameKey(k.buffer.slice(0) as ArrayBuffer, k)).toBe(true);
    expect(sameKey(Uint8Array.from([4, 1, 2, 9]), k)).toBe(false);
    expect(sameKey(Uint8Array.from([4, 1, 2]), k)).toBe(false);
    expect(sameKey(null, k)).toBe(false);
  });
  it("the public key's base64url turns into the 65 bytes subscribe() needs", () => {
    const { publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const j = publicKey.export({ format: "jwk" });
    const point = Buffer.concat([Buffer.from([4]), Buffer.from(String(j.x), "base64url"), Buffer.from(String(j.y), "base64url")]);
    const out = keyBytes(point.toString("base64url"));
    expect(out).toHaveLength(65);
    expect(Buffer.from(out).equals(point)).toBe(true);
  });
});
