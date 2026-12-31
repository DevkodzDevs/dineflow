/** The sign-in cookie travels over https only (B24). Off on plain http: this computer, and a Cloud Box on the property's own
 *  network, are opened over http and a Secure cookie would never come back to them. */
export const secureCookie = (proto: string | null | undefined) => ({ cookieOptions: { secure: (proto ?? "").split(",")[0].trim().replace(/:$/, "") === "https" } });
