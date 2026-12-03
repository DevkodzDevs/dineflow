import { describe, it, expect } from "vitest";
import { authOutcome, isPassing, isSessionCookie, reconnectingHtml, wantsPage } from "./authGate";

describe("a sign-in that could not be checked (2026-12-03 — 'sometimes it logs out by itself')", () => {
  const base = { user: false, hasSessionCookie: true, isPublic: false };
  it("a passing failure while renewing is 'reconnecting', never the sign-in screen", () => {
    expect(authOutcome({ ...base, error: { name: "AuthRetryableFetchError", status: 0, message: "fetch failed" } })).toBe("reconnecting");
    expect(authOutcome({ ...base, error: { name: "AuthApiError", status: 500, code: "unexpected_failure" } })).toBe("reconnecting");
    expect(authOutcome({ ...base, error: { name: "AuthApiError", status: 503 } })).toBe("reconnecting");
    expect(authOutcome({ ...base, error: { name: "AuthApiError", status: 429, code: "over_request_rate_limit" } })).toBe("reconnecting");
    expect(authOutcome({ ...base, error: { name: "TypeError", message: "fetch failed" } })).toBe("reconnecting");   // thrown, no status
  });
  it("a sign-in the auth server refused still goes to /login (the cookies are cleared there)", () => {
    for (const code of ["refresh_token_not_found", "refresh_token_already_used", "session_not_found", "session_expired", "validation_failed"]) {
      expect(authOutcome({ ...base, error: { name: "AuthApiError", status: 400, code } }), code).toBe("login");
    }
    expect(authOutcome({ ...base, error: { name: "AuthApiError", status: 401, code: "bad_jwt" } })).toBe("login");
  });
  it("no cookie at all is plain signed out; a user, or a public page, passes", () => {
    expect(authOutcome({ ...base, hasSessionCookie: false, error: { name: "AuthRetryableFetchError" } })).toBe("login");
    expect(authOutcome({ ...base, hasSessionCookie: false, error: null })).toBe("login");
    expect(authOutcome({ ...base, user: true, error: null })).toBe("pass");
    expect(authOutcome({ ...base, isPublic: true, error: { name: "AuthRetryableFetchError" } })).toBe("pass");
  });
  it("isPassing is false for no error", () => expect(isPassing(null)).toBe(false));
  it("the auth cookie, whole or in chunks", () => {
    expect(isSessionCookie("sb-abc-auth-token")).toBe(true);
    expect(isSessionCookie("sb-abc-auth-token.1")).toBe(true);
    expect(isSessionCookie("df-theme")).toBe(false);
  });
  it("a typed address gets the page; Next's own fetches a bare 503", () => {
    expect(wantsPage(new Headers({ accept: "text/html,application/xhtml+xml" }))).toBe(true);
    expect(wantsPage(new Headers({ accept: "*/*", rsc: "1" }))).toBe(false);
    expect(wantsPage(new Headers({ accept: "text/html", "next-router-prefetch": "1" }))).toBe(false);
    expect(wantsPage(new Headers({ accept: "text/x-component", "next-action": "abc" }))).toBe(false);
  });
  it("the page retries itself, offers both ways out, and escapes the address", () => {
    const h = reconnectingHtml(`/orders?x="><script>`);
    expect(h).toContain(`http-equiv="refresh" content="3;url=/orders?x=&#34;&#62;&#60;script&#62;"`);
    expect(h).not.toContain("<script>");
    expect(h).toContain('href="/login"');
    expect(h).toContain("You are still signed in");
  });
});
